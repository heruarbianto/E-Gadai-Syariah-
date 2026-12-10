import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  assertBranchAccessOrError,
  hasAnyRole,
  isStaffUser,
  canAccessBranch,
} from "@/app/lib/auth/rbac";
import { AgreementService } from "@/app/lib/services/agreement.service";
import {
  ContractPartyType,
  SignatureType,
  UserRole,
} from "@/generated/prisma/enums";

const createAgreementSchema = z.object({
  action: z.literal("create").optional(),
  applicationId: z.string().uuid(),
  templateVersionId: z.string().uuid().optional(),
  startDate: z.string().datetime().optional(),
});

const signAgreementSchema = z.object({
  action: z.literal("sign"),
  agreementId: z.string().uuid(),
  signerName: z.string().trim().min(2).max(120).optional(),
  signatureType: z.nativeEnum(SignatureType).default(SignatureType.ELECTRONIC),
  signatureImageUrl: z.string().max(100_000).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const action = body?.action ?? "create";

    if (action === "sign") {
      const parsed = signAgreementSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }

      const agreement = await prisma.agreement.findUnique({
        where: { id: parsed.data.agreementId },
        include: { application: { select: { customerId: true, branchId: true } } },
      });

      if (!agreement) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Akad tidak ditemukan" }, { status: 404 });
      }

      // Derive partyType strictly from server identity — NEVER trust body.partyType!
      let partyType: ContractPartyType;
      if (agreement.application.customerId === auth.user.id) {
        partyType = ContractPartyType.CUSTOMER;
      } else if (
        hasAnyRole(auth.user, [
          UserRole.ADMIN,
          UserRole.SUPER_ADMIN,
          UserRole.STAFF,
        ])
      ) {
        const denied = assertBranchAccessOrError(auth.user, agreement.application.branchId);
        if (denied) return denied;
        partyType = ContractPartyType.COMPANY;
      } else {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Anda tidak berhak menandatangani akad ini" },
          { status: 403 }
        );
      }

      const ipAddress =
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        request.headers.get("x-real-ip") ||
        undefined;
      const userAgent = request.headers.get("user-agent")?.slice(0, 500) || undefined;

      const signerName =
        parsed.data.signerName ||
        auth.user.profile?.fullName ||
        auth.user.email;

      const result = await AgreementService.signAgreement({
        agreementId: parsed.data.agreementId,
        partyType,
        signerName,
        signerUserId: auth.user.id,
        signatureType: parsed.data.signatureType,
        signatureImageUrl: parsed.data.signatureImageUrl,
        ipAddress,
        userAgent,
      });

      return NextResponse.json(result);
    }

    // Create Agreement: STAFF, ADMIN, SUPER_ADMIN only (all amounts derived server-side)
    if (
      !hasAnyRole(auth.user, [
        UserRole.STAFF,
        UserRole.ADMIN,
        UserRole.SUPER_ADMIN,
      ])
    ) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "Hanya petugas atau admin yang dapat menerbitkan akad" },
        { status: 403 }
      );
    }

    const parsed = createAgreementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
    }

    const app = await prisma.pawnApplication.findUnique({
      where: { id: parsed.data.applicationId },
      select: { branchId: true },
    });
    if (!app) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Pengajuan tidak ditemukan" }, { status: 404 });
    }
    const denied = assertBranchAccessOrError(auth.user, app.branchId);
    if (denied) return denied;

    const result = await AgreementService.createAgreement({
      applicationId: parsed.data.applicationId,
      actorId: auth.user.id,
      templateVersionId: parsed.data.templateVersionId,
      startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : undefined,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("Agreement API error:", error);
    return NextResponse.json(
      {
        error: "AGREEMENT_FAILED",
        message: error instanceof Error ? error.message : "Gagal memproses akad",
      },
      { status: 400 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const agreementId = request.nextUrl.searchParams.get("agreementId");
    const applicationId = request.nextUrl.searchParams.get("applicationId");
    const printable = request.nextUrl.searchParams.get("print") === "true";

    if (agreementId) {
      const data = await AgreementService.getPrintableAgreement(
        agreementId,
        printable ? auth.user.id : undefined
      );
      const isOwner = data.agreement.application.customerId === auth.user.id;
      const isBranchStaff =
        isStaffUser(auth.user) &&
        canAccessBranch(auth.user, data.agreement.application.branchId);

      if (!isOwner && !isBranchStaff) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
      }
      return NextResponse.json(data);
    }

    if (applicationId) {
      const app = await prisma.pawnApplication.findUnique({
        where: { id: applicationId },
        select: { customerId: true, branchId: true },
      });
      if (!app) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Pengajuan tidak ditemukan" }, { status: 404 });
      }
      const isOwner = app.customerId === auth.user.id;
      const isBranchStaff =
        isStaffUser(auth.user) && canAccessBranch(auth.user, app.branchId);

      if (!isOwner && !isBranchStaff) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
      }

      const agreement = await AgreementService.getAgreementByApplication(applicationId);
      if (!agreement) {
        return NextResponse.json({ agreement: null });
      }
      const full = await AgreementService.getPrintableAgreement(agreement.id);
      return NextResponse.json(full);
    }

    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "agreementId atau applicationId wajib diisi" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Get agreement error:", error);
    return NextResponse.json(
      {
        error: "GET_AGREEMENT_FAILED",
        message: error instanceof Error ? error.message : "Gagal mengambil data akad",
      },
      { status: 400 }
    );
  }
}

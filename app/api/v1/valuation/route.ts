import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  assertBranchAccessOrError,
  hasAnyRole,
} from "@/app/lib/auth/rbac";
import { ValuationService } from "@/app/lib/services/valuation.service";
import { UserRole } from "@/generated/prisma/enums";

const createValuationSchema = z.object({
  action: z.literal("create").optional(),
  applicationId: z.string().uuid(),
  itemId: z.string().uuid(),
  marketValue: z.union([z.number().positive(), z.string()]),
  collateralValue: z.union([z.number().positive(), z.string()]),
  maximumQardh: z.union([z.number().positive(), z.string()]),
  conditionNotes: z.string().max(1000).optional(),
  valuationNotes: z.string().max(1000).optional(),
});

const submitValuationSchema = z.object({
  action: z.literal("submit"),
  valuationId: z.string().uuid(),
});

const approveValuationSchema = z.object({
  action: z.literal("approve"),
  valuationId: z.string().uuid(),
  approvedQardh: z.union([z.number().positive(), z.string()]).optional(),
});

const rejectValuationSchema = z.object({
  action: z.literal("reject"),
  valuationId: z.string().uuid(),
  reason: z.string().trim().min(3).max(500),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.APPRAISER, UserRole.ADMIN, UserRole.SUPER_ADMIN],
    });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const action = body?.action ?? "create";

    if (action === "submit") {
      if (!hasAnyRole(auth.user, [UserRole.APPRAISER, UserRole.SUPER_ADMIN])) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Hanya Appraiser yang dapat mengirim taksiran" },
          { status: 403 }
        );
      }
      const parsed = submitValuationSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const existing = await prisma.valuation.findUnique({
        where: { id: parsed.data.valuationId },
        include: { application: { select: { branchId: true } } },
      });
      if (!existing) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Penilaian tidak ditemukan" }, { status: 404 });
      }
      const denied = assertBranchAccessOrError(auth.user, existing.application.branchId);
      if (denied) return denied;

      const valuation = await ValuationService.submitValuation(
        parsed.data.valuationId,
        auth.user.id
      );
      return NextResponse.json({ valuation });
    }

    if (action === "approve") {
      if (!hasAnyRole(auth.user, [UserRole.ADMIN, UserRole.SUPER_ADMIN])) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Hanya Admin atau Super Admin yang dapat menyetujui taksiran" },
          { status: 403 }
        );
      }
      const parsed = approveValuationSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const existing = await prisma.valuation.findUnique({
        where: { id: parsed.data.valuationId },
        include: { application: { select: { branchId: true } } },
      });
      if (!existing) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Penilaian tidak ditemukan" }, { status: 404 });
      }
      const denied = assertBranchAccessOrError(auth.user, existing.application.branchId);
      if (denied) return denied;

      const valuation = await ValuationService.approveValuation(
        parsed.data.valuationId,
        auth.user.id,
        parsed.data.approvedQardh
      );
      return NextResponse.json({ valuation });
    }

    if (action === "reject") {
      if (!hasAnyRole(auth.user, [UserRole.ADMIN, UserRole.SUPER_ADMIN])) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Hanya Admin atau Super Admin yang dapat menolak taksiran" },
          { status: 403 }
        );
      }
      const parsed = rejectValuationSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const existing = await prisma.valuation.findUnique({
        where: { id: parsed.data.valuationId },
        include: { application: { select: { branchId: true } } },
      });
      if (!existing) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Penilaian tidak ditemukan" }, { status: 404 });
      }
      const denied = assertBranchAccessOrError(auth.user, existing.application.branchId);
      if (denied) return denied;

      const valuation = await ValuationService.rejectValuation(
        parsed.data.valuationId,
        auth.user.id,
        parsed.data.reason
      );
      return NextResponse.json({ valuation });
    }

    // Create valuation (APPRAISER / ADMIN / SUPER_ADMIN)
    const parsed = createValuationSchema.safeParse(body);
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

    const valuation = await ValuationService.createValuation({
      applicationId: parsed.data.applicationId,
      itemId: parsed.data.itemId,
      appraiserId: auth.user.id,
      marketValue: parsed.data.marketValue,
      collateralValue: parsed.data.collateralValue,
      maximumQardh: parsed.data.maximumQardh,
      conditionNotes: parsed.data.conditionNotes,
      valuationNotes: parsed.data.valuationNotes,
    });

    return NextResponse.json({ valuation }, { status: 201 });
  } catch (error) {
    console.error("Valuation API error:", error);
    return NextResponse.json(
      {
        error: "VALUATION_FAILED",
        message: error instanceof Error ? error.message : "Gagal memproses penilaian",
      },
      { status: 400 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.APPRAISER, UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.STAFF],
    });
    if (!auth.ok) return auth.response;

    const applicationId = request.nextUrl.searchParams.get("applicationId");
    if (!applicationId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "applicationId wajib diisi" },
        { status: 400 }
      );
    }

    const app = await prisma.pawnApplication.findUnique({
      where: { id: applicationId },
      select: { branchId: true },
    });
    if (!app) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Pengajuan tidak ditemukan" }, { status: 404 });
    }
    const denied = assertBranchAccessOrError(auth.user, app.branchId);
    if (denied) return denied;

    const valuations = await ValuationService.getValuationsByApplication(applicationId);
    return NextResponse.json({ valuations });
  } catch (error) {
    console.error("Get valuations error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil data penilaian" },
      { status: 500 }
    );
  }
}

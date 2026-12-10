import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, assertBranchAccessOrError } from "@/app/lib/auth/rbac";
import { ApprovalService } from "@/app/lib/services/approval.service";
import { UserRole } from "@/generated/prisma/enums";

const approveSchema = z.object({
  action: z.literal("approve"),
  applicationId: z.string().uuid(),
  approvedQardh: z.union([z.number().positive(), z.string()]),
  notes: z.string().max(1000).optional(),
  deliveryDeadlineDays: z.number().int().min(1).max(14).optional(),
});

const rejectSchema = z.object({
  action: z.literal("reject"),
  applicationId: z.string().uuid(),
  rejectionReason: z.string().trim().min(3).max(500),
  notes: z.string().max(1000).optional(),
});

const revisionSchema = z.object({
  action: z.literal("revision"),
  applicationId: z.string().uuid(),
  notes: z.string().trim().min(3).max(500),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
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

    const preview = await ApprovalService.previewApprovalFees(applicationId);
    return NextResponse.json({ preview });
  } catch (error) {
    return NextResponse.json(
      {
        error: "FEE_PREVIEW_FAILED",
        message: error instanceof Error ? error.message : "Gagal menghitung pratinjau biaya",
      },
      { status: 400 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
    });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const action = body?.action;

    const applicationId = typeof body?.applicationId === "string" ? body.applicationId : "";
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

    if (action === "approve") {
      const parsed = approveSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      // Server ALWAYS computes Ujrah & Administrative fee from active FeeRules
      const result = await ApprovalService.approveApplication({
        applicationId: parsed.data.applicationId,
        adminId: auth.user.id,
        approvedQardh: parsed.data.approvedQardh,
        notes: parsed.data.notes,
        deliveryDeadlineDays: parsed.data.deliveryDeadlineDays,
      });
      return NextResponse.json(result);
    }

    if (action === "reject") {
      const parsed = rejectSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const result = await ApprovalService.rejectApplication({
        applicationId: parsed.data.applicationId,
        adminId: auth.user.id,
        rejectionReason: parsed.data.rejectionReason,
        notes: parsed.data.notes,
      });
      return NextResponse.json(result);
    }

    if (action === "revision") {
      const parsed = revisionSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const result = await ApprovalService.requestRevision({
        applicationId: parsed.data.applicationId,
        adminId: auth.user.id,
        notes: parsed.data.notes,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json(
      { error: "INVALID_ACTION", message: "Action harus approve, reject, atau revision" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Approval API error:", error);
    return NextResponse.json(
      {
        error: "APPROVAL_FAILED",
        message: error instanceof Error ? error.message : "Gagal memproses keputusan persetujuan",
      },
      { status: 400 }
    );
  }
}

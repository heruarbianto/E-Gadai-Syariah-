import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  isStaffUser,
  isSuperAdmin,
} from "@/app/lib/auth/rbac";
import { PawnService } from "@/app/lib/services/pawn.service";
import { ApplicationStatus, UserRole } from "@/generated/prisma/enums";

const VALID_APP_STATUSES = new Set<string>(Object.values(ApplicationStatus));

const createPawnSchema = z.object({
  branchId: z.string().uuid().optional(),
  requestedDurationDays: z.number().int().min(7).max(365),
  notes: z.string().max(1000).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.CUSTOMER],
    });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const parsed = createPawnSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    // Resolve branchId (use requested branch or default active branch)
    let branchId = parsed.data.branchId;
    if (!branchId) {
      const defaultBranch = await prisma.branch.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (!defaultBranch) {
        return NextResponse.json(
          { error: "NO_BRANCH", message: "Tidak ada cabang aktif tersedia" },
          { status: 400 }
        );
      }
      branchId = defaultBranch.id;
    }

    const application = await PawnService.createApplication({
      customerId: auth.user.id,
      branchId,
      requestedDurationDays: parsed.data.requestedDurationDays,
      notes: parsed.data.notes,
    });

    return NextResponse.json({ application }, { status: 201 });
  } catch (error) {
    console.error("Create pawn error:", error);
    return NextResponse.json(
      {
        error: "CREATE_PAWN_FAILED",
        message: error instanceof Error ? error.message : "Gagal membuat pengajuan gadai",
      },
      { status: 400 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const rawStatus = request.nextUrl.searchParams.get("status");
    const status =
      rawStatus && VALID_APP_STATUSES.has(rawStatus)
        ? (rawStatus as ApplicationStatus)
        : undefined;

    if (isStaffUser(auth.user)) {
      const branchIds = isSuperAdmin(auth.user)
        ? undefined
        : auth.user.branchIds;
      if (branchIds && branchIds.length === 0) {
        return NextResponse.json({ applications: [] });
      }
      const applications = await PawnService.getApplicationsByBranch(branchIds, status);
      return NextResponse.json({ applications });
    }

    const applications = await PawnService.getApplicationsByCustomer(
      auth.user.id,
      status
    );
    return NextResponse.json({ applications });
  } catch (error) {
    console.error("List pawn applications error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil daftar pengajuan" },
      { status: 500 }
    );
  }
}

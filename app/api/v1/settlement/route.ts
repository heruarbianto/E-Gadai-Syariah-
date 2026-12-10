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
import { SettlementService } from "@/app/lib/services/settlement.service";
import {
  ItemCondition,
  ItemPhotoType,
  UserRole,
} from "@/generated/prisma/enums";

const releaseItemSchema = z.object({
  action: z.literal("release"),
  applicationId: z.string().uuid(),
  condition: z.nativeEnum(ItemCondition),
  description: z.string().max(1000).optional(),
  photos: z
    .array(
      z.object({
        photoType: z.nativeEnum(ItemPhotoType),
        fileUrl: z.string().min(1).max(500),
        fileHash: z.string().max(128).optional(),
      })
    )
    .optional(),
  customerConfirmed: z.boolean(),
  notes: z.string().max(1000).optional(),
});

const defaultSettlementSchema = z.object({
  action: z.literal("default-settlement"),
  applicationId: z.string().uuid(),
  notes: z.string().max(1000).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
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

    const [settlement, balance] = await Promise.all([
      SettlementService.getSettlementSummary(applicationId),
      SettlementService.calculateSettlementBalance(applicationId).catch(() => null),
    ]);

    return NextResponse.json({ settlement, balance });
  } catch (error) {
    console.error("Get settlement error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil data settlement" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const action = body?.action;

    if (action === "release") {
      if (
        !hasAnyRole(auth.user, [
          UserRole.WAREHOUSE,
          UserRole.STAFF,
          UserRole.CASHIER,
          UserRole.ADMIN,
          UserRole.SUPER_ADMIN,
        ])
      ) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Hanya petugas gudang/kasir/admin yang dapat melepas barang" },
          { status: 403 }
        );
      }

      const parsed = releaseItemSchema.safeParse(body);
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

      const result = await SettlementService.releaseItem({
        applicationId: parsed.data.applicationId,
        operatorId: auth.user.id,
        condition: parsed.data.condition,
        description: parsed.data.description,
        photos: parsed.data.photos,
        customerConfirmed: parsed.data.customerConfirmed,
        notes: parsed.data.notes,
      });

      return NextResponse.json(result);
    }

    if (action === "default-settlement") {
      if (
        !hasAnyRole(auth.user, [
          UserRole.ADMIN,
          UserRole.SUPER_ADMIN,
          UserRole.AUCTION_ADMIN,
        ])
      ) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Hanya Admin atau Admin Lelang yang dapat memulai tahap penyelesaian wanprestasi" },
          { status: 403 }
        );
      }

      const parsed = defaultSettlementSchema.safeParse(body);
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

      const updated = await SettlementService.initiateDefaultSettlement({
        applicationId: parsed.data.applicationId,
        actorId: auth.user.id,
        notes: parsed.data.notes,
      });

      return NextResponse.json({ application: updated });
    }

    return NextResponse.json(
      { error: "INVALID_ACTION", message: "Action harus release atau default-settlement" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Settlement API error:", error);
    return NextResponse.json(
      {
        error: "SETTLEMENT_FAILED",
        message: error instanceof Error ? error.message : "Gagal memproses penyelesaian",
      },
      { status: 400 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  assertBranchAccessOrError,
  hasAnyRole,
} from "@/app/lib/auth/rbac";
import { HandoverService } from "@/app/lib/services/handover.service";
import {
  ItemCondition,
  ItemPhotoType,
  UserRole,
} from "@/generated/prisma/enums";

const receiveItemSchema = z.object({
  action: z.literal("receive").optional(),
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
    .default([]),
  storageLocationId: z.string().uuid(),
  customerConfirmed: z.boolean().optional(),
  notes: z.string().max(1000).optional(),
});

const confirmHandoverSchema = z.object({
  action: z.literal("confirm"),
  handoverId: z.string().uuid(),
});

const moveStorageSchema = z.object({
  action: z.literal("move"),
  itemId: z.string().uuid(),
  toLocationId: z.string().uuid(),
  notes: z.string().max(500).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const action = body?.action ?? "receive";

    if (action === "confirm") {
      const parsed = confirmHandoverSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }

      const handover = await prisma.itemHandover.findUnique({
        where: { id: parsed.data.handoverId },
        include: { application: { select: { customerId: true, branchId: true } } },
      });

      if (!handover) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Serah terima tidak ditemukan" }, { status: 404 });
      }

      const isCustomer = handover.application.customerId === auth.user.id;
      const isOperator = hasAnyRole(auth.user, [
        UserRole.WAREHOUSE,
        UserRole.STAFF,
        UserRole.ADMIN,
        UserRole.SUPER_ADMIN,
      ]);

      if (!isCustomer && !isOperator) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
      }

      if (!isCustomer) {
        const denied = assertBranchAccessOrError(auth.user, handover.application.branchId);
        if (denied) return denied;
      }

      // Derive isCustomer strictly from server auth, NEVER from request body!
      const updated = await HandoverService.confirmHandover(
        parsed.data.handoverId,
        auth.user.id,
        isCustomer
      );

      return NextResponse.json({ handover: updated });
    }

    if (action === "move") {
      if (
        !hasAnyRole(auth.user, [
          UserRole.WAREHOUSE,
          UserRole.ADMIN,
          UserRole.SUPER_ADMIN,
        ])
      ) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Hanya petugas gudang atau admin yang dapat memindahkan barang" },
          { status: 403 }
        );
      }

      const parsed = moveStorageSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }

      const item = await prisma.pawnItem.findUnique({
        where: { id: parsed.data.itemId },
        include: { application: { select: { branchId: true } } },
      });
      if (!item) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Barang tidak ditemukan" }, { status: 404 });
      }
      const denied = assertBranchAccessOrError(auth.user, item.application.branchId);
      if (denied) return denied;

      const result = await HandoverService.moveStorageItem({
        itemId: parsed.data.itemId,
        toLocationId: parsed.data.toLocationId,
        operatorId: auth.user.id,
        notes: parsed.data.notes,
      });

      return NextResponse.json(result);
    }

    // Receive item: WAREHOUSE, STAFF, ADMIN, SUPER_ADMIN only
    if (
      !hasAnyRole(auth.user, [
        UserRole.WAREHOUSE,
        UserRole.STAFF,
        UserRole.ADMIN,
        UserRole.SUPER_ADMIN,
      ])
    ) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "Hanya petugas gudang/loket yang dapat menerima barang jaminan" },
        { status: 403 }
      );
    }

    const parsed = receiveItemSchema.safeParse(body);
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

    const result = await HandoverService.receiveItem({
      applicationId: parsed.data.applicationId,
      operatorId: auth.user.id,
      condition: parsed.data.condition,
      description: parsed.data.description,
      photos: parsed.data.photos,
      storageLocationId: parsed.data.storageLocationId,
      customerConfirmed: parsed.data.customerConfirmed,
      notes: parsed.data.notes,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("Handover API error:", error);
    return NextResponse.json(
      {
        error: "HANDOVER_FAILED",
        message: error instanceof Error ? error.message : "Gagal memproses serah terima",
      },
      { status: 400 }
    );
  }
}

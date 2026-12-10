import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  requireAuth,
  isStaffUser,
  canAccessBranch,
  hasAnyRole,
} from "@/app/lib/auth/rbac";
import { PawnService } from "@/app/lib/services/pawn.service";
import {
  ItemCategory,
  ItemCondition,
  ItemPhotoType,
  UserRole,
} from "@/generated/prisma/enums";

const addItemSchema = z.object({
  action: z.literal("addItem"),
  category: z.nativeEnum(ItemCategory),
  name: z.string().trim().min(2).max(160),
  brand: z.string().trim().max(100).optional(),
  model: z.string().trim().max(100).optional(),
  serialNumber: z.string().trim().max(120).optional(),
  imei: z.string().trim().max(60).optional(),
  year: z.number().int().min(1950).max(2100).optional(),
  condition: z.nativeEnum(ItemCondition).optional(),
  conditionDescription: z.string().max(1000).optional(),
  estimatedMarketValue: z.union([z.number().positive(), z.string()]).optional(),
});

const addPhotoSchema = z.object({
  action: z.literal("addPhoto"),
  type: z.nativeEnum(ItemPhotoType),
  fileUrl: z.string().min(1).max(500),
  fileHash: z.string().max(128).optional(),
});

const submitSchema = z.object({
  action: z.literal("submit"),
});

const startReviewSchema = z.object({
  action: z.literal("startReview"),
  notes: z.string().max(500).optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const application = await PawnService.getApplicationById(id);

    if (!application) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Pengajuan gadai tidak ditemukan" },
        { status: 404 }
      );
    }

    const isOwner = application.customerId === auth.user.id;
    const isBranchStaff =
      isStaffUser(auth.user) && canAccessBranch(auth.user, application.branchId);

    if (!isOwner && !isBranchStaff) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "Anda tidak memiliki akses ke pengajuan ini" },
        { status: 403 }
      );
    }

    return NextResponse.json({ application });
  } catch (error) {
    console.error("Get pawn application error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat detail pengajuan" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const application = await PawnService.getApplicationById(id);
    if (!application) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "Pengajuan gadai tidak ditemukan" },
        { status: 404 }
      );
    }

    const body = await request.json();
    const action = body?.action;

    if (action === "addItem") {
      if (application.customerId !== auth.user.id) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Hanya pemilik pengajuan yang dapat mengubah barang" }, { status: 403 });
      }
      const parsed = addItemSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const item = await PawnService.addItem({
        applicationId: id,
        actorId: auth.user.id,
        category: parsed.data.category,
        name: parsed.data.name,
        brand: parsed.data.brand,
        model: parsed.data.model,
        serialNumber: parsed.data.serialNumber,
        imei: parsed.data.imei,
        year: parsed.data.year,
        condition: parsed.data.condition,
        conditionDescription: parsed.data.conditionDescription,
        estimatedMarketValue: parsed.data.estimatedMarketValue,
      });
      return NextResponse.json({ item });
    }

    if (action === "addPhoto") {
      if (application.customerId !== auth.user.id) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Hanya pemilik pengajuan yang dapat menambah foto" }, { status: 403 });
      }
      if (!application.item) {
        return NextResponse.json({ error: "NO_ITEM", message: "Tambahkan data barang terlebih dahulu" }, { status: 400 });
      }
      const parsed = addPhotoSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const photo = await PawnService.addPhoto({
        itemId: application.item.id,
        actorId: auth.user.id,
        type: parsed.data.type,
        fileUrl: parsed.data.fileUrl,
        fileHash: parsed.data.fileHash,
      });
      return NextResponse.json({ photo }, { status: 201 });
    }

    if (action === "submit") {
      if (application.customerId !== auth.user.id) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Hanya pemilik pengajuan yang dapat mengirim pengajuan" }, { status: 403 });
      }
      const parsed = submitSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const updated = await PawnService.submitApplication(id, auth.user.id);
      return NextResponse.json({ application: updated });
    }

    if (action === "startReview") {
      const canReview =
        hasAnyRole(auth.user, [
          UserRole.SUPER_ADMIN,
          UserRole.ADMIN,
          UserRole.STAFF,
          UserRole.APPRAISER,
        ]) && canAccessBranch(auth.user, application.branchId);

      if (!canReview) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Anda tidak memiliki izin meninjau pengajuan di cabang ini" },
          { status: 403 }
        );
      }

      const parsed = startReviewSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }

      const updated = await PawnService.startReview(id, auth.user.id, parsed.data.notes);
      return NextResponse.json({ application: updated });
    }

    return NextResponse.json(
      { error: "INVALID_ACTION", message: "Action tidak dikenali" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Update pawn application error:", error);
    return NextResponse.json(
      {
        error: "UPDATE_PAWN_FAILED",
        message: error instanceof Error ? error.message : "Gagal memperbarui pengajuan",
      },
      { status: 400 }
    );
  }
}

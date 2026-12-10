import crypto from "crypto";
import path from "path";
import { mkdir, writeFile } from "fs/promises";
import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth } from "@/app/lib/auth/rbac";
import { PawnService } from "@/app/lib/services/pawn.service";
import { FileOwnerType, ItemPhotoType } from "@/generated/prisma/enums";

export const runtime = "nodejs";

const ITEM_PHOTO_DIR = path.join(process.cwd(), "uploads", "pawn-items");
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const VALID_PHOTO_TYPES = new Set<string>(Object.values(ItemPhotoType));

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;

    const formData = await request.formData();
    const itemId = String(formData.get("itemId") || "");
    const photoTypeRaw = String(formData.get("type") || "");
    const file = formData.get("file") as File | null;

    if (!itemId || !VALID_PHOTO_TYPES.has(photoTypeRaw) || !file) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "itemId, type, dan file wajib diisi" },
        { status: 400 }
      );
    }

    const item = await prisma.pawnItem.findUnique({
      where: { id: itemId },
      include: { application: true },
    });

    if (!item) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Barang tidak ditemukan" }, { status: 404 });
    }

    if (item.application.customerId !== auth.user.id) {
      return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
    }

    if (file.size === 0 || file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: "INVALID_FILE", message: "Ukuran foto maksimal 5MB" },
        { status: 400 }
      );
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const processed = await sharp(rawBuffer)
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();

    const sha256 = crypto.createHash("sha256").update(processed).digest("hex");
    const fileName = `${itemId}-${photoTypeRaw.toLowerCase()}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.webp`;

    await mkdir(ITEM_PHOTO_DIR, { recursive: true });
    await writeFile(path.join(ITEM_PHOTO_DIR, fileName), processed);

    const photo = await PawnService.addPhoto({
      itemId,
      actorId: auth.user.id,
      type: photoTypeRaw as ItemPhotoType,
      fileUrl: fileName,
      fileHash: sha256,
    });

    await prisma.fileAsset.create({
      data: {
        ownerType: FileOwnerType.ITEM,
        ownerId: itemId,
        originalName: file.name || `${photoTypeRaw}.webp`,
        storageKey: fileName,
        mimeType: "image/webp",
        sizeBytes: BigInt(processed.length),
        sha256,
        isPrivate: true,
      },
    });

    return NextResponse.json(
      {
        photo: {
          ...photo,
          downloadUrl: `/api/v1/pawn/photos/${photo.id}`,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Upload pawn photo error:", error);
    return NextResponse.json(
      {
        error: "UPLOAD_FAILED",
        message: error instanceof Error ? error.message : "Gagal mengunggah foto barang",
      },
      { status: 400 }
    );
  }
}

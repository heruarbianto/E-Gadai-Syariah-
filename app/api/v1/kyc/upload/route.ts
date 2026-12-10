import crypto from "crypto";
import path from "path";
import { mkdir, writeFile } from "fs/promises";
import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth } from "@/app/lib/auth/rbac";
import { DocumentType, VerificationStatus } from "@/generated/prisma/enums";
import { KycService } from "@/app/lib/services/kyc.service";

export const runtime = "nodejs";

const KYC_DIR = path.join(process.cwd(), "uploads", "kyc");
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

async function saveValidatedImage(file: File, userId: string, label: string) {
  if (file.size === 0 || file.size > MAX_SIZE_BYTES) {
    throw new Error(`Ukuran file ${label} harus antara 1 byte hingga 5MB`);
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());

  // Re-encode with sharp to validate real image content & strip EXIF/scripts
  const processed = await sharp(rawBuffer)
    .rotate()
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();

  const sha256 = crypto.createHash("sha256").update(processed).digest("hex");
  const fileName = `${userId}-${label}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.webp`;

  await mkdir(KYC_DIR, { recursive: true });
  await writeFile(path.join(KYC_DIR, fileName), processed);

  return {
    fileName,
    sha256,
    sizeBytes: processed.length,
    mimeType: "image/webp",
    originalName: file.name || `${label}.webp`,
  };
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const userId = auth.user.id;

    const profile = await prisma.userProfile.findUnique({
      where: { userId },
      select: { isComplete: true, nik: true },
    });

    if (!profile?.isComplete) {
      return NextResponse.json(
        {
          error: "PROFILE_INCOMPLETE",
          message: "Lengkapi profil terlebih dahulu sebelum mengunggah dokumen KYC.",
        },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const ktpFile = formData.get("ktp") as File | null;
    const selfieFile = formData.get("selfie") as File | null;

    if (!ktpFile && !selfieFile) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "Minimal unggah foto KTP atau Selfie dengan KTP." },
        { status: 400 }
      );
    }

    // Check which document types still need upload
    const existingDocs = await prisma.identityDocument.findMany({
      where: {
        userId,
        type: { in: [DocumentType.KTP, DocumentType.SELFIE_WITH_KTP] },
        verificationStatus: { in: [VerificationStatus.PENDING, VerificationStatus.VERIFIED] },
      },
      select: { type: true },
    });
    const activeTypes = new Set(existingDocs.map((d) => d.type));

    const results = [];

    if (ktpFile && !activeTypes.has(DocumentType.KTP)) {
      const saved = await saveValidatedImage(ktpFile, userId, "ktp");
      const doc = await KycService.submitIdentityDocument({
        userId,
        type: DocumentType.KTP,
        documentNumber: profile.nik ?? undefined,
        fileUrl: saved.fileName,
        fileHash: saved.sha256,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
      });
      results.push(doc);
    }

    if (selfieFile && !activeTypes.has(DocumentType.SELFIE_WITH_KTP)) {
      const saved = await saveValidatedImage(selfieFile, userId, "selfie");
      const doc = await KycService.submitIdentityDocument({
        userId,
        type: DocumentType.SELFIE_WITH_KTP,
        fileUrl: saved.fileName,
        fileHash: saved.sha256,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
      });
      results.push(doc);
    }

    if (results.length === 0) {
      return NextResponse.json(
        {
          error: "KYC_ALREADY_SUBMITTED",
          message: "Dokumen KYC sudah diunggah dan sedang menunggu verifikasi atau sudah terverifikasi.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        message: "Dokumen KYC berhasil diunggah dan menunggu verifikasi admin.",
        data: results.map((d) => ({
          id: d.id,
          type: d.type,
          verificationStatus: d.verificationStatus,
          fileHash: d.fileHash,
          downloadUrl: `/api/v1/kyc/documents/${d.id}`,
        })),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("KYC Upload Error:", error);
    return NextResponse.json(
      {
        error: "KYC_UPLOAD_FAILED",
        message: error instanceof Error ? error.message : "Gagal mengunggah dokumen KYC",
      },
      { status: 400 }
    );
  }
}

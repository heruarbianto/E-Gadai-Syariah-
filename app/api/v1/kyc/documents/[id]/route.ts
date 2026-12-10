import path from "path";
import { readFile } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, hasAnyRole } from "@/app/lib/auth/rbac";
import { UserRole } from "@/generated/prisma/enums";

export const runtime = "nodejs";

const KYC_DIR = path.join(process.cwd(), "uploads", "kyc");

/**
 * Point 67: Private authenticated serving of KYC documents.
 * Only the document owner or ADMIN / SUPER_ADMIN may access.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const doc = await prisma.identityDocument.findUnique({
      where: { id },
    });

    if (!doc) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Dokumen tidak ditemukan" }, { status: 404 });
    }

    const isOwner = doc.userId === auth.user.id;
    const isAdmin = hasAnyRole(auth.user, [UserRole.ADMIN, UserRole.SUPER_ADMIN]);

    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
    }

    const safeFileName = path.basename(doc.fileUrl);
    const fullPath = path.join(KYC_DIR, safeFileName);
    const buffer = await readFile(fullPath);

    const ext = path.extname(safeFileName).toLowerCase();
    const contentType =
      ext === ".png"
        ? "image/png"
        : ext === ".jpg" || ext === ".jpeg"
          ? "image/jpeg"
          : "image/webp";

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "FILE_NOT_FOUND", message: "Berkas dokumen tidak ditemukan di penyimpanan" },
      { status: 404 }
    );
  }
}

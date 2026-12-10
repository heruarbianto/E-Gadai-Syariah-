import path from "path";
import { readFile } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, isStaffUser, canAccessBranch } from "@/app/lib/auth/rbac";

export const runtime = "nodejs";

const ITEM_PHOTO_DIR = path.join(process.cwd(), "uploads", "pawn-items");

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const photo = await prisma.pawnItemPhoto.findUnique({
      where: { id },
      include: {
        item: {
          include: {
            application: { select: { customerId: true, branchId: true } },
            auctionItem: { select: { id: true } },
          },
        },
      },
    });

    if (!photo) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }

    const isOwner = photo.item.application.customerId === auth.user.id;
    const isBranchStaff =
      isStaffUser(auth.user) && canAccessBranch(auth.user, photo.item.application.branchId);
    const isAuctionItem = Boolean(photo.item.auctionItem);

    if (!isOwner && !isBranchStaff && !isAuctionItem) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }

    const safeFileName = path.basename(photo.fileUrl);
    const buffer = await readFile(path.join(ITEM_PHOTO_DIR, safeFileName));

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "FILE_NOT_FOUND" }, { status: 404 });
  }
}

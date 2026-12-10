import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { requireAuth } from "@/app/lib/auth/rbac";
import { UserRole, VerificationStatus } from "@/generated/prisma/enums";
import { KycService } from "@/app/lib/services/kyc.service";

const VALID_STATUSES = new Set<string>(Object.values(VerificationStatus));

const reviewKycSchema = z.object({
  userId: z.string().uuid().optional(),
  documentId: z.string().uuid().optional(),
  action: z.enum(["VERIFY", "REJECT"]),
  rejectionReason: z.string().max(500).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
    });
    if (!auth.ok) return auth.response;

    const rawStatus = request.nextUrl.searchParams.get("status") || "PENDING";
    const statusFilter = VALID_STATUSES.has(rawStatus)
      ? (rawStatus as VerificationStatus)
      : VerificationStatus.PENDING;

    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
    const limit = Math.min(50, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 20)));
    const skip = (page - 1) * limit;

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where: {
          deletedAt: null,
          identityDocuments: {
            some: { verificationStatus: statusFilter },
          },
        },
        select: {
          id: true,
          email: true,
          phone: true,
          status: true,
          createdAt: true,
          profile: {
            select: {
              fullName: true,
              nik: true,
              address: true,
              city: true,
              province: true,
              isComplete: true,
            },
          },
          identityDocuments: {
            select: {
              id: true,
              type: true,
              documentNumber: true,
              verificationStatus: true,
              rejectionReason: true,
              verifiedAt: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.user.count({
        where: {
          deletedAt: null,
          identityDocuments: {
            some: { verificationStatus: statusFilter },
          },
        },
      }),
    ]);

    return NextResponse.json({
      data: users.map((u) => ({
        ...u,
        identityDocuments: u.identityDocuments.map((d) => ({
          ...d,
          downloadUrl: `/api/v1/kyc/documents/${d.id}`,
        })),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Admin KYC GET error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat antrean verifikasi KYC" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
    });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const parsed = reviewKycSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { userId, documentId, action, rejectionReason } = parsed.data;

    if (documentId) {
      const result = await KycService.verifyIdentityDocument({
        documentId,
        verifiedById: auth.user.id,
        status: action === "VERIFY" ? "VERIFIED" : "REJECTED",
        rejectionReason,
      });
      return NextResponse.json({
        message:
          action === "VERIFY"
            ? "Dokumen KYC berhasil diverifikasi"
            : "Dokumen KYC ditolak",
        data: result,
      });
    }

    if (userId) {
      const result = await KycService.reviewUserKyc({
        userId,
        verifiedById: auth.user.id,
        action,
        rejectionReason,
      });
      return NextResponse.json({
        message:
          action === "VERIFY"
            ? "KYC nasabah disetujui dan akun diaktifkan"
            : "KYC nasabah ditolak",
        data: result,
      });
    }

    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "userId atau documentId wajib diisi" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Admin KYC PATCH error:", error);
    return NextResponse.json(
      {
        error: "KYC_REVIEW_FAILED",
        message: error instanceof Error ? error.message : "Gagal memproses verifikasi KYC",
      },
      { status: 400 }
    );
  }
}

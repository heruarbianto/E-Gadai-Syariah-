import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, hasAnyRole } from "@/app/lib/auth/rbac";
import { AuditAction, UserRole } from "@/generated/prisma/enums";

const createBankSchema = z.object({
  bankName: z.string().trim().min(2).max(80),
  accountNumber: z.string().trim().regex(/^\d{6,25}$/, "Nomor rekening harus 6-25 digit angka"),
  accountName: z.string().trim().min(2).max(120),
  isPrimary: z.boolean().optional(),
});

const verifyBankSchema = z.object({
  bankAccountId: z.string().uuid(),
  isVerified: z.boolean(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const targetUserId = request.nextUrl.searchParams.get("userId");
    const isAdmin = hasAnyRole(auth.user, [
      UserRole.ADMIN,
      UserRole.SUPER_ADMIN,
      UserRole.CASHIER,
      UserRole.STAFF,
    ]);

    const userId = targetUserId && isAdmin ? targetUserId : auth.user.id;

    const accounts = await prisma.bankAccount.findMany({
      where: { userId },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ bankAccounts: accounts });
  } catch (error) {
    console.error("Get bank accounts error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil data rekening bank" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const parsed = createBankSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const account = await prisma.$transaction(async (tx) => {
      if (parsed.data.isPrimary) {
        await tx.bankAccount.updateMany({
          where: { userId: auth.user.id },
          data: { isPrimary: false },
        });
      }

      const created = await tx.bankAccount.create({
        data: {
          userId: auth.user.id,
          bankName: parsed.data.bankName,
          accountNumber: parsed.data.accountNumber,
          accountName: parsed.data.accountName,
          isPrimary: parsed.data.isPrimary ?? true,
          isVerified: false,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: auth.user.id,
          action: AuditAction.CREATE,
          entityType: "BankAccount",
          entityId: created.id,
          afterData: { bankName: created.bankName, accountName: created.accountName },
        },
      });

      return created;
    });

    return NextResponse.json({ bankAccount: account }, { status: 201 });
  } catch (error) {
    console.error("Create bank account error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal menambahkan rekening bank" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.CASHIER],
    });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const parsed = verifyBankSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.bankAccount.findUnique({
        where: { id: parsed.data.bankAccountId },
      });
      if (!existing) throw new Error("Rekening bank tidak ditemukan");

      const account = await tx.bankAccount.update({
        where: { id: existing.id },
        data: { isVerified: parsed.data.isVerified },
      });

      await tx.auditLog.create({
        data: {
          actorId: auth.user.id,
          action: AuditAction.VERIFY,
          entityType: "BankAccount",
          entityId: account.id,
          beforeData: { isVerified: existing.isVerified },
          afterData: { isVerified: account.isVerified },
        },
      });

      return account;
    });

    return NextResponse.json({ bankAccount: updated });
  } catch (error) {
    return NextResponse.json(
      {
        error: "VERIFY_BANK_FAILED",
        message: error instanceof Error ? error.message : "Gagal memverifikasi rekening",
      },
      { status: 400 }
    );
  }
}

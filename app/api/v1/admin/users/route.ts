import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, isSuperAdmin } from "@/app/lib/auth/rbac";
import { AuditAction, UserRole, UserStatus } from "@/generated/prisma/enums";

const updateUserSchema = z.object({
  userId: z.string().uuid(),
  status: z.nativeEnum(UserStatus).optional(),
  assignRole: z
    .object({
      role: z.nativeEnum(UserRole),
      branchId: z.string().uuid().nullable().optional(),
    })
    .optional(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN],
    });
    if (!auth.ok) return auth.response;

    const users = await prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        email: true,
        phone: true,
        status: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
        profile: {
          select: { fullName: true, nik: true, isComplete: true },
        },
        roles: {
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ users });
  } catch (error) {
    console.error("List users error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat daftar pengguna" },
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
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (
      parsed.data.assignRole?.role === UserRole.SUPER_ADMIN &&
      !isSuperAdmin(auth.user)
    ) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "Hanya SUPER_ADMIN yang dapat menetapkan role SUPER_ADMIN" },
        { status: 403 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: parsed.data.userId },
        select: { id: true, status: true },
      });
      if (!target) throw new Error("Pengguna tidak ditemukan");

      if (parsed.data.status) {
        await tx.user.update({
          where: { id: target.id },
          data: { status: parsed.data.status },
        });
      }

      if (parsed.data.assignRole) {
        const branchId = parsed.data.assignRole.branchId ?? null;
        const exists = await tx.userRoleAssignment.findFirst({
          where: {
            userId: target.id,
            role: parsed.data.assignRole.role,
            branchId,
          },
        });
        if (!exists) {
          await tx.userRoleAssignment.create({
            data: {
              userId: target.id,
              role: parsed.data.assignRole.role,
              branchId,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: auth.user.id,
          action: AuditAction.UPDATE,
          entityType: "User",
          entityId: target.id,
          beforeData: { status: target.status },
          afterData: {
            status: parsed.data.status ?? target.status,
            assignedRole: parsed.data.assignRole ?? null,
          },
        },
      });

      return tx.user.findUnique({
        where: { id: target.id },
        select: {
          id: true,
          email: true,
          status: true,
          roles: { include: { branch: { select: { id: true, code: true, name: true } } } },
        },
      });
    });

    return NextResponse.json({ user: result });
  } catch (error) {
    return NextResponse.json(
      {
        error: "UPDATE_USER_FAILED",
        message: error instanceof Error ? error.message : "Gagal memperbarui pengguna",
      },
      { status: 400 }
    );
  }
}

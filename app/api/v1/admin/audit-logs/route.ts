import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth } from "@/app/lib/auth/rbac";
import { UserRole } from "@/generated/prisma/enums";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.ACCOUNTANT],
    });
    if (!auth.ok) return auth.response;

    const entityType = request.nextUrl.searchParams.get("entityType") || undefined;
    const limit = Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 50)));

    const logs = await prisma.auditLog.findMany({
      where: entityType ? { entityType } : undefined,
      include: {
        actor: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return NextResponse.json({ auditLogs: logs });
  } catch (error) {
    console.error("Get audit logs error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil audit log" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, isStaffUser, getBranchWhereClause } from "@/app/lib/auth/rbac";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const includeInactive = request.nextUrl.searchParams.get("all") === "true";

    let where: Record<string, unknown> = includeInactive ? {} : { isActive: true };

    if (isStaffUser(user)) {
      const branchScope = getBranchWhereClause(user);
      if (branchScope === null) {
        return NextResponse.json({ branches: [] });
      }
      if (branchScope.branchId) {
        where = {
          ...where,
          id: branchScope.branchId,
        };
      }
    }

    const branches = await prisma.branch.findMany({
      where,
      select: {
        id: true,
        code: true,
        name: true,
        address: true,
        city: true,
        province: true,
        phone: true,
        isActive: true,
        companyId: true,
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({ branches });
  } catch (error) {
    console.error("Get branches error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil daftar cabang" },
      { status: 500 }
    );
  }
}

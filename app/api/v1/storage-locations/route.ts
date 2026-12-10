import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, assertBranchAccessOrError, getBranchWhereClause } from "@/app/lib/auth/rbac";
import { UserRole } from "@/generated/prisma/enums";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [
        UserRole.SUPER_ADMIN,
        UserRole.ADMIN,
        UserRole.WAREHOUSE,
        UserRole.STAFF,
        UserRole.APPRAISER,
        UserRole.AUCTION_ADMIN,
      ],
    });
    if (!auth.ok) return auth.response;

    const branchIdParam = request.nextUrl.searchParams.get("branchId");
    if (branchIdParam) {
      const denied = assertBranchAccessOrError(auth.user, branchIdParam);
      if (denied) return denied;
    }

    const scope = branchIdParam
      ? { branchId: branchIdParam }
      : getBranchWhereClause(auth.user);

    if (scope === null) {
      return NextResponse.json({ locations: [] });
    }

    const locations = await prisma.storageLocation.findMany({
      where: { ...scope, isActive: true },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        _count: {
          select: {
            assignments: { where: { isCurrent: true } },
          },
        },
      },
      orderBy: [{ code: "asc" }],
    });

    return NextResponse.json({
      locations: locations.map((loc) => ({
        ...loc,
        occupied: loc._count.assignments,
        available:
          loc.capacity !== null
            ? Math.max(0, loc.capacity - loc._count.assignments)
            : null,
      })),
    });
  } catch (error) {
    console.error("Get storage locations error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil lokasi gudang" },
      { status: 500 }
    );
  }
}

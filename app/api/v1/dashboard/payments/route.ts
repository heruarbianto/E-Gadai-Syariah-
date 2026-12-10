import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  isStaffUser,
  getBranchWhereClause,
} from "@/app/lib/auth/rbac";
import { toMoneyNumber } from "@/app/lib/money";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const limit = Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 20)));
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));

    let where: Record<string, unknown>;
    if (isStaffUser(user)) {
      const scope = getBranchWhereClause(user);
      if (scope === null) {
        return NextResponse.json({
          payments: [],
          pagination: { page, limit, total: 0, totalPages: 0 },
        });
      }
      where = { ...scope };
    } else {
      where = { customerId: user.id };
    }

    const [payments, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: {
          application: {
            select: {
              id: true,
              applicationNumber: true,
              status: true,
              item: { select: { name: true } },
            },
          },
          customer: {
            select: {
              email: true,
              profile: { select: { fullName: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: (page - 1) * limit,
      }),
      prisma.payment.count({ where }),
    ]);

    return NextResponse.json({
      payments: payments.map((p) => ({
        id: p.id,
        paymentNumber: p.paymentNumber,
        type: p.type,
        amount: toMoneyNumber(p.amount),
        method: p.method,
        status: p.status,
        referenceNumber: p.referenceNumber,
        paidAt: p.paidAt,
        verifiedAt: p.verifiedAt,
        createdAt: p.createdAt,
        application: p.application,
        customerName: p.customer.profile?.fullName || p.customer.email,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Dashboard payments error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat daftar pembayaran" },
      { status: 500 }
    );
  }
}

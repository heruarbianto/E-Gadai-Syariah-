import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  isStaffUser,
  getBranchWhereClause,
} from "@/app/lib/auth/rbac";
import { ApplicationStatus } from "@/generated/prisma/enums";
import { toMoneyNumber } from "@/app/lib/money";

const VALID_STATUSES = new Set<string>(Object.values(ApplicationStatus));

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const rawStatus = request.nextUrl.searchParams.get("status");
    const limit = Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 20)));
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));

    let where: Record<string, unknown> = {};

    if (isStaffUser(user)) {
      const scope = getBranchWhereClause(user);
      if (scope === null) {
        return NextResponse.json({
          applications: [],
          pagination: { page, limit, total: 0, totalPages: 0 },
        });
      }
      where = { ...scope };
    } else {
      where = { customerId: user.id };
    }

    if (rawStatus && VALID_STATUSES.has(rawStatus)) {
      where.status = rawStatus;
    }

    const [applications, total] = await Promise.all([
      prisma.pawnApplication.findMany({
        where,
        include: {
          customer: {
            select: {
              id: true,
              email: true,
              phone: true,
              profile: { select: { fullName: true, nik: true } },
            },
          },
          branch: { select: { id: true, name: true, code: true } },
          item: {
            include: {
              photos: { take: 1 },
              storageAssignment: { include: { location: true } },
            },
          },
          approvals: {
            where: { decision: "APPROVED" },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          agreement: {
            select: {
              id: true,
              agreementNumber: true,
              status: true,
              qardhAmount: true,
              ujrahAmount: true,
              administrativeFee: true,
              totalRepaymentAmount: true,
              maturityDate: true,
              signatures: { select: { partyType: true } },
            },
          },
          settlement: true,
          deadlines: { where: { completedAt: null }, orderBy: { dueAt: "asc" } },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: (page - 1) * limit,
      }),
      prisma.pawnApplication.count({ where }),
    ]);

    const transformed = applications.map((app) => {
      const qardh =
        app.agreement?.qardhAmount ??
        app.approvals[0]?.approvedQardh ??
        app.item?.qardhAmount ??
        null;

      return {
        id: app.id,
        applicationNumber: app.applicationNumber,
        status: app.status,
        requestedDurationDays: app.requestedDurationDays,
        submittedAt: app.submittedAt,
        approvedAt: app.approvedAt,
        arrivalDeadline: app.arrivalDeadline,
        completedAt: app.completedAt,
        createdAt: app.createdAt,
        branch: app.branch,
        customer: {
          id: app.customer.id,
          email: app.customer.email,
          phone: app.customer.phone,
          name: app.customer.profile?.fullName || app.customer.email,
        },
        item: app.item
          ? {
              id: app.item.id,
              itemCode: app.item.itemCode,
              name: app.item.name,
              category: app.item.category,
              brand: app.item.brand,
              model: app.item.model,
              condition: app.item.condition,
              status: app.item.status,
              storageLocation: app.item.storageAssignment?.location?.code ?? null,
            }
          : null,
        qardhAmount: qardh ? toMoneyNumber(qardh) : 0,
        agreement: app.agreement
          ? {
              id: app.agreement.id,
              agreementNumber: app.agreement.agreementNumber,
              status: app.agreement.status,
              totalRepaymentAmount: toMoneyNumber(app.agreement.totalRepaymentAmount),
              maturityDate: app.agreement.maturityDate,
              signedParties: app.agreement.signatures.map((s) => s.partyType),
            }
          : null,
        settlement: app.settlement
          ? {
              totalDue: toMoneyNumber(app.settlement.totalDue),
              totalPaid: toMoneyNumber(app.settlement.totalPaid),
              remainingAmount: toMoneyNumber(app.settlement.remainingAmount),
              settledAt: app.settlement.settledAt,
            }
          : null,
      };
    });

    return NextResponse.json({
      applications: transformed,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Dashboard applications error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat daftar pengajuan" },
      { status: 500 }
    );
  }
}

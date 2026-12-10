import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  isStaffUser,
  getBranchWhereClause,
} from "@/app/lib/auth/rbac";
import { ApplicationStatus } from "@/generated/prisma/enums";
import { add, toMoneyNumber, ZERO } from "@/app/lib/money";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const staff = isStaffUser(user);

    let appWhere: Record<string, unknown>;
    if (staff) {
      const branchScope = getBranchWhereClause(user);
      if (branchScope === null) {
        return NextResponse.json({
          stats: {
            totalApplications: 0,
            activeLoans: 0,
            pendingReview: 0,
            waitingDelivery: 0,
            paidOff: 0,
            defaulted: 0,
            totalDisbursed: 0,
            totalOutstanding: 0,
            pendingPayments: 0,
            pendingKyc: 0,
          },
        });
      }
      appWhere = branchScope;
    } else {
      appWhere = { customerId: user.id };
    }

    const [
      totalApplications,
      activeLoans,
      pendingReview,
      waitingDelivery,
      paidOff,
      defaulted,
      settlements,
      disbursements,
      pendingPayments,
      pendingKyc,
    ] = await Promise.all([
      prisma.pawnApplication.count({ where: appWhere }),
      prisma.pawnApplication.count({
        where: {
          ...appWhere,
          status: { in: [ApplicationStatus.ACTIVE, ApplicationStatus.PARTIALLY_PAID] },
        },
      }),
      prisma.pawnApplication.count({
        where: {
          ...appWhere,
          status: { in: [ApplicationStatus.SUBMITTED, ApplicationStatus.UNDER_REVIEW] },
        },
      }),
      prisma.pawnApplication.count({
        where: { ...appWhere, status: ApplicationStatus.WAITING_FOR_DELIVERY },
      }),
      prisma.pawnApplication.count({
        where: {
          ...appWhere,
          status: { in: [ApplicationStatus.PAID_OFF, ApplicationStatus.COMPLETED] },
        },
      }),
      prisma.pawnApplication.count({
        where: {
          ...appWhere,
          status: { in: [ApplicationStatus.DEFAULTED, ApplicationStatus.SETTLEMENT, ApplicationStatus.AUCTION] },
        },
      }),
      // Point 64: Outstanding strictly derived from PawnSettlement.remainingAmount
      prisma.pawnSettlement.findMany({
        where: {
          application: {
            ...appWhere,
            status: {
              in: [
                ApplicationStatus.ACTIVE,
                ApplicationStatus.PARTIALLY_PAID,
                ApplicationStatus.DEFAULTED,
                ApplicationStatus.SETTLEMENT,
              ],
            },
          },
        },
        select: { remainingAmount: true },
      }),
      prisma.disbursement.findMany({
        where: {
          status: "PAID",
          application: appWhere,
        },
        select: { amount: true },
      }),
      prisma.payment.count({
        where: {
          status: "PENDING",
          application: appWhere,
        },
      }),
      staff
        ? prisma.identityDocument.count({
            where: { verificationStatus: "PENDING" },
          })
        : Promise.resolve(0),
    ]);

    let totalOutstandingDec = ZERO;
    for (const s of settlements) {
      totalOutstandingDec = add(totalOutstandingDec, s.remainingAmount);
    }

    let totalDisbursedDec = ZERO;
    for (const d of disbursements) {
      totalDisbursedDec = add(totalDisbursedDec, d.amount);
    }

    return NextResponse.json({
      stats: {
        totalApplications,
        activeLoans,
        pendingReview,
        waitingDelivery,
        paidOff,
        defaulted,
        totalDisbursed: toMoneyNumber(totalDisbursedDec),
        totalOutstanding: toMoneyNumber(totalOutstandingDec),
        pendingPayments,
        pendingKyc,
      },
    });
  } catch (error) {
    console.error("Dashboard stats error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat statistik dashboard" },
      { status: 500 }
    );
  }
}

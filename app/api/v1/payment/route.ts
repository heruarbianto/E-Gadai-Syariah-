import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  assertBranchAccessOrError,
  hasAnyRole,
  isStaffUser,
  getBranchWhereClause,
} from "@/app/lib/auth/rbac";
import { withIdempotency } from "@/app/lib/idempotency";
import { PaymentService } from "@/app/lib/services/payment.service";
import {
  PaymentMethod,
  PaymentType,
  UserRole,
} from "@/generated/prisma/enums";

const createPaymentSchema = z.object({
  action: z.literal("create").optional(),
  applicationId: z.string().uuid(),
  type: z.nativeEnum(PaymentType).default(PaymentType.OTHER),
  amount: z.union([z.number().positive(), z.string()]),
  method: z.nativeEnum(PaymentMethod),
  referenceNumber: z.string().trim().max(120).optional(),
  proofUrl: z.string().max(500).optional(),
});

const verifyPaymentSchema = z.object({
  action: z.literal("verify"),
  paymentId: z.string().uuid(),
  status: z.enum(["VERIFIED", "REJECTED"]),
  rejectionReason: z.string().max(500).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const applicationId = request.nextUrl.searchParams.get("applicationId");
    const statusFilter = request.nextUrl.searchParams.get("status");

    if (isStaffUser(auth.user)) {
      const scope = getBranchWhereClause(auth.user);
      if (scope === null) return NextResponse.json({ payments: [] });

      const payments = await prisma.payment.findMany({
        where: {
          ...scope,
          ...(applicationId ? { applicationId } : {}),
          ...(statusFilter ? { status: statusFilter as never } : {}),
        },
        include: {
          application: {
            select: {
              id: true,
              applicationNumber: true,
              status: true,
              settlement: true,
            },
          },
          customer: {
            select: {
              id: true,
              email: true,
              profile: { select: { fullName: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      return NextResponse.json({ payments });
    }

    const payments = await prisma.payment.findMany({
      where: {
        customerId: auth.user.id,
        ...(applicationId ? { applicationId } : {}),
      },
      include: {
        application: {
          select: { id: true, applicationNumber: true, status: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ payments });
  } catch (error) {
    console.error("List payments error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat data pembayaran" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  return withIdempotency(request, `payment:${auth.user.id}`, async () => {
    try {
      const body = await request.json();
      const action = body?.action ?? "create";

      if (action === "verify") {
        // STRICT RBAC: Only CASHIER, ADMIN, SUPER_ADMIN can verify payments!
        if (
          !hasAnyRole(auth.user, [
            UserRole.CASHIER,
            UserRole.ADMIN,
            UserRole.SUPER_ADMIN,
          ])
        ) {
          return NextResponse.json(
            {
              error: "FORBIDDEN",
              message: "Hanya Kasir atau Admin yang dapat memverifikasi pembayaran",
            },
            { status: 403 }
          );
        }

        const parsed = verifyPaymentSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json(
            { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
            { status: 400 }
          );
        }

        const existing = await prisma.payment.findUnique({
          where: { id: parsed.data.paymentId },
          select: { branchId: true },
        });
        if (!existing) {
          return NextResponse.json({ error: "NOT_FOUND", message: "Pembayaran tidak ditemukan" }, { status: 404 });
        }
        const denied = assertBranchAccessOrError(auth.user, existing.branchId);
        if (denied) return denied;

        const result = await PaymentService.verifyPayment({
          paymentId: parsed.data.paymentId,
          verifiedById: auth.user.id,
          status: parsed.data.status,
          rejectionReason: parsed.data.rejectionReason,
        });

        return NextResponse.json(result);
      }

      // Create payment: customer owns the application, or cashier records walk-in payment
      const parsed = createPaymentSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
          { status: 400 }
        );
      }

      const app = await prisma.pawnApplication.findUnique({
        where: { id: parsed.data.applicationId },
        select: { customerId: true, branchId: true },
      });

      if (!app) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Pengajuan tidak ditemukan" }, { status: 404 });
      }

      const isOwner = app.customerId === auth.user.id;
      const isCashier = hasAnyRole(auth.user, [
        UserRole.CASHIER,
        UserRole.ADMIN,
        UserRole.SUPER_ADMIN,
      ]);

      if (!isOwner && !isCashier) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
      }

      if (!isOwner) {
        const denied = assertBranchAccessOrError(auth.user, app.branchId);
        if (denied) return denied;
      }

      const payment = await PaymentService.createPayment({
        applicationId: parsed.data.applicationId,
        customerId: app.customerId,
        type: parsed.data.type,
        amount: parsed.data.amount,
        method: parsed.data.method,
        referenceNumber: parsed.data.referenceNumber,
        proofUrl: parsed.data.proofUrl,
      });

      return NextResponse.json({ payment }, { status: 201 });
    } catch (error) {
      console.error("Payment API error:", error);
      return NextResponse.json(
        {
          error: "PAYMENT_FAILED",
          message: error instanceof Error ? error.message : "Gagal memproses pembayaran",
        },
        { status: 400 }
      );
    }
  });
}

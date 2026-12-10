import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  assertBranchAccessOrError,
  getBranchWhereClause,
} from "@/app/lib/auth/rbac";
import { withIdempotency } from "@/app/lib/idempotency";
import { DisbursementService } from "@/app/lib/services/disbursement.service";
import { DisbursementMethod, UserRole } from "@/generated/prisma/enums";

const disburseSchema = z.object({
  action: z.enum(["create", "execute", "disburse"]).default("disburse"),
  applicationId: z.string().uuid().optional(),
  disbursementId: z.string().uuid().optional(),
  method: z.nativeEnum(DisbursementMethod).default(DisbursementMethod.CASH),
  notes: z.string().max(1000).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [
        UserRole.CASHIER,
        UserRole.ADMIN,
        UserRole.SUPER_ADMIN,
        UserRole.ACCOUNTANT,
      ],
    });
    if (!auth.ok) return auth.response;

    const scope = getBranchWhereClause(auth.user);
    if (scope === null) {
      return NextResponse.json({ disbursements: [] });
    }

    const disbursements = await prisma.disbursement.findMany({
      where: scope,
      include: {
        application: {
          select: {
            id: true,
            applicationNumber: true,
            status: true,
            customer: {
              select: {
                id: true,
                email: true,
                profile: { select: { fullName: true } },
              },
            },
            item: { select: { name: true, itemCode: true } },
          },
        },
        cashTransaction: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ disbursements });
  } catch (error) {
    console.error("List disbursements error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil daftar pencairan" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, {
    roles: [UserRole.CASHIER, UserRole.ADMIN, UserRole.SUPER_ADMIN],
  });
  if (!auth.ok) return auth.response;

  return withIdempotency(request, `disbursement:${auth.user.id}`, async () => {
    try {
      const body = await request.json();
      const parsed = disburseSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
          { status: 400 }
        );
      }

      const { action, applicationId, disbursementId, method, notes } = parsed.data;

      if (action === "execute" && disbursementId) {
        const existing = await prisma.disbursement.findUnique({
          where: { id: disbursementId },
          select: { branchId: true },
        });
        if (!existing) {
          return NextResponse.json({ error: "NOT_FOUND", message: "Pencairan tidak ditemukan" }, { status: 404 });
        }
        const denied = assertBranchAccessOrError(auth.user, existing.branchId);
        if (denied) return denied;

        const result = await DisbursementService.executeDisbursement(
          disbursementId,
          auth.user.id
        );
        return NextResponse.json(result);
      }

      if (!applicationId) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "applicationId wajib diisi" },
          { status: 400 }
        );
      }

      const app = await prisma.pawnApplication.findUnique({
        where: { id: applicationId },
        select: { branchId: true },
      });
      if (!app) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Pengajuan tidak ditemukan" }, { status: 404 });
      }
      const denied = assertBranchAccessOrError(auth.user, app.branchId);
      if (denied) return denied;

      if (action === "create") {
        const disbursement = await DisbursementService.createPendingDisbursement({
          applicationId,
          cashierId: auth.user.id,
          method,
          notes,
        });
        return NextResponse.json({ disbursement }, { status: 201 });
      }

      // Default atomic create & execute disbursement -> DISBURSED -> ACTIVE
      const result = await DisbursementService.createAndExecuteDisbursement({
        applicationId,
        cashierId: auth.user.id,
        method,
        notes,
      });
      return NextResponse.json(result, { status: 201 });
    } catch (error) {
      console.error("Disbursement API error:", error);
      return NextResponse.json(
        {
          error: "DISBURSEMENT_FAILED",
          message: error instanceof Error ? error.message : "Gagal memproses pencairan",
        },
        { status: 400 }
      );
    }
  });
}

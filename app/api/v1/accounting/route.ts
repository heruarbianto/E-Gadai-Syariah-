import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  assertBranchAccessOrError,
  isSuperAdmin,
} from "@/app/lib/auth/rbac";
import { AccountingService } from "@/app/lib/services/accounting.service";
import { UserRole } from "@/generated/prisma/enums";

const ACCOUNTING_ROLES: UserRole[] = [
  UserRole.ACCOUNTANT,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
];

const openPeriodSchema = z.object({
  action: z.literal("open-period"),
  companyId: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
});

const closePeriodSchema = z.object({
  action: z.literal("close-period"),
  periodId: z.string().uuid(),
});

const createAccountSchema = z.object({
  action: z.literal("create-account"),
  companyId: z.string().uuid().optional(),
  code: z.string().trim().min(1).max(30),
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).optional(),
  parentId: z.string().uuid().optional(),
});

async function resolveCompanyId(provided?: string | null): Promise<string | null> {
  if (provided) return provided;
  const company = await prisma.company.findFirst({
    where: { isActive: true },
    select: { id: true },
  });
  return company?.id ?? null;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { roles: ACCOUNTING_ROLES });
    if (!auth.ok) return auth.response;

    const type = request.nextUrl.searchParams.get("type") || "overview";
    const companyId = await resolveCompanyId(request.nextUrl.searchParams.get("companyId"));
    if (!companyId) {
      return NextResponse.json({ error: "NOT_FOUND", message: "Perusahaan tidak ditemukan" }, { status: 404 });
    }

    const requestedBranchId = request.nextUrl.searchParams.get("branchId") || undefined;
    const branchId = isSuperAdmin(auth.user)
      ? requestedBranchId
      : requestedBranchId ?? auth.user.primaryBranchId ?? undefined;

    if (branchId) {
      const denied = assertBranchAccessOrError(auth.user, branchId);
      if (denied) return denied;
    }

    if (type === "overview") {
      const [periods, accounts, reconciliation] = await Promise.all([
        prisma.accountingPeriod.findMany({
          where: { companyId },
          orderBy: { startDate: "desc" },
        }),
        prisma.chartOfAccount.findMany({
          where: { companyId, isActive: true },
          orderBy: { code: "asc" },
        }),
        AccountingService.runReconciliation(branchId),
      ]);

      const activePeriod = periods.find((p) => p.status === "OPEN") ?? periods[0] ?? null;
      const trialBalance = activePeriod
        ? await AccountingService.getTrialBalance({
            companyId,
            periodId: activePeriod.id,
            branchId,
          })
        : null;

      return NextResponse.json({
        companyId,
        periods,
        accounts,
        trialBalance,
        reconciliation,
      });
    }

    if (type === "trial-balance") {
      let periodId = request.nextUrl.searchParams.get("periodId");
      if (!periodId) {
        const openPeriod = await prisma.accountingPeriod.findFirst({
          where: { companyId, status: "OPEN" },
          orderBy: { startDate: "desc" },
        });
        periodId = openPeriod?.id ?? null;
      }
      if (!periodId) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Periode akuntansi tidak ditemukan" }, { status: 404 });
      }
      const trialBalance = await AccountingService.getTrialBalance({
        companyId,
        periodId,
        branchId,
      });
      return NextResponse.json({ trialBalance });
    }

    if (type === "general-ledger") {
      const accountId = request.nextUrl.searchParams.get("accountId");
      if (!accountId) {
        return NextResponse.json({ error: "VALIDATION_ERROR", message: "accountId wajib diisi" }, { status: 400 });
      }
      const startDate = request.nextUrl.searchParams.get("startDate");
      const endDate = request.nextUrl.searchParams.get("endDate");
      const ledger = await AccountingService.getGeneralLedger({
        accountId,
        companyId,
        branchId,
        startDate: startDate ? new Date(startDate) : undefined,
        endDate: endDate ? new Date(endDate) : undefined,
      });
      return NextResponse.json({ ledger });
    }

    if (type === "reconciliation") {
      const reconciliation = await AccountingService.runReconciliation(branchId);
      return NextResponse.json({ reconciliation });
    }

    return NextResponse.json({ error: "INVALID_TYPE", message: "Tipe query tidak dikenali" }, { status: 400 });
  } catch (error) {
    console.error("Accounting GET error:", error);
    return NextResponse.json(
      {
        error: "ACCOUNTING_ERROR",
        message: error instanceof Error ? error.message : "Gagal memuat laporan akuntansi",
      },
      { status: 400 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { roles: ACCOUNTING_ROLES });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const action = body?.action;

    if (action === "open-period") {
      const parsed = openPeriodSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const companyId = await resolveCompanyId(parsed.data.companyId);
      if (!companyId) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Perusahaan tidak ditemukan" }, { status: 404 });
      }
      const period = await AccountingService.openAccountingPeriod({
        companyId,
        name: parsed.data.name,
        startDate: new Date(parsed.data.startDate),
        endDate: new Date(parsed.data.endDate),
        actorId: auth.user.id,
      });
      return NextResponse.json({ period }, { status: 201 });
    }

    if (action === "close-period") {
      const parsed = closePeriodSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const period = await AccountingService.closeAccountingPeriod(
        parsed.data.periodId,
        auth.user.id
      );
      return NextResponse.json({ period });
    }

    if (action === "create-account") {
      const parsed = createAccountSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const companyId = await resolveCompanyId(parsed.data.companyId);
      if (!companyId) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Perusahaan tidak ditemukan" }, { status: 404 });
      }
      const account = await AccountingService.createChartOfAccount({
        companyId,
        code: parsed.data.code,
        name: parsed.data.name,
        description: parsed.data.description,
        parentId: parsed.data.parentId,
        actorId: auth.user.id,
      });
      return NextResponse.json({ account }, { status: 201 });
    }

    return NextResponse.json({ error: "INVALID_ACTION", message: "Action tidak dikenali" }, { status: 400 });
  } catch (error) {
    console.error("Accounting POST error:", error);
    return NextResponse.json(
      {
        error: "ACCOUNTING_FAILED",
        message: error instanceof Error ? error.message : "Gagal memproses operasi akuntansi",
      },
      { status: 400 }
    );
  }
}

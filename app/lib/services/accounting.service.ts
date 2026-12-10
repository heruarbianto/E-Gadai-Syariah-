import { prisma } from "@/app/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  AccountingEntryType,
  AccountingPeriodStatus,
  AuditAction,
  CashTransactionStatus,
  DisbursementStatus,
  PaymentStatus,
} from "@/generated/prisma/enums";
import { add, dec, eq, sub, toMoneyString, ZERO } from "@/app/lib/money";

export class AccountingService {
  /**
   * Trial Balance with exact Decimal arithmetic and company-scoped period check
   */
  static async getTrialBalance(data: {
    companyId: string;
    periodId: string;
    branchId?: string;
  }) {
    const period = await prisma.accountingPeriod.findFirst({
      where: { id: data.periodId, companyId: data.companyId },
    });

    if (!period) {
      throw new Error("Periode akuntansi tidak ditemukan untuk perusahaan ini");
    }

    const [accounts, entries] = await Promise.all([
      prisma.chartOfAccount.findMany({
        where: { companyId: data.companyId, isActive: true },
        orderBy: { code: "asc" },
      }),
      prisma.accountingEntry.findMany({
        where: {
          periodId: data.periodId,
          ...(data.branchId ? { branchId: data.branchId } : {}),
        },
      }),
    ]);

    const balances = new Map<
      string,
      {
        accountId: string;
        code: string;
        name: string;
        debit: Prisma.Decimal;
        credit: Prisma.Decimal;
      }
    >();

    for (const acc of accounts) {
      balances.set(acc.id, {
        accountId: acc.id,
        code: acc.code,
        name: acc.name,
        debit: ZERO,
        credit: ZERO,
      });
    }

    let totalDebit = ZERO;
    let totalCredit = ZERO;

    for (const entry of entries) {
      const row = balances.get(entry.accountId);
      if (!row) continue;
      if (entry.entryType === AccountingEntryType.DEBIT) {
        row.debit = add(row.debit, entry.amount);
        totalDebit = add(totalDebit, entry.amount);
      } else {
        row.credit = add(row.credit, entry.amount);
        totalCredit = add(totalCredit, entry.amount);
      }
    }

    const rows = Array.from(balances.values()).map((r) => ({
      accountId: r.accountId,
      code: r.code,
      name: r.name,
      debit: toMoneyString(r.debit),
      credit: toMoneyString(r.credit),
      netBalance: toMoneyString(sub(r.debit, r.credit)),
    }));

    return {
      period,
      accounts: rows,
      totalDebit: toMoneyString(totalDebit),
      totalCredit: toMoneyString(totalCredit),
      isBalanced: eq(totalDebit, totalCredit),
    };
  }

  static async getGeneralLedger(data: {
    accountId: string;
    companyId?: string;
    branchId?: string;
    startDate?: Date;
    endDate?: Date;
  }) {
    const account = await prisma.chartOfAccount.findUnique({
      where: { id: data.accountId },
    });

    if (!account || (data.companyId && account.companyId !== data.companyId)) {
      throw new Error("Akun COA tidak ditemukan");
    }

    const entries = await prisma.accountingEntry.findMany({
      where: {
        accountId: data.accountId,
        ...(data.branchId ? { branchId: data.branchId } : {}),
        ...(data.startDate || data.endDate
          ? {
              createdAt: {
                ...(data.startDate ? { gte: data.startDate } : {}),
                ...(data.endDate ? { lte: data.endDate } : {}),
              },
            }
          : {}),
      },
      include: {
        branch: { select: { id: true, name: true, code: true } },
        period: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    let runningBalance = ZERO;
    const ledger = entries.map((entry) => {
      runningBalance =
        entry.entryType === AccountingEntryType.DEBIT
          ? add(runningBalance, entry.amount)
          : sub(runningBalance, entry.amount);

      return {
        id: entry.id,
        createdAt: entry.createdAt,
        entryType: entry.entryType,
        amount: toMoneyString(entry.amount),
        description: entry.description,
        referenceType: entry.referenceType,
        referenceId: entry.referenceId,
        branch: entry.branch,
        period: entry.period,
        runningBalance: toMoneyString(runningBalance),
      };
    });

    return {
      account,
      ledger,
      endingBalance: toMoneyString(runningBalance),
    };
  }

  static async openAccountingPeriod(data: {
    companyId: string;
    name: string;
    startDate: Date;
    endDate: Date;
    actorId: string;
  }) {
    if (data.endDate <= data.startDate) {
      throw new Error("Tanggal akhir periode harus setelah tanggal mulai");
    }

    return prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.accountingPeriod.updateMany({
        where: {
          companyId: data.companyId,
          status: AccountingPeriodStatus.OPEN,
        },
        data: {
          status: AccountingPeriodStatus.CLOSED,
          closedAt: now,
        },
      });

      const period = await tx.accountingPeriod.create({
        data: {
          companyId: data.companyId,
          name: data.name,
          startDate: data.startDate,
          endDate: data.endDate,
          status: AccountingPeriodStatus.OPEN,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          action: AuditAction.CREATE,
          entityType: "AccountingPeriod",
          entityId: period.id,
          afterData: {
            name: period.name,
            startDate: period.startDate.toISOString(),
            endDate: period.endDate.toISOString(),
          },
        },
      });

      return period;
    });
  }

  static async closeAccountingPeriod(periodId: string, actorId: string) {
    return prisma.$transaction(async (tx) => {
      const period = await tx.accountingPeriod.findUnique({
        where: { id: periodId },
      });

      if (!period) throw new Error("Periode akuntansi tidak ditemukan");
      if (period.status === AccountingPeriodStatus.CLOSED) {
        throw new Error("Periode akuntansi sudah ditutup");
      }

      const updated = await tx.accountingPeriod.update({
        where: { id: periodId },
        data: {
          status: AccountingPeriodStatus.CLOSED,
          closedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: AuditAction.UPDATE,
          entityType: "AccountingPeriod",
          entityId: periodId,
          beforeData: { status: AccountingPeriodStatus.OPEN },
          afterData: { status: AccountingPeriodStatus.CLOSED },
        },
      });

      return updated;
    });
  }

  static async createChartOfAccount(data: {
    companyId: string;
    code: string;
    name: string;
    description?: string;
    parentId?: string;
    actorId: string;
  }) {
    return prisma.$transaction(async (tx) => {
      if (data.parentId) {
        const parent = await tx.chartOfAccount.findFirst({
          where: { id: data.parentId, companyId: data.companyId },
        });
        if (!parent) {
          throw new Error("Akun induk (parent) tidak ditemukan pada perusahaan ini");
        }
      }

      const account = await tx.chartOfAccount.create({
        data: {
          companyId: data.companyId,
          code: data.code.trim(),
          name: data.name.trim(),
          description: data.description ?? null,
          parentId: data.parentId ?? null,
          isActive: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          action: AuditAction.CREATE,
          entityType: "ChartOfAccount",
          entityId: account.id,
          afterData: { code: account.code, name: account.name },
        },
      });

      return account;
    });
  }

  /**
   * Point 69 & Sec 7: Reconciliation across Disbursement, Payment, CashTransaction, and AccountingEntry
   */
  static async runReconciliation(branchId?: string) {
    const branchWhere = branchId ? { branchId } : {};

    const [paidDisbursements, verifiedPayments, cashTransactions, accountingEntries] =
      await Promise.all([
        prisma.disbursement.findMany({
          where: { ...branchWhere, status: DisbursementStatus.PAID },
          include: { cashTransaction: true },
        }),
        prisma.payment.findMany({
          where: { ...branchWhere, status: PaymentStatus.VERIFIED },
          include: { cashTransaction: true },
        }),
        prisma.cashTransaction.findMany({
          where: { ...branchWhere, status: CashTransactionStatus.COMPLETED },
        }),
        prisma.accountingEntry.findMany({
          where: branchWhere,
        }),
      ]);

    const discrepancies: Array<{
      type: string;
      entityId: string;
      detail: string;
    }> = [];

    let totalDisbursed = ZERO;
    for (const d of paidDisbursements) {
      totalDisbursed = add(totalDisbursed, d.amount);
      if (!d.cashTransaction) {
        discrepancies.push({
          type: "MISSING_CASH_TRANSACTION",
          entityId: d.id,
          detail: `Disbursement ${d.disbursementNumber} tidak memiliki CashTransaction`,
        });
      } else if (!eq(d.amount, d.cashTransaction.amount)) {
        discrepancies.push({
          type: "AMOUNT_MISMATCH",
          entityId: d.id,
          detail: `Disbursement ${d.disbursementNumber} (${toMoneyString(d.amount)}) != CashTransaction (${toMoneyString(d.cashTransaction.amount)})`,
        });
      }
    }

    let totalPayments = ZERO;
    for (const p of verifiedPayments) {
      totalPayments = add(totalPayments, p.amount);
      if (!p.cashTransaction) {
        discrepancies.push({
          type: "MISSING_CASH_TRANSACTION",
          entityId: p.id,
          detail: `Payment ${p.paymentNumber} tidak memiliki CashTransaction`,
        });
      } else if (!eq(p.amount, p.cashTransaction.amount)) {
        discrepancies.push({
          type: "AMOUNT_MISMATCH",
          entityId: p.id,
          detail: `Payment ${p.paymentNumber} (${toMoneyString(p.amount)}) != CashTransaction (${toMoneyString(p.cashTransaction.amount)})`,
        });
      }
    }

    let totalDebit = ZERO;
    let totalCredit = ZERO;
    for (const e of accountingEntries) {
      if (e.entryType === AccountingEntryType.DEBIT) {
        totalDebit = add(totalDebit, e.amount);
      } else {
        totalCredit = add(totalCredit, e.amount);
      }
    }

    if (!eq(totalDebit, totalCredit)) {
      discrepancies.push({
        type: "UNBALANCED_LEDGER",
        entityId: branchId ?? "ALL",
        detail: `Total Debit (${toMoneyString(totalDebit)}) != Total Credit (${toMoneyString(totalCredit)})`,
      });
    }

    let totalCashIn = ZERO;
    let totalCashOut = ZERO;
    for (const ct of cashTransactions) {
      if (ct.type === "DISBURSEMENT" || ct.type === "REFUND" || ct.type === "EXPENSE") {
        totalCashOut = add(totalCashOut, ct.amount);
      } else {
        totalCashIn = add(totalCashIn, ct.amount);
      }
    }

    return {
      reconciledAt: new Date().toISOString(),
      branchId: branchId ?? "ALL",
      summary: {
        disbursementCount: paidDisbursements.length,
        totalDisbursed: toMoneyString(totalDisbursed),
        paymentCount: verifiedPayments.length,
        totalPayments: toMoneyString(totalPayments),
        cashTransactionCount: cashTransactions.length,
        totalCashIn: toMoneyString(totalCashIn),
        totalCashOut: toMoneyString(totalCashOut),
        netCashFlow: toMoneyString(sub(totalCashIn, totalCashOut)),
        accountingEntryCount: accountingEntries.length,
        totalDebit: toMoneyString(totalDebit),
        totalCredit: toMoneyString(totalCredit),
        journalBalanced: eq(totalDebit, totalCredit),
        discrepancyCount: discrepancies.length,
        differenceDebitCredit: toMoneyString(dec(sub(totalDebit, totalCredit))),
      },
      discrepancies,
    };
  }
}

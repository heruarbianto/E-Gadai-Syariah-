import { prisma } from "@/app/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  ApplicationStatus,
  AgreementStatus,
  DisbursementStatus,
  DisbursementMethod,
  CashTransactionType,
  CashTransactionStatus,
  AccountingEntryType,
  AccountingReferenceType,
  AccountingPeriodStatus,
  DeadlineType,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { dec, eq } from "@/app/lib/money";
import { generateDocNumber } from "@/app/lib/sequence";
import { transitionApplicationStatus } from "@/app/lib/state-machine";
import { withConcurrencyLock } from "@/app/lib/idempotency";

export class DisbursementService {
  /**
   * Points 22, 23, 24, 25, 53, 54, 55, 59 & Sec 6 Transaction Boundary (Disbursement):
   * Executes disbursement atomically:
   * - Validates AGREEMENT_SIGNED & Agreement.status === SIGNED & verified BankAccount (if transfer)
   * - Uses exact server-side agreement.qardhAmount (NEVER trusts arbitrary frontend amount)
   * - Creates/updates Disbursement (PAID)
   * - Creates CashTransaction (DISBURSEMENT, COMPLETED)
   * - Creates balanced Double-Entry AccountingEntry:
   *     Dr 121 (Piutang Qardh) / Cr 111 (Kas) or 112 (Bank)
   * - Creates PawnSettlement (initial balances from Agreement snapshot)
   * - Creates MATURITY Deadline (dueAt = agreement.maturityDate)
   * - Transitions PawnApplication: AGREEMENT_SIGNED -> DISBURSED -> ACTIVE
   * - Writes AuditLog & Notification
   */
  static async createAndExecuteDisbursement(data: {
    applicationId: string;
    cashierId: string;
    method: DisbursementMethod;
    notes?: string;
  }) {
    return withConcurrencyLock(`disbursement:${data.applicationId}`, async () => {
      return prisma.$transaction(async (tx) => {
        const application = await tx.pawnApplication.findUnique({
          where: { id: data.applicationId },
          include: {
            branch: true,
            agreement: true,
            disbursement: true,
            settlement: true,
            customer: {
              include: {
                bankAccounts: { where: { isVerified: true } },
              },
            },
          },
        });

        if (!application) {
          throw new Error("Pengajuan gadai tidak ditemukan");
        }

        if (application.status !== ApplicationStatus.AGREEMENT_SIGNED) {
          throw new Error(
            `Pencairan hanya dapat dilakukan pada status AGREEMENT_SIGNED (status saat ini: ${application.status})`
          );
        }

        if (
          !application.agreement ||
          application.agreement.status !== AgreementStatus.SIGNED
        ) {
          throw new Error("Akad harus sudah ditandatangani lengkap sebelum pencairan");
        }

        if (application.disbursement?.status === DisbursementStatus.PAID) {
          throw new Error("Dana untuk pengajuan ini sudah dicairkan");
        }

        if (
          data.method === DisbursementMethod.BANK_TRANSFER &&
          application.customer.bankAccounts.length === 0
        ) {
          throw new Error(
            "Nasabah belum memiliki rekening bank terverifikasi untuk pencairan transfer bank"
          );
        }

        const agreement = application.agreement;
        const qardhAmount = dec(agreement.qardhAmount);
        const now = new Date();

        // 1. Create or finalize Disbursement
        const disbursement = application.disbursement
          ? await tx.disbursement.update({
              where: { id: application.disbursement.id },
              data: {
                cashierId: data.cashierId,
                method: data.method,
                amount: qardhAmount,
                status: DisbursementStatus.PAID,
                paidAt: now,
                notes: data.notes ?? application.disbursement.notes,
              },
            })
          : await tx.disbursement.create({
              data: {
                disbursementNumber: generateDocNumber("DSB", now),
                applicationId: application.id,
                branchId: application.branchId,
                cashierId: data.cashierId,
                amount: qardhAmount,
                method: data.method,
                status: DisbursementStatus.PAID,
                paidAt: now,
                notes: data.notes ?? null,
              },
            });

        // 2. CashTransaction (DISBURSEMENT)
        const cashTransaction = await tx.cashTransaction.create({
          data: {
            transactionNumber: generateDocNumber("CSH", now),
            branchId: application.branchId,
            type: CashTransactionType.DISBURSEMENT,
            amount: qardhAmount,
            status: CashTransactionStatus.COMPLETED,
            disbursementId: disbursement.id,
            cashierId: data.cashierId,
            description: `Pencairan Qardh ${disbursement.disbursementNumber} (${data.method})`,
            completedAt: now,
          },
        });

        // 3. Double-Entry Accounting (MANDATORY - fail transaction if COA/Period missing!)
        await this.postDisbursementJournal(tx, {
          companyId: application.branch.companyId,
          branchId: application.branchId,
          disbursementId: disbursement.id,
          disbursementNumber: disbursement.disbursementNumber,
          cashTransactionId: cashTransaction.id,
          amount: qardhAmount,
          method: data.method,
        });

        // 4. Initialize PawnSettlement from Agreement snapshot
        const settlement = application.settlement
          ? application.settlement
          : await tx.pawnSettlement.create({
              data: {
                applicationId: application.id,
                principalDue: agreement.qardhAmount,
                ujrahDue: agreement.ujrahAmount,
                administrativeDue: agreement.administrativeFee,
                totalDue: agreement.totalRepaymentAmount,
                principalPaid: new Prisma.Decimal(0),
                ujrahPaid: new Prisma.Decimal(0),
                administrativePaid: new Prisma.Decimal(0),
                totalPaid: new Prisma.Decimal(0),
                remainingAmount: agreement.totalRepaymentAmount,
              },
            });

        // 5. Create MATURITY Deadline
        const maturityDeadline = await tx.deadline.create({
          data: {
            applicationId: application.id,
            type: DeadlineType.MATURITY,
            dueAt: agreement.maturityDate,
          },
        });

        // 6. State Machine: AGREEMENT_SIGNED -> DISBURSED -> ACTIVE (Points 22 & 25)
        await transitionApplicationStatus(tx, {
          applicationId: application.id,
          fromStatus: ApplicationStatus.AGREEMENT_SIGNED,
          toStatus: ApplicationStatus.DISBURSED,
          changedById: data.cashierId,
          notes: `Dana Qardh Rp ${qardhAmount.toFixed(0)} dicairkan via ${data.method}`,
        });

        const activeApp = await transitionApplicationStatus(tx, {
          applicationId: application.id,
          fromStatus: ApplicationStatus.DISBURSED,
          toStatus: ApplicationStatus.ACTIVE,
          changedById: data.cashierId,
          notes: `Pinjaman aktif hingga jatuh tempo ${agreement.maturityDate.toLocaleDateString("id-ID")}`,
        });

        // 7. AuditLog
        await tx.auditLog.create({
          data: {
            actorId: data.cashierId,
            action: AuditAction.DISBURSE,
            entityType: "Disbursement",
            entityId: disbursement.id,
            afterData: {
              applicationId: application.id,
              disbursementNumber: disbursement.disbursementNumber,
              amount: qardhAmount.toFixed(2),
              method: data.method,
              cashTransactionId: cashTransaction.id,
              applicationStatus: ApplicationStatus.ACTIVE,
            },
          },
        });

        // 8. Notification
        await tx.notification.create({
          data: {
            userId: application.customerId,
            type: NotificationType.DISBURSEMENT,
            channel: NotificationChannel.IN_APP,
            title: "Dana Gadai Telah Dicairkan",
            message: `Dana Qardh sebesar Rp ${Number(qardhAmount.toFixed(0)).toLocaleString("id-ID")} untuk pengajuan ${application.applicationNumber} telah dicairkan (${data.method}). Pinjaman Anda sekarang AKTIF dengan jatuh tempo ${agreement.maturityDate.toLocaleDateString("id-ID")}.`,
            relatedEntityType: "Disbursement",
            relatedEntityId: disbursement.id,
          },
        });

        return {
          application: activeApp,
          disbursement,
          cashTransaction,
          settlement,
          maturityDeadline,
        };
      });
    });
  }

  /**
   * Optional 2-step flow: prepare PENDING disbursement before cashier pays out
   */
  static async createPendingDisbursement(data: {
    applicationId: string;
    cashierId: string;
    method: DisbursementMethod;
    notes?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: { agreement: true, disbursement: true },
      });

      if (!application) throw new Error("Pengajuan gadai tidak ditemukan");
      if (application.status !== ApplicationStatus.AGREEMENT_SIGNED) {
        throw new Error("Pengajuan harus berstatus AGREEMENT_SIGNED");
      }
      if (!application.agreement || application.agreement.status !== AgreementStatus.SIGNED) {
        throw new Error("Akad belum ditandatangani lengkap");
      }
      if (application.disbursement) {
        throw new Error("Pencairan untuk pengajuan ini sudah dibuat");
      }

      const amount = dec(application.agreement.qardhAmount);
      if (!eq(amount, application.agreement.qardhAmount)) {
        throw new Error("Nominal pencairan tidak sesuai dengan akad");
      }

      const disbursement = await tx.disbursement.create({
        data: {
          disbursementNumber: generateDocNumber("DSB"),
          applicationId: application.id,
          branchId: application.branchId,
          cashierId: data.cashierId,
          amount,
          method: data.method,
          status: DisbursementStatus.PENDING,
          notes: data.notes ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.cashierId,
          action: AuditAction.CREATE,
          entityType: "Disbursement",
          entityId: disbursement.id,
          afterData: {
            disbursementNumber: disbursement.disbursementNumber,
            amount: amount.toFixed(2),
            method: data.method,
            status: DisbursementStatus.PENDING,
          },
        },
      });

      return disbursement;
    });
  }

  /**
   * Execute an existing PENDING disbursement by disbursementId
   */
  static async executeDisbursement(disbursementId: string, cashierId: string) {
    const existing = await prisma.disbursement.findUnique({
      where: { id: disbursementId },
      select: { id: true, applicationId: true, method: true, notes: true, status: true },
    });

    if (!existing) {
      throw new Error("Data pencairan tidak ditemukan");
    }
    if (existing.status === DisbursementStatus.PAID) {
      throw new Error("Pencairan ini sudah diselesaikan");
    }

    return this.createAndExecuteDisbursement({
      applicationId: existing.applicationId,
      cashierId,
      method: existing.method,
      notes: existing.notes ?? undefined,
    });
  }

  private static async postDisbursementJournal(
    tx: Prisma.TransactionClient,
    params: {
      companyId: string;
      branchId: string;
      disbursementId: string;
      disbursementNumber: string;
      cashTransactionId: string;
      amount: Prisma.Decimal;
      method: DisbursementMethod;
    }
  ) {
    const period = await tx.accountingPeriod.findFirst({
      where: {
        companyId: params.companyId,
        status: AccountingPeriodStatus.OPEN,
      },
      orderBy: { startDate: "desc" },
    });

    if (!period) {
      throw new Error(
        "Tidak ada periode akuntansi (AccountingPeriod) berstatus OPEN. Hubungi akuntan."
      );
    }

    const sourceAccountCode =
      params.method === DisbursementMethod.BANK_TRANSFER ? "112" : "111";

    const [sourceAccount, qardhAccount] = await Promise.all([
      tx.chartOfAccount.findUnique({
        where: {
          companyId_code: { companyId: params.companyId, code: sourceAccountCode },
        },
      }),
      tx.chartOfAccount.findUnique({
        where: {
          companyId_code: { companyId: params.companyId, code: "121" },
        },
      }),
    ]);

    if (!sourceAccount || !qardhAccount) {
      throw new Error(
        `Akun COA wajib (${sourceAccountCode} / 121) belum tersedia. Jalankan seed COA.`
      );
    }

    // Balanced Double-Entry:
    // Dr 121 Piutang Qardh
    // Cr 111 Kas Cabang / 112 Bank Operasional
    await tx.accountingEntry.createMany({
      data: [
        {
          periodId: period.id,
          accountId: qardhAccount.id,
          branchId: params.branchId,
          entryType: AccountingEntryType.DEBIT,
          amount: params.amount,
          referenceType: AccountingReferenceType.DISBURSEMENT,
          referenceId: params.disbursementId,
          cashTransactionId: params.cashTransactionId,
          description: `Piutang Qardh pencairan ${params.disbursementNumber}`,
        },
        {
          periodId: period.id,
          accountId: sourceAccount.id,
          branchId: params.branchId,
          entryType: AccountingEntryType.CREDIT,
          amount: params.amount,
          referenceType: AccountingReferenceType.DISBURSEMENT,
          referenceId: params.disbursementId,
          cashTransactionId: params.cashTransactionId,
          description: `Pengeluaran kas/bank pencairan ${params.disbursementNumber}`,
        },
      ],
    });
  }
}

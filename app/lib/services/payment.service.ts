import { prisma } from "@/app/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  ApplicationStatus,
  AgreementStatus,
  DeadlineType,
  PaymentType,
  PaymentMethod,
  PaymentStatus,
  CashTransactionType,
  CashTransactionStatus,
  AccountingEntryType,
  AccountingReferenceType,
  AccountingPeriodStatus,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { add, dec, gt, gte, lte, maxZero, moneyRound, sub, ZERO } from "@/app/lib/money";
import { generateDocNumber } from "@/app/lib/sequence";
import { transitionApplicationStatus } from "@/app/lib/state-machine";
import { withConcurrencyLock } from "@/app/lib/idempotency";

const PAYABLE_STATUSES: ApplicationStatus[] = [
  ApplicationStatus.ACTIVE,
  ApplicationStatus.PARTIALLY_PAID,
  ApplicationStatus.DEFAULTED,
  ApplicationStatus.SETTLEMENT,
];

export class PaymentService {
  /**
   * Point 27: Create Payment (status PENDING)
   * Validates payable application status, positive amount, and does not exceed remaining component/total balance.
   */
  static async createPayment(data: {
    applicationId: string;
    customerId: string;
    type: PaymentType;
    amount: number | string;
    method: PaymentMethod;
    referenceNumber?: string;
    proofUrl?: string;
  }) {
    const amount = moneyRound(dec(data.amount));
    if (!gt(amount, ZERO)) {
      throw new Error("Nominal pembayaran harus lebih dari 0");
    }

    if (
      data.type !== PaymentType.PRINCIPAL &&
      data.type !== PaymentType.UJRAH &&
      data.type !== PaymentType.ADMINISTRATIVE_FEE &&
      data.type !== PaymentType.OTHER
    ) {
      throw new Error(`Tipe pembayaran ${data.type} tidak valid untuk pelunasan gadai`);
    }

    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: { settlement: true },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.customerId !== data.customerId) {
        throw new Error("Anda tidak berhak membuat pembayaran untuk pengajuan ini");
      }

      if (!PAYABLE_STATUSES.includes(application.status)) {
        throw new Error(
          `Pembayaran tidak dapat dibuat pada status ${application.status}`
        );
      }

      if (!application.settlement) {
        throw new Error("Data tagihan (PawnSettlement) belum tersedia");
      }

      if (lte(application.settlement.remainingAmount, ZERO)) {
        throw new Error("Kewajiban gadai sudah lunas sepenuhnya");
      }

      if (gt(amount, application.settlement.remainingAmount)) {
        throw new Error(
          `Nominal pembayaran (Rp ${amount.toFixed(2)}) melebihi sisa kewajiban (Rp ${application.settlement.remainingAmount.toFixed(2)})`
        );
      }

      const payment = await tx.payment.create({
        data: {
          paymentNumber: generateDocNumber("PAY"),
          applicationId: application.id,
          customerId: data.customerId,
          branchId: application.branchId,
          type: data.type,
          amount,
          method: data.method,
          referenceNumber: data.referenceNumber?.trim() || null,
          proofUrl: data.proofUrl ?? null,
          status: PaymentStatus.PENDING,
          paidAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.customerId,
          action: AuditAction.PAYMENT,
          entityType: "Payment",
          entityId: payment.id,
          afterData: {
            paymentNumber: payment.paymentNumber,
            type: payment.type,
            amount: amount.toFixed(2),
            method: payment.method,
            status: PaymentStatus.PENDING,
          },
        },
      });

      return payment;
    });
  }

  /**
   * Points 28, 29, 30, 53, 54, 56, 63, 64 & Sec 6 Transaction Boundary (Payment Verification):
   * - Protected by concurrency lock on applicationId
   * - Uses exact Prisma.Decimal comparison & waterfall allocation
   * - Records CashTransaction (REPAYMENT) + balanced Double-Entry AccountingEntry (with paymentId!)
   * - Updates PawnSettlement (principalPaid, ujrahPaid, administrativePaid, totalPaid, remainingAmount, settledAt)
   * - Transitions application to PARTIALLY_PAID or PAID_OFF (and completes MATURITY deadline + Agreement)
   */
  static async verifyPayment(data: {
    paymentId: string;
    verifiedById: string;
    status: "VERIFIED" | "REJECTED";
    rejectionReason?: string;
  }) {
    if (data.status === "REJECTED" && !data.rejectionReason?.trim()) {
      throw new Error("Alasan penolakan pembayaran wajib diisi");
    }

    const paymentLookup = await prisma.payment.findUnique({
      where: { id: data.paymentId },
      select: { id: true, applicationId: true },
    });

    if (!paymentLookup) {
      throw new Error("Data pembayaran tidak ditemukan");
    }

    return withConcurrencyLock(`payment:${paymentLookup.applicationId}`, async () => {
      return prisma.$transaction(async (tx) => {
        const payment = await tx.payment.findUnique({
          where: { id: data.paymentId },
          include: {
            application: {
              include: {
                branch: true,
                agreement: true,
                settlement: true,
              },
            },
          },
        });

        if (!payment) {
          throw new Error("Data pembayaran tidak ditemukan");
        }

        if (payment.status !== PaymentStatus.PENDING) {
          throw new Error(
            `Pembayaran sudah diproses dengan status ${payment.status}`
          );
        }

        const now = new Date();

        if (data.status === "REJECTED") {
          const rejectedPayment = await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: PaymentStatus.REJECTED,
              verifiedById: data.verifiedById,
              verifiedAt: now,
              rejectionReason: data.rejectionReason!.trim(),
            },
          });

          await tx.auditLog.create({
            data: {
              actorId: data.verifiedById,
              action: AuditAction.REJECT,
              entityType: "Payment",
              entityId: payment.id,
              beforeData: { status: PaymentStatus.PENDING },
              afterData: {
                status: PaymentStatus.REJECTED,
                rejectionReason: data.rejectionReason!.trim(),
              },
            },
          });

          await tx.notification.create({
            data: {
              userId: payment.customerId,
              type: NotificationType.PAYMENT,
              channel: NotificationChannel.IN_APP,
              title: "Pembayaran Ditolak",
              message: `Pembayaran ${payment.paymentNumber} sebesar Rp ${Number(payment.amount.toFixed(0)).toLocaleString("id-ID")} ditolak: ${data.rejectionReason!.trim()}.`,
              relatedEntityType: "Payment",
              relatedEntityId: payment.id,
            },
          });

          return { payment: rejectedPayment, settlement: payment.application.settlement };
        }

        // VERIFIED path
        const settlement = payment.application.settlement;
        if (!settlement) {
          throw new Error("Data PawnSettlement tidak ditemukan");
        }

        const payAmount = dec(payment.amount);
        const remainingBefore = dec(settlement.remainingAmount);

        if (gt(payAmount, remainingBefore)) {
          throw new Error(
            `Nominal pembayaran (Rp ${payAmount.toFixed(2)}) melebihi sisa kewajiban saat ini (Rp ${remainingBefore.toFixed(2)})`
          );
        }

        // Point 63: Allocate payment across principal / ujrah / admin cleanly
        // First apply to requested component up to its remaining due, then overflow to remaining components
        const principalRem = maxZero(sub(settlement.principalDue, settlement.principalPaid));
        const ujrahRem = maxZero(sub(settlement.ujrahDue, settlement.ujrahPaid));
        const adminRem = maxZero(sub(settlement.administrativeDue, settlement.administrativePaid));

        let allocPrincipal = ZERO;
        let allocUjrah = ZERO;
        let allocAdmin = ZERO;
        let unallocated = payAmount;

        const allocateTo = (
          bucket: "PRINCIPAL" | "UJRAH" | "ADMIN",
          avail: Prisma.Decimal
        ) => {
          if (!gt(unallocated, ZERO) || !gt(avail, ZERO)) return;
          const portion = lte(unallocated, avail) ? unallocated : avail;
          if (bucket === "PRINCIPAL") allocPrincipal = add(allocPrincipal, portion);
          if (bucket === "UJRAH") allocUjrah = add(allocUjrah, portion);
          if (bucket === "ADMIN") allocAdmin = add(allocAdmin, portion);
          unallocated = sub(unallocated, portion);
        };

        if (payment.type === PaymentType.PRINCIPAL) {
          allocateTo("PRINCIPAL", principalRem);
          allocateTo("UJRAH", ujrahRem);
          allocateTo("ADMIN", adminRem);
        } else if (payment.type === PaymentType.UJRAH) {
          allocateTo("UJRAH", ujrahRem);
          allocateTo("ADMIN", adminRem);
          allocateTo("PRINCIPAL", principalRem);
        } else if (payment.type === PaymentType.ADMINISTRATIVE_FEE) {
          allocateTo("ADMIN", adminRem);
          allocateTo("UJRAH", ujrahRem);
          allocateTo("PRINCIPAL", principalRem);
        } else {
          // Combined payment waterfall: Admin -> Ujrah -> Principal
          allocateTo("ADMIN", adminRem);
          allocateTo("UJRAH", ujrahRem);
          allocateTo("PRINCIPAL", principalRem);
        }

        const newPrincipalPaid = add(settlement.principalPaid, allocPrincipal);
        const newUjrahPaid = add(settlement.ujrahPaid, allocUjrah);
        const newAdminPaid = add(settlement.administrativePaid, allocAdmin);
        const newTotalPaid = add(settlement.totalPaid, payAmount);
        const newRemaining = maxZero(sub(settlement.totalDue, newTotalPaid));
        const isPaidOff = lte(newRemaining, ZERO);

        // 1. Update Payment -> VERIFIED
        const verifiedPayment = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.VERIFIED,
            verifiedById: data.verifiedById,
            verifiedAt: now,
          },
        });

        // 2. CashTransaction (REPAYMENT)
        const cashTransaction = await tx.cashTransaction.create({
          data: {
            transactionNumber: generateDocNumber("CSH", now),
            branchId: payment.branchId,
            type: CashTransactionType.REPAYMENT,
            amount: payAmount,
            status: CashTransactionStatus.COMPLETED,
            paymentId: payment.id,
            cashierId: data.verifiedById,
            description: `Penerimaan pembayaran ${payment.paymentNumber} (${payment.method})`,
            completedAt: now,
          },
        });

        // 3. Double-Entry Accounting (balanced per allocation bucket, linked to paymentId & cashTransactionId)
        await this.postPaymentJournal(tx, {
          companyId: payment.application.branch.companyId,
          branchId: payment.branchId,
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          cashTransactionId: cashTransaction.id,
          method: payment.method,
          totalAmount: payAmount,
          allocPrincipal,
          allocUjrah,
          allocAdmin,
        });

        // 4. Update PawnSettlement
        const updatedSettlement = await tx.pawnSettlement.update({
          where: { id: settlement.id },
          data: {
            principalPaid: newPrincipalPaid,
            ujrahPaid: newUjrahPaid,
            administrativePaid: newAdminPaid,
            totalPaid: newTotalPaid,
            remainingAmount: newRemaining,
            settledAt: isPaidOff ? now : null,
          },
        });

        // 5. Transition Application status
        const targetStatus = isPaidOff
          ? ApplicationStatus.PAID_OFF
          : ApplicationStatus.PARTIALLY_PAID;

        await transitionApplicationStatus(tx, {
          applicationId: payment.applicationId,
          fromStatus: payment.application.status,
          toStatus: targetStatus,
          changedById: data.verifiedById,
          notes: isPaidOff
            ? `Seluruh kewajiban lunas melalui pembayaran ${payment.paymentNumber}`
            : `Pembayaran sebagian Rp ${payAmount.toFixed(0)} terverifikasi (sisa Rp ${newRemaining.toFixed(0)})`,
        });

        // 6. If paid off, mark Agreement COMPLETED & complete MATURITY deadline
        if (isPaidOff) {
          if (payment.application.agreement) {
            await tx.agreement.update({
              where: { id: payment.application.agreement.id },
              data: { status: AgreementStatus.COMPLETED },
            });
          }

          await tx.deadline.updateMany({
            where: {
              applicationId: payment.applicationId,
              type: DeadlineType.MATURITY,
              completedAt: null,
            },
            data: { completedAt: now, isExpired: false },
          });
        }

        // 7. AuditLog
        await tx.auditLog.create({
          data: {
            actorId: data.verifiedById,
            action: AuditAction.VERIFY,
            entityType: "Payment",
            entityId: payment.id,
            beforeData: {
              status: PaymentStatus.PENDING,
              remainingAmount: remainingBefore.toFixed(2),
            },
            afterData: {
              status: PaymentStatus.VERIFIED,
              allocPrincipal: allocPrincipal.toFixed(2),
              allocUjrah: allocUjrah.toFixed(2),
              allocAdmin: allocAdmin.toFixed(2),
              remainingAmount: newRemaining.toFixed(2),
              isPaidOff,
            },
          },
        });

        // 8. Notification
        await tx.notification.create({
          data: {
            userId: payment.customerId,
            type: NotificationType.PAYMENT,
            channel: NotificationChannel.IN_APP,
            title: isPaidOff
              ? "Pinjaman Lunas — Barang Siap Diambil"
              : "Pembayaran Terverifikasi",
            message: isPaidOff
              ? `Pembayaran ${payment.paymentNumber} telah diverifikasi dan pinjaman ${payment.application.applicationNumber} kini LUNAS. Silakan datang ke cabang untuk pengambilan barang jaminan.`
              : `Pembayaran ${payment.paymentNumber} sebesar Rp ${Number(payAmount.toFixed(0)).toLocaleString("id-ID")} telah diverifikasi. Sisa kewajiban: Rp ${Number(newRemaining.toFixed(0)).toLocaleString("id-ID")}.`,
            relatedEntityType: "Payment",
            relatedEntityId: payment.id,
          },
        });

        return {
          payment: verifiedPayment,
          cashTransaction,
          settlement: updatedSettlement,
          isPaidOff,
        };
      });
    });
  }

  private static async postPaymentJournal(
    tx: Prisma.TransactionClient,
    params: {
      companyId: string;
      branchId: string;
      paymentId: string;
      paymentNumber: string;
      cashTransactionId: string;
      method: PaymentMethod;
      totalAmount: Prisma.Decimal;
      allocPrincipal: Prisma.Decimal;
      allocUjrah: Prisma.Decimal;
      allocAdmin: Prisma.Decimal;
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
        "Tidak ada periode akuntansi (AccountingPeriod) berstatus OPEN."
      );
    }

    const cashAccountCode =
      params.method === PaymentMethod.CASH ? "111" : "112";

    const [cashAcc, qardhAcc, ujrahAcc, adminAcc] = await Promise.all([
      tx.chartOfAccount.findUnique({
        where: { companyId_code: { companyId: params.companyId, code: cashAccountCode } },
      }),
      tx.chartOfAccount.findUnique({
        where: { companyId_code: { companyId: params.companyId, code: "121" } },
      }),
      tx.chartOfAccount.findUnique({
        where: { companyId_code: { companyId: params.companyId, code: "411" } },
      }),
      tx.chartOfAccount.findUnique({
        where: { companyId_code: { companyId: params.companyId, code: "412" } },
      }),
    ]);

    if (!cashAcc || !qardhAcc || !ujrahAcc || !adminAcc) {
      throw new Error("Akun COA pembayaran (111/112, 121, 411, 412) belum lengkap");
    }

    const entries: Prisma.AccountingEntryCreateManyInput[] = [
      {
        periodId: period.id,
        accountId: cashAcc.id,
        branchId: params.branchId,
        entryType: AccountingEntryType.DEBIT,
        amount: params.totalAmount,
        referenceType: AccountingReferenceType.PAYMENT,
        referenceId: params.paymentId,
        paymentId: params.paymentId,
        cashTransactionId: params.cashTransactionId,
        description: `Penerimaan kas/bank pembayaran ${params.paymentNumber}`,
      },
    ];

    if (gt(params.allocPrincipal, ZERO)) {
      entries.push({
        periodId: period.id,
        accountId: qardhAcc.id,
        branchId: params.branchId,
        entryType: AccountingEntryType.CREDIT,
        amount: params.allocPrincipal,
        referenceType: AccountingReferenceType.PAYMENT,
        referenceId: params.paymentId,
        paymentId: params.paymentId,
        cashTransactionId: params.cashTransactionId,
        description: `Pelunasan pokok Qardh ${params.paymentNumber}`,
      });
    }

    if (gt(params.allocUjrah, ZERO)) {
      entries.push({
        periodId: period.id,
        accountId: ujrahAcc.id,
        branchId: params.branchId,
        entryType: AccountingEntryType.CREDIT,
        amount: params.allocUjrah,
        referenceType: AccountingReferenceType.PAYMENT,
        referenceId: params.paymentId,
        paymentId: params.paymentId,
        cashTransactionId: params.cashTransactionId,
        description: `Pendapatan Ujrah ${params.paymentNumber}`,
      });
    }

    if (gt(params.allocAdmin, ZERO)) {
      entries.push({
        periodId: period.id,
        accountId: adminAcc.id,
        branchId: params.branchId,
        entryType: AccountingEntryType.CREDIT,
        amount: params.allocAdmin,
        referenceType: AccountingReferenceType.PAYMENT,
        referenceId: params.paymentId,
        paymentId: params.paymentId,
        cashTransactionId: params.cashTransactionId,
        description: `Pendapatan Administrasi ${params.paymentNumber}`,
      });
    }

    // Verify debit === credit before writing
    const totalCredit = add(add(params.allocPrincipal, params.allocUjrah), params.allocAdmin);
    if (!gte(totalCredit, params.totalAmount) || !lte(totalCredit, params.totalAmount)) {
      throw new Error("Jurnal pembayaran tidak seimbang (Debit != Credit)");
    }

    await tx.accountingEntry.createMany({ data: entries });
  }
}

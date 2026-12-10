import { prisma } from "@/app/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  ApplicationStatus,
  ApprovalDecision,
  DeadlineType,
  FeeType,
  FeeCalculationType,
  ItemCategory,
  ValuationStatus,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { addDays } from "date-fns";
import { dec, mul, add, gt, lte, moneyRound, ZERO } from "@/app/lib/money";
import { transitionApplicationStatus } from "@/app/lib/state-machine";

export interface CalculatedFees {
  ujrahRuleId: string;
  ujrahRuleName: string;
  ujrahCalculationType: FeeCalculationType;
  ujrahBaseRate: Prisma.Decimal;
  ujrahAmount: Prisma.Decimal;
  adminRuleId: string;
  adminRuleName: string;
  adminCalculationType: FeeCalculationType;
  adminAmount: Prisma.Decimal;
  totalFee: Prisma.Decimal;
}

export class ApprovalService {
  /**
   * Point 14 & 50: Server-side Fee Engine (NEVER trust frontend fee amounts!)
   * Matches active FeeRules effective at `asOf`, preferring itemCategory-specific rules.
   */
  static async calculateFeesFromRules(
    tx: Prisma.TransactionClient | typeof prisma,
    params: {
      itemCategory: ItemCategory;
      durationDays: number;
      qardhAmount: Prisma.Decimal;
      asOf?: Date;
    }
  ): Promise<CalculatedFees> {
    const now = params.asOf ?? new Date();

    const activeRules = await tx.feeRule.findMany({
      where: {
        isActive: true,
        effectiveFrom: { lte: now },
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gte: now } }],
      },
      orderBy: { effectiveFrom: "desc" },
    });

    const matchRule = (feeType: FeeType) => {
      const candidates = activeRules.filter((r) => {
        if (r.type !== feeType) return false;
        if (r.durationDaysMin !== null && params.durationDays < r.durationDaysMin) {
          return false;
        }
        if (r.durationDaysMax !== null && params.durationDays > r.durationDaysMax) {
          return false;
        }
        return r.itemCategory === params.itemCategory || r.itemCategory === null;
      });

      // Prefer category-specific rule over generic fallback
      return (
        candidates.find((r) => r.itemCategory === params.itemCategory) ??
        candidates.find((r) => r.itemCategory === null) ??
        null
      );
    };

    const ujrahRule = matchRule(FeeType.UJRAH);
    if (!ujrahRule) {
      throw new Error(
        `Aturan tarif Ujrah aktif tidak ditemukan untuk kategori ${params.itemCategory}`
      );
    }

    const adminRule = matchRule(FeeType.ADMINISTRATIVE);
    if (!adminRule) {
      throw new Error("Aturan tarif Biaya Administrasi aktif tidak ditemukan");
    }

    let ujrahBaseRate = ZERO;
    let ujrahAmount = ZERO;

    switch (ujrahRule.calculationType) {
      case FeeCalculationType.PER_DAY:
        ujrahBaseRate = dec(ujrahRule.amountPerDay);
        ujrahAmount = moneyRound(mul(ujrahBaseRate, params.durationDays));
        break;
      case FeeCalculationType.PER_PERIOD: {
        // Default 15-day period blocks rounded up
        const periods = Math.max(1, Math.ceil(params.durationDays / 15));
        ujrahBaseRate = dec(ujrahRule.amountPerPeriod);
        ujrahAmount = moneyRound(mul(ujrahBaseRate, periods));
        break;
      }
      case FeeCalculationType.FIXED:
      case FeeCalculationType.PER_ITEM:
        ujrahBaseRate = dec(ujrahRule.fixedAmount);
        ujrahAmount = moneyRound(ujrahBaseRate);
        break;
    }

    let adminAmount = ZERO;
    switch (adminRule.calculationType) {
      case FeeCalculationType.FIXED:
      case FeeCalculationType.PER_ITEM:
        adminAmount = moneyRound(dec(adminRule.fixedAmount));
        break;
      case FeeCalculationType.PER_DAY:
        adminAmount = moneyRound(mul(dec(adminRule.amountPerDay), params.durationDays));
        break;
      case FeeCalculationType.PER_PERIOD: {
        const periods = Math.max(1, Math.ceil(params.durationDays / 15));
        adminAmount = moneyRound(mul(dec(adminRule.amountPerPeriod), periods));
        break;
      }
    }

    return {
      ujrahRuleId: ujrahRule.id,
      ujrahRuleName: ujrahRule.name,
      ujrahCalculationType: ujrahRule.calculationType,
      ujrahBaseRate,
      ujrahAmount,
      adminRuleId: adminRule.id,
      adminRuleName: adminRule.name,
      adminCalculationType: adminRule.calculationType,
      adminAmount,
      totalFee: add(ujrahAmount, adminAmount),
    };
  }

  /**
   * Preview server-side fees before approval
   */
  static async previewApprovalFees(applicationId: string) {
    const application = await prisma.pawnApplication.findUnique({
      where: { id: applicationId },
      include: {
        item: true,
        valuations: {
          where: { status: ValuationStatus.APPROVED },
          orderBy: { approvedAt: "desc" },
          take: 1,
        },
      },
    });

    if (!application || !application.item) {
      throw new Error("Pengajuan atau barang jaminan tidak ditemukan");
    }

    const latestValuation = application.valuations[0];
    if (!latestValuation) {
      throw new Error("Belum ada hasil taksiran (Valuation) yang disetujui");
    }

    const qardh = latestValuation.approvedQardh ?? latestValuation.maximumQardh;
    const fees = await this.calculateFeesFromRules(prisma, {
      itemCategory: application.item.category,
      durationDays: application.requestedDurationDays,
      qardhAmount: qardh,
    });

    return {
      applicationId: application.id,
      durationDays: application.requestedDurationDays,
      maximumQardh: latestValuation.maximumQardh.toFixed(2),
      suggestedQardh: qardh.toFixed(2),
      ujrahAmount: fees.ujrahAmount.toFixed(2),
      administrativeFee: fees.adminAmount.toFixed(2),
      totalRepaymentAmount: add(qardh, fees.totalFee).toFixed(2),
      ujrahRuleName: fees.ujrahRuleName,
      adminRuleName: fees.adminRuleName,
    };
  }

  /**
   * Points 13, 14, 15, 50, 57 & Sec 6 Transaction Boundary (Approval):
   * Atomically creates:
   * - ApplicationApproval
   * - FeeSnapshots (server-calculated from effective FeeRules)
   * - Status transitions: UNDER_REVIEW -> APPROVED -> WAITING_FOR_DELIVERY
   * - 3-day Arrival Deadline (ITEM_DELIVERY / ARRIVAL)
   * - ApplicationStatusHistory (both steps)
   * - Notification & AuditLog
   */
  static async approveApplication(data: {
    applicationId: string;
    adminId: string;
    approvedQardh: number | string;
    notes?: string;
    deliveryDeadlineDays?: number;
  }) {
    const approvedQardh = moneyRound(dec(data.approvedQardh));
    if (!gt(approvedQardh, ZERO)) {
      throw new Error("Nominal Qardh yang disetujui harus lebih dari 0");
    }

    const deliveryDays = data.deliveryDeadlineDays ?? 3;

    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: {
          item: true,
          valuations: {
            where: { status: ValuationStatus.APPROVED },
            orderBy: { approvedAt: "desc" },
            take: 1,
          },
        },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.status !== ApplicationStatus.UNDER_REVIEW) {
        throw new Error(
          `Persetujuan hanya dapat dilakukan pada status UNDER_REVIEW (status saat ini: ${application.status})`
        );
      }

      if (!application.item) {
        throw new Error("Barang jaminan tidak ditemukan pada pengajuan ini");
      }

      const approvedValuation = application.valuations[0];
      if (!approvedValuation) {
        throw new Error(
          "Pengajuan belum memiliki penilaian (Valuation) berstatus APPROVED"
        );
      }

      if (!lte(approvedQardh, approvedValuation.maximumQardh)) {
        throw new Error(
          `Nominal Qardh (${approvedQardh.toFixed(2)}) melebihi batas maksimum taksiran (${approvedValuation.maximumQardh.toFixed(2)})`
        );
      }

      // Server-side Fee Engine (never trust frontend fees)
      const fees = await this.calculateFeesFromRules(tx, {
        itemCategory: application.item.category,
        durationDays: application.requestedDurationDays,
        qardhAmount: approvedQardh,
      });

      const approval = await tx.applicationApproval.create({
        data: {
          applicationId: data.applicationId,
          adminId: data.adminId,
          decision: ApprovalDecision.APPROVED,
          approvedQardh,
          estimatedUjrah: fees.ujrahAmount,
          administrativeFee: fees.adminAmount,
          notes: data.notes ?? null,
        },
      });

      // Freeze FeeSnapshots linked to this application
      const ujrahSnapshot = await tx.feeSnapshot.create({
        data: {
          applicationId: data.applicationId,
          feeRuleId: fees.ujrahRuleId,
          name: fees.ujrahRuleName,
          type: FeeType.UJRAH,
          calculationType: fees.ujrahCalculationType,
          baseAmount: approvedQardh,
          rate: fees.ujrahBaseRate,
          calculatedAmount: fees.ujrahAmount,
          calculationNotes: `Ujrah untuk ${application.requestedDurationDays} hari (${fees.ujrahCalculationType})`,
        },
      });

      const adminSnapshot = await tx.feeSnapshot.create({
        data: {
          applicationId: data.applicationId,
          feeRuleId: fees.adminRuleId,
          name: fees.adminRuleName,
          type: FeeType.ADMINISTRATIVE,
          calculationType: fees.adminCalculationType,
          baseAmount: approvedQardh,
          calculatedAmount: fees.adminAmount,
          calculationNotes: `Biaya administrasi akad (${fees.adminCalculationType})`,
        },
      });

      // Update PawnItem with final approved Qardh
      await tx.pawnItem.update({
        where: { id: application.item.id },
        data: {
          qardhAmount: approvedQardh,
          approvedValue: approvedValuation.collateralValue,
        },
      });

      const now = new Date();
      const arrivalDeadline = addDays(now, deliveryDays);

      // Step 1: UNDER_REVIEW -> APPROVED (per AlurProject.docx Sec 2)
      await transitionApplicationStatus(tx, {
        applicationId: data.applicationId,
        fromStatus: ApplicationStatus.UNDER_REVIEW,
        toStatus: ApplicationStatus.APPROVED,
        changedById: data.adminId,
        notes: data.notes || `Disetujui dengan Qardh Rp ${approvedQardh.toFixed(0)}`,
        extraData: {
          approvedAt: now,
        },
      });

      // Step 2: APPROVED -> WAITING_FOR_DELIVERY + 3-day arrival deadline
      const updatedApp = await transitionApplicationStatus(tx, {
        applicationId: data.applicationId,
        fromStatus: ApplicationStatus.APPROVED,
        toStatus: ApplicationStatus.WAITING_FOR_DELIVERY,
        changedById: data.adminId,
        notes: `Menunggu pengantaran barang jaminan (batas ${deliveryDays} hari)`,
        extraData: {
          arrivalDeadline,
        },
      });

      const deadline = await tx.deadline.create({
        data: {
          applicationId: data.applicationId,
          type: DeadlineType.ARRIVAL,
          dueAt: arrivalDeadline,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.adminId,
          action: AuditAction.APPROVE,
          entityType: "PawnApplication",
          entityId: data.applicationId,
          beforeData: { status: application.status },
          afterData: {
            status: ApplicationStatus.WAITING_FOR_DELIVERY,
            approvedQardh: approvedQardh.toFixed(2),
            ujrahAmount: fees.ujrahAmount.toFixed(2),
            administrativeFee: fees.adminAmount.toFixed(2),
            arrivalDeadline: arrivalDeadline.toISOString(),
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: application.customerId,
          type: NotificationType.APPROVAL,
          channel: NotificationChannel.IN_APP,
          title: "Pengajuan Gadai Disetujui",
          message: `Pengajuan ${application.applicationNumber} disetujui sebesar Rp ${approvedQardh.toFixed(0)} (Ujrah Rp ${fees.ujrahAmount.toFixed(0)}, Admin Rp ${fees.adminAmount.toFixed(0)}). Harap antar barang ke cabang sebelum ${arrivalDeadline.toLocaleDateString("id-ID")}.`,
          relatedEntityType: "PawnApplication",
          relatedEntityId: data.applicationId,
        },
      });

      return {
        application: updatedApp,
        approval,
        feeSnapshots: [ujrahSnapshot, adminSnapshot],
        deadline,
      };
    });
  }

  /**
   * Reject application (SUBMITTED / UNDER_REVIEW -> REJECTED)
   */
  static async rejectApplication(data: {
    applicationId: string;
    adminId: string;
    rejectionReason: string;
    notes?: string;
  }) {
    if (!data.rejectionReason.trim()) {
      throw new Error("Alasan penolakan wajib diisi");
    }

    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (
        application.status !== ApplicationStatus.SUBMITTED &&
        application.status !== ApplicationStatus.UNDER_REVIEW
      ) {
        throw new Error(
          `Penolakan hanya dapat dilakukan pada status SUBMITTED atau UNDER_REVIEW`
        );
      }

      const approval = await tx.applicationApproval.create({
        data: {
          applicationId: data.applicationId,
          adminId: data.adminId,
          decision: ApprovalDecision.REJECTED,
          notes: data.notes ?? data.rejectionReason.trim(),
        },
      });

      const updatedApp = await transitionApplicationStatus(tx, {
        applicationId: data.applicationId,
        fromStatus: application.status,
        toStatus: ApplicationStatus.REJECTED,
        changedById: data.adminId,
        notes: data.rejectionReason.trim(),
        extraData: {
          rejectedAt: new Date(),
          rejectionReason: data.rejectionReason.trim(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.adminId,
          action: AuditAction.REJECT,
          entityType: "PawnApplication",
          entityId: data.applicationId,
          beforeData: { status: application.status },
          afterData: {
            status: ApplicationStatus.REJECTED,
            rejectionReason: data.rejectionReason.trim(),
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: application.customerId,
          type: NotificationType.REJECTION,
          channel: NotificationChannel.IN_APP,
          title: "Pengajuan Gadai Ditolak",
          message: `Pengajuan ${application.applicationNumber} ditolak: ${data.rejectionReason.trim()}.`,
          relatedEntityType: "PawnApplication",
          relatedEntityId: data.applicationId,
        },
      });

      return { application: updatedApp, approval };
    });
  }

  /**
   * Request Revision (UNDER_REVIEW -> NEED_REVISION)
   */
  static async requestRevision(data: {
    applicationId: string;
    adminId: string;
    notes: string;
  }) {
    if (!data.notes.trim()) {
      throw new Error("Catatan revisi wajib diisi");
    }

    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.status !== ApplicationStatus.UNDER_REVIEW) {
        throw new Error("Permintaan revisi hanya dapat dilakukan pada status UNDER_REVIEW");
      }

      const approval = await tx.applicationApproval.create({
        data: {
          applicationId: data.applicationId,
          adminId: data.adminId,
          decision: ApprovalDecision.REVISION,
          notes: data.notes.trim(),
        },
      });

      const updatedApp = await transitionApplicationStatus(tx, {
        applicationId: data.applicationId,
        fromStatus: application.status,
        toStatus: ApplicationStatus.NEED_REVISION,
        changedById: data.adminId,
        notes: data.notes.trim(),
      });

      await tx.auditLog.create({
        data: {
          actorId: data.adminId,
          action: AuditAction.UPDATE,
          entityType: "PawnApplication",
          entityId: data.applicationId,
          beforeData: { status: application.status },
          afterData: { status: ApplicationStatus.NEED_REVISION, notes: data.notes.trim() },
        },
      });

      await tx.notification.create({
        data: {
          userId: application.customerId,
          type: NotificationType.APPLICATION,
          channel: NotificationChannel.IN_APP,
          title: "Pengajuan Memerlukan Revisi",
          message: `Pengajuan ${application.applicationNumber} memerlukan perbaikan: ${data.notes.trim()}.`,
          relatedEntityType: "PawnApplication",
          relatedEntityId: data.applicationId,
        },
      });

      return { application: updatedApp, approval };
    });
  }
}

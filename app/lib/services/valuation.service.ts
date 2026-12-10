import { prisma } from "@/app/lib/prisma";
import {
  ApplicationStatus,
  ValuationStatus,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { dec, gt, lte, ZERO } from "@/app/lib/money";

export class ValuationService {
  /**
   * Point 12 & 61: Appraiser creates valuation (only when application is UNDER_REVIEW)
   * Enforces: 0 < maximumQardh <= collateralValue <= marketValue
   */
  static async createValuation(data: {
    applicationId: string;
    itemId: string;
    appraiserId: string;
    marketValue: number | string;
    collateralValue: number | string;
    maximumQardh: number | string;
    conditionNotes?: string;
    valuationNotes?: string;
  }) {
    const marketValue = dec(data.marketValue);
    const collateralValue = dec(data.collateralValue);
    const maximumQardh = dec(data.maximumQardh);

    if (!gt(marketValue, ZERO) || !gt(collateralValue, ZERO) || !gt(maximumQardh, ZERO)) {
      throw new Error("Nilai pasar, nilai jaminan, dan maksimum Qardh harus lebih dari 0");
    }
    if (!lte(collateralValue, marketValue)) {
      throw new Error("Nilai jaminan tidak boleh melebihi estimasi nilai pasar");
    }
    if (!lte(maximumQardh, collateralValue)) {
      throw new Error("Batas maksimum Qardh tidak boleh melebihi nilai jaminan");
    }

    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: { item: true },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.status !== ApplicationStatus.UNDER_REVIEW) {
        throw new Error(
          `Penilaian hanya dapat dilakukan saat pengajuan berstatus UNDER_REVIEW (status saat ini: ${application.status})`
        );
      }

      if (!application.item || application.item.id !== data.itemId) {
        throw new Error("Barang jaminan tidak cocok dengan pengajuan ini");
      }

      const valuation = await tx.valuation.create({
        data: {
          applicationId: data.applicationId,
          itemId: data.itemId,
          appraiserId: data.appraiserId,
          marketValue,
          collateralValue,
          maximumQardh,
          conditionNotes: data.conditionNotes ?? null,
          valuationNotes: data.valuationNotes ?? null,
          status: ValuationStatus.DRAFT,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.appraiserId,
          action: AuditAction.CREATE,
          entityType: "Valuation",
          entityId: valuation.id,
          afterData: {
            applicationId: data.applicationId,
            marketValue: marketValue.toFixed(2),
            collateralValue: collateralValue.toFixed(2),
            maximumQardh: maximumQardh.toFixed(2),
            status: valuation.status,
          },
        },
      });

      return valuation;
    });
  }

  static async submitValuation(valuationId: string, appraiserId: string) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.valuation.findUnique({
        where: { id: valuationId },
      });

      if (!existing) {
        throw new Error("Data penilaian tidak ditemukan");
      }

      if (existing.appraiserId !== appraiserId) {
        throw new Error("Hanya penilai yang membuat taksiran ini yang dapat mengirimkannya");
      }

      if (existing.status !== ValuationStatus.DRAFT) {
        throw new Error("Hanya penilaian berstatus DRAFT yang dapat dikirim");
      }

      const valuation = await tx.valuation.update({
        where: { id: valuationId },
        data: {
          status: ValuationStatus.SUBMITTED,
          submittedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: appraiserId,
          action: AuditAction.UPDATE,
          entityType: "Valuation",
          entityId: valuation.id,
          beforeData: { status: ValuationStatus.DRAFT },
          afterData: { status: ValuationStatus.SUBMITTED },
        },
      });

      return valuation;
    });
  }

  /**
   * Point 61: Approve valuation (segregation of duties: approver != appraiser)
   * Must be SUBMITTED, approvedQardh <= maximumQardh, updates PawnItem snapshot fields.
   */
  static async approveValuation(
    valuationId: string,
    adminId: string,
    approvedQardhInput?: number | string
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.valuation.findUnique({
        where: { id: valuationId },
        include: { application: true },
      });

      if (!existing) {
        throw new Error("Data penilaian tidak ditemukan");
      }

      if (existing.status !== ValuationStatus.SUBMITTED) {
        throw new Error(
          `Penilaian harus berstatus SUBMITTED sebelum disetujui (status saat ini: ${existing.status})`
        );
      }

      if (existing.appraiserId === adminId) {
        throw new Error(
          "Pelanggaran pemisahan tugas (Segregation of Duties): penilai tidak dapat menyetujui taksirannya sendiri"
        );
      }

      const approvedQardh =
        approvedQardhInput !== undefined
          ? dec(approvedQardhInput)
          : existing.maximumQardh;

      if (!gt(approvedQardh, ZERO) || !lte(approvedQardh, existing.maximumQardh)) {
        throw new Error(
          `Nominal Qardh yang disetujui harus antara > 0 dan <= maksimum Qardh (${existing.maximumQardh.toFixed(2)})`
        );
      }

      const valuation = await tx.valuation.update({
        where: { id: valuationId },
        data: {
          status: ValuationStatus.APPROVED,
          approvedQardh,
          approvedAt: new Date(),
        },
      });

      await tx.pawnItem.update({
        where: { id: existing.itemId },
        data: {
          estimatedMarketValue: existing.marketValue,
          approvedValue: existing.collateralValue,
          qardhAmount: approvedQardh,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: AuditAction.APPROVE,
          entityType: "Valuation",
          entityId: valuation.id,
          beforeData: { status: existing.status },
          afterData: {
            status: ValuationStatus.APPROVED,
            approvedQardh: approvedQardh.toFixed(2),
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: existing.appraiserId,
          type: NotificationType.APPROVAL,
          channel: NotificationChannel.IN_APP,
          title: "Hasil Taksiran Disetujui",
          message: `Taksiran untuk pengajuan ${existing.application.applicationNumber} telah disetujui dengan Qardh Rp ${approvedQardh.toFixed(0)}.`,
          relatedEntityType: "Valuation",
          relatedEntityId: valuation.id,
        },
      });

      return valuation;
    });
  }

  static async rejectValuation(
    valuationId: string,
    adminId: string,
    reason: string
  ) {
    if (!reason.trim()) {
      throw new Error("Alasan penolakan penilaian wajib diisi");
    }

    return prisma.$transaction(async (tx) => {
      const existing = await tx.valuation.findUnique({
        where: { id: valuationId },
        include: { application: true },
      });

      if (!existing) {
        throw new Error("Data penilaian tidak ditemukan");
      }

      if (existing.status !== ValuationStatus.SUBMITTED) {
        throw new Error("Hanya penilaian berstatus SUBMITTED yang dapat ditolak");
      }

      const valuation = await tx.valuation.update({
        where: { id: valuationId },
        data: {
          status: ValuationStatus.REJECTED,
          valuationNotes: reason.trim(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: AuditAction.REJECT,
          entityType: "Valuation",
          entityId: valuation.id,
          beforeData: { status: existing.status },
          afterData: { status: ValuationStatus.REJECTED, reason: reason.trim() },
        },
      });

      await tx.notification.create({
        data: {
          userId: existing.appraiserId,
          type: NotificationType.REJECTION,
          channel: NotificationChannel.IN_APP,
          title: "Hasil Taksiran Ditolak",
          message: `Taksiran untuk pengajuan ${existing.application.applicationNumber} ditolak: ${reason.trim()}.`,
          relatedEntityType: "Valuation",
          relatedEntityId: valuation.id,
        },
      });

      return valuation;
    });
  }

  static async getValuationsByApplication(applicationId: string) {
    return prisma.valuation.findMany({
      where: { applicationId },
      include: {
        appraiser: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true } },
          },
        },
        item: { select: { id: true, itemCode: true, name: true, category: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }
}

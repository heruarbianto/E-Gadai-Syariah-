import { prisma } from "@/app/lib/prisma";
import {
  ApplicationStatus,
  InspectionType,
  ItemCondition,
  ItemPhotoType,
  StorageStatus,
  StorageMovementType,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { dec, maxZero, sub, toMoneyString } from "@/app/lib/money";
import { transitionApplicationStatus } from "@/app/lib/state-machine";

export class SettlementService {
  /**
   * Point 26 & 64: Consistent settlement summary directly from PawnSettlement & Payment
   */
  static async getSettlementSummary(applicationId: string) {
    return prisma.pawnSettlement.findUnique({
      where: { applicationId },
      include: {
        application: {
          include: {
            item: {
              include: {
                storageAssignment: { include: { location: true } },
                release: true,
              },
            },
            agreement: true,
            payments: {
              orderBy: { createdAt: "desc" },
            },
            deadlines: true,
          },
        },
      },
    });
  }

  /**
   * Point 36 & 64: Exact Decimal outstanding calculation (never manual or float!)
   */
  static async calculateSettlementBalance(applicationId: string) {
    const settlement = await prisma.pawnSettlement.findUnique({
      where: { applicationId },
      include: {
        application: {
          include: { agreement: true },
        },
      },
    });

    if (!settlement) {
      throw new Error("Data settlement tidak ditemukan");
    }

    const principalRemaining = maxZero(
      sub(settlement.principalDue, settlement.principalPaid)
    );
    const ujrahRemaining = maxZero(sub(settlement.ujrahDue, settlement.ujrahPaid));
    const adminRemaining = maxZero(
      sub(settlement.administrativeDue, settlement.administrativePaid)
    );
    const totalRemaining = maxZero(sub(settlement.totalDue, settlement.totalPaid));

    return {
      applicationId,
      principalDue: toMoneyString(settlement.principalDue),
      ujrahDue: toMoneyString(settlement.ujrahDue),
      administrativeDue: toMoneyString(settlement.administrativeDue),
      totalDue: toMoneyString(settlement.totalDue),
      principalPaid: toMoneyString(settlement.principalPaid),
      ujrahPaid: toMoneyString(settlement.ujrahPaid),
      administrativePaid: toMoneyString(settlement.administrativePaid),
      totalPaid: toMoneyString(settlement.totalPaid),
      principalRemaining: toMoneyString(principalRemaining),
      ujrahRemaining: toMoneyString(ujrahRemaining),
      adminRemaining: toMoneyString(adminRemaining),
      totalRemaining: toMoneyString(totalRemaining),
      isSettled: settlement.settledAt !== null || dec(totalRemaining).isZero(),
      settledAt: settlement.settledAt,
    };
  }

  /**
   * Point 31, 32, 60, 71 & Sec 6 Transaction Boundary (Settlement / Item Release):
   * After application is PAID_OFF:
   * - Performs outgoing ItemInspection + ItemInspectionPhoto
   * - Creates ItemRelease (both operatorConfirmed & customerConfirmed)
   * - Releases StorageAssignment (isCurrent = false, releasedAt) + StorageMovement (OUT)
   * - Marks PawnItem.status = RELEASED, releasedAt
   * - Transitions PawnApplication: PAID_OFF -> COMPLETED (sets completedAt)
   * - Writes AuditLog & Notification
   */
  static async releaseItem(data: {
    applicationId: string;
    operatorId: string;
    condition: ItemCondition;
    description?: string;
    photos?: Array<{
      photoType: ItemPhotoType;
      fileUrl: string;
      fileHash?: string;
    }>;
    customerConfirmed: boolean;
    notes?: string;
  }) {
    if (!data.customerConfirmed) {
      throw new Error(
        "Konfirmasi kedua belah pihak (petugas dan nasabah) wajib sebelum pelepasan barang"
      );
    }

    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: {
          item: {
            include: {
              storageAssignment: true,
              release: true,
            },
          },
          settlement: true,
        },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.status !== ApplicationStatus.PAID_OFF) {
        throw new Error(
          `Pelepasan barang hanya dapat dilakukan pada status PAID_OFF (status saat ini: ${application.status})`
        );
      }

      if (!application.settlement || !application.settlement.settledAt) {
        throw new Error("Kewajiban pelunasan belum diverifikasi lunas sepenuhnya");
      }

      if (!application.item) {
        throw new Error("Data barang jaminan tidak ditemukan");
      }

      if (application.item.release) {
        throw new Error("Barang jaminan sudah pernah dilepaskan");
      }

      const now = new Date();

      // 1. Outgoing Inspection (Point 31)
      const inspection = await tx.itemInspection.create({
        data: {
          itemId: application.item.id,
          applicationId: application.id,
          branchId: application.branchId,
          type: InspectionType.OUTGOING,
          performedById: data.operatorId,
          condition: data.condition,
          description: data.description ?? null,
          photos:
            data.photos && data.photos.length > 0
              ? {
                  create: data.photos.map((p) => ({
                    photoType: p.photoType,
                    fileUrl: p.fileUrl,
                    fileHash: p.fileHash ?? null,
                  })),
                }
              : undefined,
        },
        include: { photos: true },
      });

      // 2. ItemRelease (Point 32)
      const release = await tx.itemRelease.create({
        data: {
          itemId: application.item.id,
          operatorId: data.operatorId,
          inspectionId: inspection.id,
          operatorConfirmed: true,
          customerConfirmed: true,
          releasedAt: now,
          notes: data.notes ?? null,
        },
      });

      // 3. Release StorageAssignment + record StorageMovement (OUT)
      let storageMovement = null;
      if (application.item.storageAssignment) {
        await tx.storageAssignment.update({
          where: { id: application.item.storageAssignment.id },
          data: {
            isCurrent: false,
            releasedAt: now,
          },
        });

        storageMovement = await tx.storageMovement.create({
          data: {
            itemId: application.item.id,
            locationId: application.item.storageAssignment.locationId,
            type: StorageMovementType.OUT,
            performedById: data.operatorId,
            notes: `Pengembalian barang jaminan lunas untuk ${application.applicationNumber}`,
          },
        });
      }

      // 4. Update PawnItem -> RELEASED
      await tx.pawnItem.update({
        where: { id: application.item.id },
        data: {
          status: StorageStatus.RELEASED,
          releasedAt: now,
        },
      });

      // 5. Transition Application: PAID_OFF -> COMPLETED (Point 71)
      const completedApp = await transitionApplicationStatus(tx, {
        applicationId: application.id,
        fromStatus: ApplicationStatus.PAID_OFF,
        toStatus: ApplicationStatus.COMPLETED,
        changedById: data.operatorId,
        notes: "Barang jaminan telah diperiksa dan dikembalikan kepada nasabah. Transaksi selesai.",
      });

      // 6. AuditLog
      await tx.auditLog.create({
        data: {
          actorId: data.operatorId,
          action: AuditAction.STORAGE_OUT,
          entityType: "ItemRelease",
          entityId: release.id,
          afterData: {
            applicationId: application.id,
            itemId: application.item.id,
            inspectionId: inspection.id,
            applicationStatus: ApplicationStatus.COMPLETED,
          },
        },
      });

      // 7. Notification
      await tx.notification.create({
        data: {
          userId: application.customerId,
          type: NotificationType.APPLICATION,
          channel: NotificationChannel.IN_APP,
          title: "Barang Jaminan Dikembalikan & Transaksi Selesai",
          message: `Barang jaminan untuk pengajuan ${application.applicationNumber} telah diserahkan kembali. Terima kasih telah menggunakan layanan Pegadaian Syariah.`,
          relatedEntityType: "PawnApplication",
          relatedEntityId: application.id,
        },
      });

      return {
        application: completedApp,
        inspection,
        release,
        storageMovement,
      };
    });
  }

  /**
   * Point 36: Move DEFAULTED application into SETTLEMENT stage (before Auction)
   */
  static async initiateDefaultSettlement(data: {
    applicationId: string;
    actorId: string;
    notes?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: { settlement: true },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.status !== ApplicationStatus.DEFAULTED) {
        throw new Error(
          `Tahap penyelesaian wanprestasi hanya dapat dimulai dari status DEFAULTED (status saat ini: ${application.status})`
        );
      }

      const updated = await transitionApplicationStatus(tx, {
        applicationId: application.id,
        fromStatus: ApplicationStatus.DEFAULTED,
        toStatus: ApplicationStatus.SETTLEMENT,
        changedById: data.actorId,
        notes:
          data.notes ||
          "Memasuki tahap penyelesaian wanprestasi sesuai ketentuan akad syariah",
      });

      await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          action: AuditAction.UPDATE,
          entityType: "PawnApplication",
          entityId: application.id,
          beforeData: { status: ApplicationStatus.DEFAULTED },
          afterData: { status: ApplicationStatus.SETTLEMENT, notes: data.notes ?? null },
        },
      });

      await tx.notification.create({
        data: {
          userId: application.customerId,
          type: NotificationType.DUE_DATE,
          channel: NotificationChannel.IN_APP,
          title: "Pemberitahuan Penyelesaian Wanprestasi",
          message: `Pengajuan ${application.applicationNumber} memasuki tahap penyelesaian (SETTLEMENT). Sisa kewajiban Rp ${application.settlement ? Number(application.settlement.remainingAmount.toFixed(0)).toLocaleString("id-ID") : "0"}. Segera lunasi sebelum proses pelelangan dijadwalkan.`,
          relatedEntityType: "PawnApplication",
          relatedEntityId: application.id,
        },
      });

      return updated;
    });
  }
}

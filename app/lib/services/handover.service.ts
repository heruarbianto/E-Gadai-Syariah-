import { prisma } from "@/app/lib/prisma";
import {
  ApplicationStatus,
  InspectionType,
  ItemCondition,
  ItemPhotoType,
  StorageStatus,
  StorageMovementType,
  DeadlineType,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { transitionApplicationStatus } from "@/app/lib/state-machine";

export class HandoverService {
  /**
   * Points 16, 17, 18, 19, 60 & Sec 6 Transaction Boundary (Receive Item):
   * Validates WAITING_FOR_DELIVERY & arrivalDeadline not expired,
   * validates StorageLocation belongs to branch, is active, and has capacity,
   * creates ItemInspection (INCOMING) + ItemInspectionPhoto + ItemHandover +
   * StorageAssignment + StorageMovement (IN) + updates PawnItem (STORED) +
   * marks ARRIVAL deadline completed (NOT isExpired!) + transitions to ITEM_RECEIVED.
   */
  static async receiveItem(data: {
    applicationId: string;
    operatorId: string;
    condition: ItemCondition;
    description?: string;
    photos: Array<{
      photoType: ItemPhotoType;
      fileUrl: string;
      fileHash?: string;
    }>;
    storageLocationId: string;
    customerConfirmed?: boolean;
    notes?: string;
  }) {
    if (!data.storageLocationId) {
      throw new Error("Lokasi penyimpanan gudang wajib dipilih saat penerimaan barang");
    }

    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: { item: true, handover: true },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.status !== ApplicationStatus.WAITING_FOR_DELIVERY) {
        throw new Error(
          `Penerimaan barang hanya dapat dilakukan pada status WAITING_FOR_DELIVERY (status saat ini: ${application.status})`
        );
      }

      if (application.handover) {
        throw new Error("Serah terima untuk pengajuan ini sudah tercatat");
      }

      if (application.arrivalDeadline && application.arrivalDeadline < new Date()) {
        throw new Error(
          "Batas waktu pengantaran barang (3 hari) telah terlewati. Pengajuan harus ditandai kedaluwarsa."
        );
      }

      if (!application.item) {
        throw new Error("Barang jaminan tidak ditemukan pada pengajuan ini");
      }

      // Validate warehouse storage location
      const location = await tx.storageLocation.findUnique({
        where: { id: data.storageLocationId },
        include: {
          _count: {
            select: {
              assignments: { where: { isCurrent: true } },
            },
          },
        },
      });

      if (!location || !location.isActive) {
        throw new Error("Lokasi gudang tidak ditemukan atau tidak aktif");
      }

      if (location.branchId !== application.branchId) {
        throw new Error("Lokasi gudang harus berada di cabang yang sama dengan pengajuan");
      }

      if (
        location.capacity !== null &&
        location._count.assignments >= location.capacity
      ) {
        throw new Error(`Kapasitas lokasi gudang ${location.code} sudah penuh`);
      }

      // 1. Incoming Inspection
      const inspection = await tx.itemInspection.create({
        data: {
          itemId: application.item.id,
          applicationId: data.applicationId,
          branchId: application.branchId,
          type: InspectionType.INCOMING,
          performedById: data.operatorId,
          condition: data.condition,
          description: data.description ?? null,
          photos:
            data.photos.length > 0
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

      // 2. Item Handover
      const now = new Date();
      const handover = await tx.itemHandover.create({
        data: {
          itemId: application.item.id,
          applicationId: data.applicationId,
          operatorId: data.operatorId,
          inspectionId: inspection.id,
          operatorConfirmed: true,
          customerConfirmed: Boolean(data.customerConfirmed),
          receivedAt: now,
          notes: data.notes ?? null,
        },
      });

      // 3. Storage Assignment + Movement (IN)
      const storageAssignment = await tx.storageAssignment.create({
        data: {
          itemId: application.item.id,
          locationId: location.id,
          isCurrent: true,
          assignedAt: now,
        },
      });

      const storageMovement = await tx.storageMovement.create({
        data: {
          itemId: application.item.id,
          locationId: location.id,
          type: StorageMovementType.IN,
          performedById: data.operatorId,
          notes: `Penerimaan barang masuk dari pengajuan ${application.applicationNumber}`,
        },
      });

      // 4. Update PawnItem status -> STORED
      await tx.pawnItem.update({
        where: { id: application.item.id },
        data: {
          status: StorageStatus.STORED,
          condition: data.condition,
          receivedAt: now,
        },
      });

      // 5. Mark ARRIVAL deadline completed (keep isExpired = false!)
      await tx.deadline.updateMany({
        where: {
          applicationId: data.applicationId,
          type: DeadlineType.ARRIVAL,
          completedAt: null,
        },
        data: {
          completedAt: now,
          isExpired: false,
        },
      });

      // 6. Transition Application: WAITING_FOR_DELIVERY -> ITEM_RECEIVED
      const updatedApp = await transitionApplicationStatus(tx, {
        applicationId: data.applicationId,
        fromStatus: ApplicationStatus.WAITING_FOR_DELIVERY,
        toStatus: ApplicationStatus.ITEM_RECEIVED,
        changedById: data.operatorId,
        notes: `Barang diterima, diinspeksi, dan disimpan di lokasi ${location.code}`,
      });

      // 7. AuditLogs (Handover + Storage IN)
      await tx.auditLog.create({
        data: {
          actorId: data.operatorId,
          action: AuditAction.STORAGE_IN,
          entityType: "ItemHandover",
          entityId: handover.id,
          afterData: {
            applicationId: data.applicationId,
            itemId: application.item.id,
            inspectionId: inspection.id,
            storageLocationId: location.id,
            storageLocationCode: location.code,
            customerConfirmed: handover.customerConfirmed,
          },
        },
      });

      // 8. Notification to Customer
      await tx.notification.create({
        data: {
          userId: application.customerId,
          type: NotificationType.APPLICATION,
          channel: NotificationChannel.IN_APP,
          title: "Barang Jaminan Telah Diterima",
          message: handover.customerConfirmed
            ? `Barang untuk pengajuan ${application.applicationNumber} telah diterima dan disimpan di gudang (${location.code}). Lanjutkan ke pembuatan dan penandatanganan akad.`
            : `Barang untuk pengajuan ${application.applicationNumber} telah diterima di gudang (${location.code}). Silakan konfirmasi serah terima untuk melanjutkan ke tahap akad.`,
          relatedEntityType: "PawnApplication",
          relatedEntityId: data.applicationId,
        },
      });

      return {
        application: updatedApp,
        inspection,
        handover,
        storageAssignment,
        storageMovement,
      };
    });
  }

  /**
   * Point 18: Confirm Handover by Customer or Operator (with strict actor check)
   */
  static async confirmHandover(
    handoverId: string,
    actorId: string,
    isCustomer: boolean
  ) {
    return prisma.$transaction(async (tx) => {
      const handover = await tx.itemHandover.findUnique({
        where: { id: handoverId },
        include: { application: true },
      });

      if (!handover) {
        throw new Error("Data serah terima tidak ditemukan");
      }

      if (isCustomer && handover.application.customerId !== actorId) {
        throw new Error("Hanya nasabah pemilik pengajuan yang dapat mengonfirmasi serah terima");
      }

      const updated = await tx.itemHandover.update({
        where: { id: handoverId },
        data: isCustomer
          ? { customerConfirmed: true }
          : { operatorConfirmed: true },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: AuditAction.VERIFY,
          entityType: "ItemHandover",
          entityId: handoverId,
          beforeData: {
            customerConfirmed: handover.customerConfirmed,
            operatorConfirmed: handover.operatorConfirmed,
          },
          afterData: {
            customerConfirmed: updated.customerConfirmed,
            operatorConfirmed: updated.operatorConfirmed,
          },
        },
      });

      return updated;
    });
  }

  /**
   * Point 19 & 60: Move stored item between warehouse locations within the same branch
   */
  static async moveStorageItem(data: {
    itemId: string;
    toLocationId: string;
    operatorId: string;
    notes?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const item = await tx.pawnItem.findUnique({
        where: { id: data.itemId },
        include: {
          application: true,
          storageAssignment: true,
        },
      });

      if (!item || item.status !== StorageStatus.STORED) {
        throw new Error("Barang tidak sedang tersimpan di gudang");
      }

      const toLocation = await tx.storageLocation.findUnique({
        where: { id: data.toLocationId },
        include: {
          _count: { select: { assignments: { where: { isCurrent: true } } } },
        },
      });

      if (!toLocation || !toLocation.isActive) {
        throw new Error("Lokasi gudang tujuan tidak ditemukan atau tidak aktif");
      }

      if (toLocation.branchId !== item.application.branchId) {
        throw new Error("Pemindahan lokasi harus dalam cabang yang sama");
      }

      if (
        toLocation.capacity !== null &&
        toLocation._count.assignments >= toLocation.capacity
      ) {
        throw new Error(`Lokasi gudang ${toLocation.code} sudah penuh`);
      }

      const previousLocationId = item.storageAssignment?.locationId ?? null;

      const assignment = item.storageAssignment
        ? await tx.storageAssignment.update({
            where: { id: item.storageAssignment.id },
            data: { locationId: toLocation.id, isCurrent: true },
          })
        : await tx.storageAssignment.create({
            data: { itemId: item.id, locationId: toLocation.id, isCurrent: true },
          });

      const movement = await tx.storageMovement.create({
        data: {
          itemId: item.id,
          locationId: toLocation.id,
          type: StorageMovementType.MOVE,
          performedById: data.operatorId,
          notes: data.notes ?? `Dipindahkan ke lokasi ${toLocation.code}`,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.operatorId,
          action: AuditAction.STORAGE_MOVE,
          entityType: "StorageAssignment",
          entityId: assignment.id,
          beforeData: { locationId: previousLocationId },
          afterData: { locationId: toLocation.id, code: toLocation.code },
        },
      });

      return { assignment, movement };
    });
  }
}

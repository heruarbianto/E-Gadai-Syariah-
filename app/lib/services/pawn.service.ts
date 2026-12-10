import { prisma } from "@/app/lib/prisma";
import {
  ApplicationStatus,
  ItemCategory,
  ItemCondition,
  ItemPhotoType,
  VerificationStatus,
  DocumentType,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { generateDocNumber } from "@/app/lib/sequence";
import { transitionApplicationStatus } from "@/app/lib/state-machine";
import { dec } from "@/app/lib/money";

const REQUIRED_PHOTO_TYPES: ItemPhotoType[] = [
  ItemPhotoType.FRONT,
  ItemPhotoType.BACK,
  ItemPhotoType.LEFT,
  ItemPhotoType.RIGHT,
];

export class PawnService {
  /**
   * Point 07: Create Pawn Application (DRAFT)
   */
  static async createApplication(data: {
    customerId: string;
    branchId: string;
    requestedDurationDays: number;
    notes?: string;
  }) {
    if (data.requestedDurationDays < 7 || data.requestedDurationDays > 365) {
      throw new Error("Durasi gadai harus antara 7 hingga 365 hari");
    }

    return prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findUnique({
        where: { id: data.branchId },
        select: { id: true, isActive: true },
      });

      if (!branch || !branch.isActive) {
        throw new Error("Cabang tidak ditemukan atau tidak aktif");
      }

      const applicationNumber = generateDocNumber("APP");

      const application = await tx.pawnApplication.create({
        data: {
          applicationNumber,
          customerId: data.customerId,
          branchId: data.branchId,
          requestedDurationDays: data.requestedDurationDays,
          notes: data.notes ?? null,
          status: ApplicationStatus.DRAFT,
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: application.id,
          fromStatus: null,
          toStatus: ApplicationStatus.DRAFT,
          changedById: data.customerId,
          notes: "Pengajuan dibuat sebagai draft",
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.customerId,
          action: AuditAction.CREATE,
          entityType: "PawnApplication",
          entityId: application.id,
          afterData: {
            applicationNumber: application.applicationNumber,
            branchId: application.branchId,
            requestedDurationDays: application.requestedDurationDays,
            status: application.status,
          },
        },
      });

      return application;
    });
  }

  static async getApplicationById(id: string) {
    return prisma.pawnApplication.findUnique({
      where: { id },
      include: {
        customer: {
          select: {
            id: true,
            email: true,
            phone: true,
            status: true,
            profile: true,
            bankAccounts: true,
          },
        },
        branch: true,
        item: {
          include: {
            photos: { orderBy: { uploadedAt: "asc" } },
            valuations: {
              orderBy: { createdAt: "desc" },
              include: {
                appraiser: { select: { id: true, email: true, profile: { select: { fullName: true } } } },
              },
            },
            storageAssignment: { include: { location: true } },
            storageMovements: {
              orderBy: { createdAt: "desc" },
              include: { location: true },
            },
            inspections: {
              include: { photos: true },
              orderBy: { inspectedAt: "desc" },
            },
            handover: true,
            release: true,
            auctionItem: {
              include: {
                auction: true,
                settlement: true,
              },
            },
          },
        },
        valuations: { orderBy: { createdAt: "desc" } },
        approvals: { orderBy: { createdAt: "desc" } },
        feeSnapshots: { orderBy: { createdAt: "desc" } },
        agreement: {
          include: {
            templateVersion: true,
            signatures: true,
            fees: { include: { feeSnapshot: true } },
          },
        },
        disbursement: { include: { cashTransaction: true } },
        payments: { orderBy: { createdAt: "desc" } },
        deadlines: { orderBy: { dueAt: "asc" } },
        statusHistories: { orderBy: { createdAt: "asc" } },
        handover: true,
        settlement: true,
      },
    });
  }

  static async getApplicationsByCustomer(
    customerId: string,
    status?: ApplicationStatus
  ) {
    return prisma.pawnApplication.findMany({
      where: {
        customerId,
        ...(status ? { status } : {}),
      },
      include: {
        branch: { select: { id: true, name: true, code: true } },
        item: { include: { photos: true } },
        approvals: { orderBy: { createdAt: "desc" }, take: 1 },
        agreement: true,
        settlement: true,
        deadlines: { where: { completedAt: null } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  static async getApplicationsByBranch(
    branchIds?: string[],
    status?: ApplicationStatus
  ) {
    return prisma.pawnApplication.findMany({
      where: {
        ...(branchIds ? { branchId: { in: branchIds } } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        customer: {
          select: {
            id: true,
            email: true,
            phone: true,
            profile: { select: { fullName: true, nik: true } },
          },
        },
        branch: { select: { id: true, name: true, code: true } },
        item: { include: { photos: true, storageAssignment: { include: { location: true } } } },
        valuations: { orderBy: { createdAt: "desc" }, take: 1 },
        approvals: { orderBy: { createdAt: "desc" }, take: 1 },
        agreement: { include: { signatures: true } },
        disbursement: true,
        settlement: true,
        deadlines: { where: { completedAt: null } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Point 08: Add or update PawnItem on DRAFT / NEED_REVISION application
   */
  static async addItem(data: {
    applicationId: string;
    actorId: string;
    category: ItemCategory;
    name: string;
    brand?: string;
    model?: string;
    serialNumber?: string;
    imei?: string;
    year?: number;
    condition?: ItemCondition;
    conditionDescription?: string;
    estimatedMarketValue?: number | string;
  }) {
    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: { item: true },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (
        application.status !== ApplicationStatus.DRAFT &&
        application.status !== ApplicationStatus.NEED_REVISION
      ) {
        throw new Error(
          `Barang hanya dapat diubah pada status DRAFT atau NEED_REVISION (status saat ini: ${application.status})`
        );
      }

      if (application.item) {
        const updated = await tx.pawnItem.update({
          where: { id: application.item.id },
          data: {
            category: data.category,
            name: data.name,
            brand: data.brand ?? null,
            model: data.model ?? null,
            serialNumber: data.serialNumber ?? null,
            imei: data.imei ?? null,
            year: data.year ?? null,
            condition: data.condition ?? null,
            conditionDescription: data.conditionDescription ?? null,
            estimatedMarketValue:
              data.estimatedMarketValue !== undefined
                ? dec(data.estimatedMarketValue)
                : application.item.estimatedMarketValue,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: data.actorId,
            action: AuditAction.UPDATE,
            entityType: "PawnItem",
            entityId: updated.id,
            afterData: {
              name: updated.name,
              category: updated.category,
            },
          },
        });

        return updated;
      }

      const itemCode = generateDocNumber("ITM");
      const item = await tx.pawnItem.create({
        data: {
          applicationId: data.applicationId,
          itemCode,
          category: data.category,
          name: data.name,
          brand: data.brand ?? null,
          model: data.model ?? null,
          serialNumber: data.serialNumber ?? null,
          imei: data.imei ?? null,
          year: data.year ?? null,
          condition: data.condition ?? null,
          conditionDescription: data.conditionDescription ?? null,
          estimatedMarketValue:
            data.estimatedMarketValue !== undefined
              ? dec(data.estimatedMarketValue)
              : null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          action: AuditAction.CREATE,
          entityType: "PawnItem",
          entityId: item.id,
          afterData: {
            itemCode: item.itemCode,
            name: item.name,
            category: item.category,
          },
        },
      });

      return item;
    });
  }

  /**
   * Point 09: Upload PawnItemPhoto (with parent status validation & SHA-256 hash)
   */
  static async addPhoto(data: {
    itemId: string;
    actorId: string;
    type: ItemPhotoType;
    fileUrl: string;
    fileHash?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const item = await tx.pawnItem.findUnique({
        where: { id: data.itemId },
        include: { application: true },
      });

      if (!item) {
        throw new Error("Barang jaminan tidak ditemukan");
      }

      if (
        item.application.status !== ApplicationStatus.DRAFT &&
        item.application.status !== ApplicationStatus.NEED_REVISION
      ) {
        throw new Error(
          `Foto barang hanya dapat ditambahkan saat status DRAFT atau NEED_REVISION`
        );
      }

      const photo = await tx.pawnItemPhoto.create({
        data: {
          itemId: data.itemId,
          type: data.type,
          fileUrl: data.fileUrl,
          fileHash: data.fileHash ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          action: AuditAction.CREATE,
          entityType: "PawnItemPhoto",
          entityId: photo.id,
          afterData: {
            itemId: data.itemId,
            type: photo.type,
            fileHash: photo.fileHash,
          },
        },
      });

      return photo;
    });
  }

  /**
   * Point 10: Submit Pawn Application (DRAFT / NEED_REVISION -> SUBMITTED)
   * Validates: Profile complete, KYC verified (KTP + SELFIE_WITH_KTP),
   * PawnItem present, and min 4 distinct photo angles (FRONT, BACK, LEFT, RIGHT).
   */
  static async submitApplication(applicationId: string, customerId: string) {
    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: applicationId },
        include: {
          item: { include: { photos: true } },
          customer: {
            include: {
              profile: true,
              identityDocuments: {
                where: { verificationStatus: VerificationStatus.VERIFIED },
              },
            },
          },
        },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.customerId !== customerId) {
        throw new Error("Anda tidak berhak mengirim pengajuan ini");
      }

      if (
        application.status !== ApplicationStatus.DRAFT &&
        application.status !== ApplicationStatus.NEED_REVISION
      ) {
        throw new Error(
          `Pengajuan hanya dapat dikirim dari status DRAFT atau NEED_REVISION (status saat ini: ${application.status})`
        );
      }

      if (!application.customer.profile?.isComplete) {
        throw new Error("Profil nasabah belum lengkap. Lengkapi profil terlebih dahulu.");
      }

      const hasVerifiedKtp = application.customer.identityDocuments.some(
        (d) => d.type === DocumentType.KTP
      );
      const hasVerifiedSelfie = application.customer.identityDocuments.some(
        (d) => d.type === DocumentType.SELFIE_WITH_KTP
      );
      if (!hasVerifiedKtp || !hasVerifiedSelfie) {
        throw new Error(
          "Verifikasi KYC (KTP dan Selfie dengan KTP) harus disetujui sebelum mengajukan gadai."
        );
      }

      if (!application.item) {
        throw new Error("Pengajuan harus memiliki minimal satu data barang jaminan");
      }

      const uploadedTypes = new Set(application.item.photos.map((p) => p.type));
      const missingTypes = REQUIRED_PHOTO_TYPES.filter((t) => !uploadedTypes.has(t));
      if (missingTypes.length > 0) {
        throw new Error(
          `Foto barang wajib melengkapi sisi: ${missingTypes.join(", ")}`
        );
      }

      const updated = await transitionApplicationStatus(tx, {
        applicationId,
        fromStatus: application.status,
        toStatus: ApplicationStatus.SUBMITTED,
        changedById: customerId,
        notes:
          application.status === ApplicationStatus.NEED_REVISION
            ? "Pengajuan dikirim ulang setelah revisi"
            : "Pengajuan dikirim oleh nasabah",
        extraData: {
          submittedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: customerId,
          action: AuditAction.UPDATE,
          entityType: "PawnApplication",
          entityId: applicationId,
          beforeData: { status: application.status },
          afterData: { status: ApplicationStatus.SUBMITTED },
        },
      });

      await tx.notification.create({
        data: {
          userId: customerId,
          type: NotificationType.APPLICATION,
          channel: NotificationChannel.IN_APP,
          title: "Pengajuan Gadai Terkirim",
          message: `Pengajuan ${application.applicationNumber} berhasil dikirim dan menunggu peninjauan petugas.`,
          relatedEntityType: "PawnApplication",
          relatedEntityId: applicationId,
        },
      });

      return updated;
    });
  }

  /**
   * Point 11: Staff/Admin starts review (SUBMITTED -> UNDER_REVIEW)
   */
  static async startReview(
    applicationId: string,
    reviewerId: string,
    notes?: string
  ) {
    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: applicationId },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.status !== ApplicationStatus.SUBMITTED) {
        throw new Error(
          `Peninjauan hanya dapat dimulai dari status SUBMITTED (status saat ini: ${application.status})`
        );
      }

      const updated = await transitionApplicationStatus(tx, {
        applicationId,
        fromStatus: application.status,
        toStatus: ApplicationStatus.UNDER_REVIEW,
        changedById: reviewerId,
        notes: notes || "Peninjauan pengajuan dimulai oleh petugas",
      });

      await tx.auditLog.create({
        data: {
          actorId: reviewerId,
          action: AuditAction.UPDATE,
          entityType: "PawnApplication",
          entityId: applicationId,
          beforeData: { status: application.status },
          afterData: { status: ApplicationStatus.UNDER_REVIEW },
        },
      });

      await tx.notification.create({
        data: {
          userId: application.customerId,
          type: NotificationType.APPLICATION,
          channel: NotificationChannel.IN_APP,
          title: "Pengajuan Sedang Ditinjau",
          message: `Pengajuan ${application.applicationNumber} sedang ditinjau oleh tim kami untuk proses taksiran barang.`,
          relatedEntityType: "PawnApplication",
          relatedEntityId: applicationId,
        },
      });

      return updated;
    });
  }
}

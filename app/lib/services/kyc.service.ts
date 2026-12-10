import { prisma } from "@/app/lib/prisma";
import {
  DocumentType,
  VerificationStatus,
  UserStatus,
  AuditAction,
  NotificationType,
  NotificationChannel,
  FileOwnerType,
} from "@/generated/prisma/enums";

export class KycService {
  /**
   * Point 04: KYC Upload
   * Store IdentityDocument + FileAsset + AuditLog inside a transaction.
   */
  static async submitIdentityDocument(data: {
    userId: string;
    type: DocumentType;
    documentNumber?: string;
    fileUrl: string;
    fileHash: string;
    originalName?: string;
    mimeType?: string;
    sizeBytes?: number;
    expiresAt?: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      const existingActive = await tx.identityDocument.findFirst({
        where: {
          userId: data.userId,
          type: data.type,
          verificationStatus: {
            in: [VerificationStatus.PENDING, VerificationStatus.VERIFIED],
          },
        },
      });

      if (existingActive) {
        throw new Error(
          `Dokumen ${data.type} sudah diunggah dengan status ${existingActive.verificationStatus}`
        );
      }

      const document = await tx.identityDocument.create({
        data: {
          userId: data.userId,
          type: data.type,
          documentNumber: data.documentNumber ?? null,
          fileUrl: data.fileUrl,
          fileHash: data.fileHash,
          expiresAt: data.expiresAt ?? null,
          verificationStatus: VerificationStatus.PENDING,
        },
      });

      if (data.originalName && data.mimeType && data.sizeBytes !== undefined) {
        await tx.fileAsset.create({
          data: {
            ownerType: FileOwnerType.USER,
            ownerId: data.userId,
            originalName: data.originalName,
            storageKey: data.fileUrl,
            mimeType: data.mimeType,
            sizeBytes: BigInt(data.sizeBytes),
            sha256: data.fileHash,
            isPrivate: true,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: data.userId,
          action: AuditAction.CREATE,
          entityType: "IdentityDocument",
          entityId: document.id,
          afterData: {
            type: document.type,
            verificationStatus: document.verificationStatus,
            fileHash: document.fileHash,
          },
        },
      });

      return document;
    });
  }

  static async getUserDocuments(userId: string) {
    return prisma.identityDocument.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Point 05: KYC Verification
   * Atomic verification: updates IdentityDocument, activates User to ACTIVE when both
   * KTP & SELFIE_WITH_KTP are VERIFIED, writes AuditLog and Notification.
   */
  static async verifyIdentityDocument(data: {
    documentId: string;
    verifiedById: string;
    status: "VERIFIED" | "REJECTED";
    rejectionReason?: string;
  }) {
    if (data.status === "REJECTED" && !data.rejectionReason?.trim()) {
      throw new Error("Alasan penolakan wajib diisi saat menolak dokumen KYC");
    }

    return prisma.$transaction(async (tx) => {
      const existingDoc = await tx.identityDocument.findUnique({
        where: { id: data.documentId },
        include: {
          user: {
            select: { id: true, status: true },
          },
        },
      });

      if (!existingDoc) {
        throw new Error("Dokumen KYC tidak ditemukan");
      }

      if (existingDoc.verificationStatus !== VerificationStatus.PENDING) {
        throw new Error(
          `Dokumen sudah diproses dengan status ${existingDoc.verificationStatus}`
        );
      }

      const now = new Date();
      const targetStatus =
        data.status === "VERIFIED"
          ? VerificationStatus.VERIFIED
          : VerificationStatus.REJECTED;

      const updatedDoc = await tx.identityDocument.update({
        where: { id: data.documentId },
        data: {
          verificationStatus: targetStatus,
          verifiedById: data.verifiedById,
          verifiedAt: targetStatus === VerificationStatus.VERIFIED ? now : null,
          rejectionReason:
            targetStatus === VerificationStatus.REJECTED
              ? data.rejectionReason!.trim()
              : null,
        },
      });

      let userActivated = false;

      if (targetStatus === VerificationStatus.VERIFIED) {
        const allUserDocs = await tx.identityDocument.findMany({
          where: { userId: existingDoc.userId },
          select: { type: true, verificationStatus: true },
        });

        const ktpVerified = allUserDocs.some(
          (d) =>
            d.type === DocumentType.KTP &&
            d.verificationStatus === VerificationStatus.VERIFIED
        );
        const selfieVerified = allUserDocs.some(
          (d) =>
            d.type === DocumentType.SELFIE_WITH_KTP &&
            d.verificationStatus === VerificationStatus.VERIFIED
        );

        if (ktpVerified && selfieVerified && existingDoc.user.status === UserStatus.PENDING) {
          await tx.user.update({
            where: { id: existingDoc.userId },
            data: { status: UserStatus.ACTIVE },
          });
          userActivated = true;

          await tx.auditLog.create({
            data: {
              actorId: data.verifiedById,
              action: AuditAction.UPDATE,
              entityType: "User",
              entityId: existingDoc.userId,
              beforeData: { status: existingDoc.user.status },
              afterData: { status: UserStatus.ACTIVE, reason: "KYC complete" },
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: data.verifiedById,
          action:
            targetStatus === VerificationStatus.VERIFIED
              ? AuditAction.VERIFY
              : AuditAction.REJECT,
          entityType: "IdentityDocument",
          entityId: updatedDoc.id,
          beforeData: {
            verificationStatus: existingDoc.verificationStatus,
          },
          afterData: {
            verificationStatus: updatedDoc.verificationStatus,
            rejectionReason: updatedDoc.rejectionReason,
            userActivated,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: existingDoc.userId,
          type:
            targetStatus === VerificationStatus.VERIFIED
              ? NotificationType.DOCUMENT
              : NotificationType.REJECTION,
          channel: NotificationChannel.IN_APP,
          title:
            targetStatus === VerificationStatus.VERIFIED
              ? userActivated
                ? "Verifikasi KYC Selesai & Akun Aktif"
                : "Dokumen KYC Disetujui"
              : "Dokumen KYC Ditolak",
          message:
            targetStatus === VerificationStatus.VERIFIED
              ? userActivated
                ? "Seluruh dokumen KYC Anda telah diverifikasi. Akun Anda kini AKTIF dan dapat mengajukan gadai."
                : `Dokumen ${existingDoc.type} Anda telah diverifikasi.`
              : `Dokumen ${existingDoc.type} Anda ditolak: ${data.rejectionReason!.trim()}. Silakan unggah ulang dokumen yang jelas.`,
          relatedEntityType: "IdentityDocument",
          relatedEntityId: updatedDoc.id,
        },
      });

      return { document: updatedDoc, userActivated };
    });
  }

  /**
   * Batch verify/reject all PENDING KYC documents for a user (used by Admin KYC Review).
   */
  static async reviewUserKyc(data: {
    userId: string;
    verifiedById: string;
    action: "VERIFY" | "REJECT";
    rejectionReason?: string;
  }) {
    if (data.action === "REJECT" && !data.rejectionReason?.trim()) {
      throw new Error("Alasan penolakan wajib diisi");
    }

    return prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findUnique({
        where: { id: data.userId },
        select: { id: true, status: true },
      });

      if (!targetUser) {
        throw new Error("Pengguna tidak ditemukan");
      }

      const docs = await tx.identityDocument.findMany({
        where: {
          userId: data.userId,
          type: { in: [DocumentType.KTP, DocumentType.SELFIE_WITH_KTP] },
        },
      });

      if (docs.length === 0) {
        throw new Error("Tidak ada dokumen KYC yang ditemukan untuk pengguna ini");
      }

      const now = new Date();
      const targetStatus =
        data.action === "VERIFY"
          ? VerificationStatus.VERIFIED
          : VerificationStatus.REJECTED;

      await tx.identityDocument.updateMany({
        where: {
          userId: data.userId,
          type: { in: [DocumentType.KTP, DocumentType.SELFIE_WITH_KTP] },
        },
        data: {
          verificationStatus: targetStatus,
          verifiedById: data.verifiedById,
          verifiedAt: data.action === "VERIFY" ? now : null,
          rejectionReason:
            data.action === "REJECT" ? data.rejectionReason!.trim() : null,
        },
      });

      let newUserStatus = targetUser.status;
      if (data.action === "VERIFY" && targetUser.status === UserStatus.PENDING) {
        const hasKtp = docs.some((d) => d.type === DocumentType.KTP);
        const hasSelfie = docs.some((d) => d.type === DocumentType.SELFIE_WITH_KTP);
        if (hasKtp && hasSelfie) {
          await tx.user.update({
            where: { id: data.userId },
            data: { status: UserStatus.ACTIVE },
          });
          newUserStatus = UserStatus.ACTIVE;
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: data.verifiedById,
          action: data.action === "VERIFY" ? AuditAction.VERIFY : AuditAction.REJECT,
          entityType: "User",
          entityId: data.userId,
          beforeData: { status: targetUser.status },
          afterData: {
            status: newUserStatus,
            kycAction: data.action,
            rejectionReason: data.rejectionReason ?? null,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: data.userId,
          type:
            data.action === "VERIFY"
              ? NotificationType.DOCUMENT
              : NotificationType.REJECTION,
          channel: NotificationChannel.IN_APP,
          title:
            data.action === "VERIFY"
              ? "Verifikasi KYC Disetujui"
              : "Verifikasi KYC Ditolak",
          message:
            data.action === "VERIFY"
              ? "Identitas KYC Anda telah diverifikasi oleh admin. Akun Anda sekarang aktif dan dapat mengajukan gadai."
              : `Verifikasi KYC Anda ditolak: ${data.rejectionReason!.trim()}. Silakan unggah ulang dokumen KTP dan selfie.`,
          relatedEntityType: "User",
          relatedEntityId: data.userId,
        },
      });

      return { userId: data.userId, userStatus: newUserStatus, kycStatus: targetStatus };
    });
  }

  static async checkKycComplete(userId: string): Promise<boolean> {
    const docs = await prisma.identityDocument.findMany({
      where: {
        userId,
        verificationStatus: VerificationStatus.VERIFIED,
      },
      select: { type: true },
    });

    const hasKtp = docs.some((d) => d.type === DocumentType.KTP);
    const hasSelfie = docs.some((d) => d.type === DocumentType.SELFIE_WITH_KTP);

    return hasKtp && hasSelfie;
  }
}

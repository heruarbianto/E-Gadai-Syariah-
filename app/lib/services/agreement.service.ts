import crypto from "crypto";
import { addDays } from "date-fns";
import { prisma } from "@/app/lib/prisma";
import {
  ApplicationStatus,
  AgreementStatus,
  ApprovalDecision,
  ContractPartyType,
  SignatureType,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { add, dec } from "@/app/lib/money";
import { generateDocNumber } from "@/app/lib/sequence";
import { transitionApplicationStatus } from "@/app/lib/state-machine";

function renderTemplate(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? "-");
}

export class AgreementService {
  /**
   * Points 20, 50, 51, 58:
   * Create Agreement STRICTLY from server-side ApplicationApproval & FeeSnapshots
   * using active AgreementTemplateVersion. Never trusts frontend monetary amounts!
   */
  static async createAgreement(data: {
    applicationId: string;
    actorId: string;
    templateVersionId?: string;
    startDate?: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      const application = await tx.pawnApplication.findUnique({
        where: { id: data.applicationId },
        include: {
          branch: { include: { company: true } },
          customer: { include: { profile: true } },
          item: true,
          handover: true,
          agreement: true,
          approvals: {
            where: { decision: ApprovalDecision.APPROVED },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          feeSnapshots: {
            orderBy: { createdAt: "asc" },
          },
        },
      });

      if (!application) {
        throw new Error("Pengajuan gadai tidak ditemukan");
      }

      if (application.status !== ApplicationStatus.ITEM_RECEIVED) {
        throw new Error(
          `Akad hanya dapat dibuat setelah barang diterima (status saat ini: ${application.status})`
        );
      }

      if (application.agreement) {
        throw new Error("Akad untuk pengajuan ini sudah dibuat");
      }

      if (
        !application.handover ||
        !application.handover.operatorConfirmed ||
        !application.handover.customerConfirmed
      ) {
        throw new Error(
          "Serah terima barang harus dikonfirmasi oleh petugas dan nasabah terlebih dahulu"
        );
      }

      const approval = application.approvals[0];
      if (!approval || !approval.approvedQardh) {
        throw new Error("Data persetujuan (ApplicationApproval) tidak ditemukan");
      }

      // Resolve active AgreementTemplateVersion
      const templateVersion = data.templateVersionId
        ? await tx.agreementTemplateVersion.findUnique({
            where: { id: data.templateVersionId },
            include: { template: true },
          })
        : await tx.agreementTemplateVersion.findFirst({
            where: {
              isActive: true,
              template: {
                companyId: application.branch.companyId,
                isActive: true,
              },
            },
            include: { template: true },
            orderBy: { createdAt: "desc" },
          });

      if (!templateVersion || !templateVersion.isActive) {
        throw new Error("Template akad aktif tidak ditemukan");
      }

      // Compute amounts strictly from database approval & fee snapshots
      const qardhAmount = dec(approval.approvedQardh);
      const ujrahAmount = dec(approval.estimatedUjrah);
      const administrativeFee = dec(approval.administrativeFee);
      const totalRepaymentAmount = add(add(qardhAmount, ujrahAmount), administrativeFee);

      const startDate = data.startDate ?? new Date();
      const maturityDate = addDays(startDate, application.requestedDurationDays);
      const agreementNumber = generateDocNumber("AKD", startDate);

      const renderedContent = renderTemplate(templateVersion.content, {
        agreementNumber,
        applicationNumber: application.applicationNumber,
        startDate: startDate.toLocaleDateString("id-ID"),
        maturityDate: maturityDate.toLocaleDateString("id-ID"),
        durationDays: String(application.requestedDurationDays),
        branchName: application.branch.name,
        companyName: application.branch.company.name,
        companyAddress: application.branch.address ?? application.branch.company.address ?? "-",
        customerName: application.customer.profile?.fullName ?? application.customer.email,
        customerNik: application.customer.profile?.nik ?? "-",
        customerAddress: application.customer.profile?.address ?? "-",
        customerPhone: application.customer.phone,
        itemName: application.item?.name ?? "-",
        itemCategory: application.item?.category ?? "-",
        itemCode: application.item?.itemCode ?? "-",
        itemBrand: application.item?.brand ?? "-",
        itemModel: application.item?.model ?? "-",
        itemSerial: application.item?.serialNumber ?? application.item?.imei ?? "-",
        itemCondition: application.item?.condition ?? "-",
        qardhAmount: Number(qardhAmount.toFixed(0)).toLocaleString("id-ID"),
        ujrahAmount: Number(ujrahAmount.toFixed(0)).toLocaleString("id-ID"),
        administrativeFee: Number(administrativeFee.toFixed(0)).toLocaleString("id-ID"),
        totalRepaymentAmount: Number(totalRepaymentAmount.toFixed(0)).toLocaleString("id-ID"),
      });

      const renderedContentHash = crypto
        .createHash("sha256")
        .update(renderedContent, "utf8")
        .digest("hex");

      const agreement = await tx.agreement.create({
        data: {
          agreementNumber,
          applicationId: data.applicationId,
          branchId: application.branchId,
          templateVersionId: templateVersion.id,
          contractVersion: templateVersion.version,
          qardhAmount,
          ujrahAmount,
          administrativeFee,
          totalRepaymentAmount,
          startDate,
          maturityDate,
          status: AgreementStatus.GENERATED,
          generatedAt: new Date(),
          renderedContentHash,
          documentHash: renderedContentHash,
          fees:
            application.feeSnapshots.length > 0
              ? {
                  create: application.feeSnapshots.map((snap) => ({
                    feeRuleId: snap.feeRuleId,
                    feeSnapshotId: snap.id,
                    type: snap.type,
                    name: snap.name,
                    amount: snap.calculatedAmount,
                  })),
                }
              : undefined,
        },
        include: {
          fees: true,
          templateVersion: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          action: AuditAction.CREATE,
          entityType: "Agreement",
          entityId: agreement.id,
          afterData: {
            agreementNumber: agreement.agreementNumber,
            contractVersion: agreement.contractVersion,
            qardhAmount: qardhAmount.toFixed(2),
            ujrahAmount: ujrahAmount.toFixed(2),
            administrativeFee: administrativeFee.toFixed(2),
            totalRepaymentAmount: totalRepaymentAmount.toFixed(2),
            renderedContentHash,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: application.customerId,
          type: NotificationType.DOCUMENT,
          channel: NotificationChannel.IN_APP,
          title: "Dokumen Akad Siap Ditandatangani",
          message: `Akad ${agreement.agreementNumber} telah diterbitkan. Silakan periksa dan tandatangani akad agar pencairan dana dapat diproses.`,
          relatedEntityType: "Agreement",
          relatedEntityId: agreement.id,
        },
      });

      return { agreement, renderedContent };
    });
  }

  /**
   * Point 58: Mark Agreement as printed & return printable rendered content
   */
  static async getPrintableAgreement(agreementId: string, actorId?: string) {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      include: {
        application: {
          include: {
            branch: { include: { company: true } },
            customer: { include: { profile: true } },
            item: true,
          },
        },
        templateVersion: true,
        signatures: true,
        fees: true,
      },
    });

    if (!agreement) {
      throw new Error("Akad tidak ditemukan");
    }

    const renderedContent = agreement.templateVersion
      ? renderTemplate(agreement.templateVersion.content, {
          agreementNumber: agreement.agreementNumber,
          applicationNumber: agreement.application.applicationNumber,
          startDate: agreement.startDate.toLocaleDateString("id-ID"),
          maturityDate: agreement.maturityDate.toLocaleDateString("id-ID"),
          durationDays: String(agreement.application.requestedDurationDays),
          branchName: agreement.application.branch.name,
          companyName: agreement.application.branch.company.name,
          companyAddress:
            agreement.application.branch.address ??
            agreement.application.branch.company.address ??
            "-",
          customerName:
            agreement.application.customer.profile?.fullName ??
            agreement.application.customer.email,
          customerNik: agreement.application.customer.profile?.nik ?? "-",
          customerAddress: agreement.application.customer.profile?.address ?? "-",
          customerPhone: agreement.application.customer.phone,
          itemName: agreement.application.item?.name ?? "-",
          itemCategory: agreement.application.item?.category ?? "-",
          itemCode: agreement.application.item?.itemCode ?? "-",
          itemBrand: agreement.application.item?.brand ?? "-",
          itemModel: agreement.application.item?.model ?? "-",
          itemSerial:
            agreement.application.item?.serialNumber ??
            agreement.application.item?.imei ??
            "-",
          itemCondition: agreement.application.item?.condition ?? "-",
          qardhAmount: Number(agreement.qardhAmount.toFixed(0)).toLocaleString("id-ID"),
          ujrahAmount: Number(agreement.ujrahAmount.toFixed(0)).toLocaleString("id-ID"),
          administrativeFee: Number(agreement.administrativeFee.toFixed(0)).toLocaleString("id-ID"),
          totalRepaymentAmount: Number(
            agreement.totalRepaymentAmount.toFixed(0)
          ).toLocaleString("id-ID"),
        })
      : "";

    if (actorId && agreement.status === AgreementStatus.GENERATED) {
      await prisma.$transaction(async (tx) => {
        await tx.agreement.update({
          where: { id: agreement.id },
          data: { status: AgreementStatus.PRINTED, printedAt: new Date() },
        });
        await tx.auditLog.create({
          data: {
            actorId,
            action: AuditAction.PRINT,
            entityType: "Agreement",
            entityId: agreement.id,
          },
        });
      });
    }

    return { agreement, renderedContent };
  }

  /**
   * Point 21 & Sec 6 Transaction Boundary (Agreement Signing):
   * Records signature for CUSTOMER or COMPANY. When both parties have signed,
   * sets Agreement.status = SIGNED and transitions PawnApplication -> AGREEMENT_SIGNED.
   */
  static async signAgreement(data: {
    agreementId: string;
    partyType: ContractPartyType;
    signerName: string;
    signerUserId: string;
    signatureType: SignatureType;
    signatureImageUrl?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const agreement = await tx.agreement.findUnique({
        where: { id: data.agreementId },
        include: {
          application: true,
          signatures: true,
        },
      });

      if (!agreement) {
        throw new Error("Akad tidak ditemukan");
      }

      if (
        agreement.status !== AgreementStatus.GENERATED &&
        agreement.status !== AgreementStatus.PRINTED
      ) {
        throw new Error(
          `Akad tidak dapat ditandatangani pada status ${agreement.status}`
        );
      }

      if (
        data.partyType === ContractPartyType.CUSTOMER &&
        agreement.application.customerId !== data.signerUserId
      ) {
        throw new Error("Hanya nasabah pemilik akad yang dapat menandatangani sebagai CUSTOMER");
      }

      const alreadySigned = agreement.signatures.some(
        (s) => s.partyType === data.partyType
      );
      if (alreadySigned) {
        throw new Error(`Pihak ${data.partyType} sudah menandatangani akad ini`);
      }

      const signature = await tx.agreementSignature.create({
        data: {
          agreementId: data.agreementId,
          partyType: data.partyType,
          signerName: data.signerName,
          signerUserId: data.signerUserId,
          signatureType: data.signatureType,
          signatureImageUrl: data.signatureImageUrl ?? null,
          signedAt: new Date(),
          ipAddress: data.ipAddress ?? null,
          userAgent: data.userAgent ?? null,
        },
      });

      const allParties = new Set([
        ...agreement.signatures.map((s) => s.partyType),
        data.partyType,
      ]);
      const bothSigned =
        allParties.has(ContractPartyType.CUSTOMER) &&
        allParties.has(ContractPartyType.COMPANY);

      let updatedAgreement = agreement;

      if (bothSigned) {
        updatedAgreement = await tx.agreement.update({
          where: { id: data.agreementId },
          data: {
            status: AgreementStatus.SIGNED,
            signedAt: new Date(),
          },
          include: {
            application: true,
            signatures: true,
          },
        });

        await transitionApplicationStatus(tx, {
          applicationId: agreement.applicationId,
          fromStatus: agreement.application.status,
          toStatus: ApplicationStatus.AGREEMENT_SIGNED,
          changedById: data.signerUserId,
          notes: "Akad telah ditandatangani oleh pihak perusahaan dan nasabah",
        });

        await tx.notification.create({
          data: {
            userId: agreement.application.customerId,
            type: NotificationType.DOCUMENT,
            channel: NotificationChannel.IN_APP,
            title: "Akad Resmi Ditandatangani",
            message: `Akad ${agreement.agreementNumber} telah lengkap ditandatangani kedua belah pihak dan siap untuk pencairan dana.`,
            relatedEntityType: "Agreement",
            relatedEntityId: agreement.id,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: data.signerUserId,
          action: AuditAction.SIGN,
          entityType: "Agreement",
          entityId: agreement.id,
          afterData: {
            partyType: data.partyType,
            signerName: data.signerName,
            bothSigned,
            agreementStatus: bothSigned ? AgreementStatus.SIGNED : agreement.status,
          },
          ipAddress: data.ipAddress ?? null,
          userAgent: data.userAgent ?? null,
        },
      });

      return { signature, agreement: updatedAgreement, fullySigned: bothSigned };
    });
  }

  static async getAgreementByApplication(applicationId: string) {
    return prisma.agreement.findUnique({
      where: { applicationId },
      include: {
        templateVersion: true,
        signatures: true,
        fees: { include: { feeSnapshot: true } },
      },
    });
  }
}

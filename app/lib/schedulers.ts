import { prisma } from "@/app/lib/prisma";
import {
  ApplicationStatus,
  AuctionStatus,
  DeadlineType,
  NotificationType,
  NotificationChannel,
  AuditAction,
} from "@/generated/prisma/enums";
import { transitionApplicationStatus } from "@/app/lib/state-machine";
import { AuctionService } from "@/app/lib/services/auction.service";
import { NotificationService } from "@/app/lib/services/notification.service";
import { AccountingService } from "@/app/lib/services/accounting.service";

const GRACE_PERIOD_DAYS = 7;

/**
 * 1. delivery-deadline-checker (AlurProject.docx Sec 7 & Point 57)
 * Finds WAITING_FOR_DELIVERY applications past ARRIVAL deadline ->
 * transitions to EXPIRED + history + notification + audit (idempotent).
 */
export async function runDeliveryDeadlineChecker() {
  const now = new Date();

  const expiredDeadlines = await prisma.deadline.findMany({
    where: {
      type: DeadlineType.ARRIVAL,
      dueAt: { lt: now },
      completedAt: null,
      isExpired: false,
      application: {
        status: ApplicationStatus.WAITING_FOR_DELIVERY,
      },
    },
    include: {
      application: true,
    },
  });

  let expiredCount = 0;

  for (const dl of expiredDeadlines) {
    try {
      await prisma.$transaction(async (tx) => {
        const freshApp = await tx.pawnApplication.findUnique({
          where: { id: dl.applicationId },
        });
        if (!freshApp || freshApp.status !== ApplicationStatus.WAITING_FOR_DELIVERY) {
          return;
        }

        await tx.deadline.update({
          where: { id: dl.id },
          data: { isExpired: true },
        });

        await transitionApplicationStatus(tx, {
          applicationId: dl.applicationId,
          fromStatus: ApplicationStatus.WAITING_FOR_DELIVERY,
          toStatus: ApplicationStatus.EXPIRED,
          changedById: null,
          notes: "Melewati batas waktu pengantaran barang (3 hari)",
        });

        await tx.auditLog.create({
          data: {
            actorId: null,
            action: AuditAction.UPDATE,
            entityType: "PawnApplication",
            entityId: dl.applicationId,
            beforeData: { status: ApplicationStatus.WAITING_FOR_DELIVERY },
            afterData: { status: ApplicationStatus.EXPIRED, reason: "ARRIVAL_DEADLINE_EXPIRED" },
          },
        });

        await tx.notification.create({
          data: {
            userId: freshApp.customerId,
            type: NotificationType.DUE_DATE,
            channel: NotificationChannel.IN_APP,
            title: "Pengajuan Kedaluwarsa",
            message: `Pengajuan ${freshApp.applicationNumber} kedaluwarsa karena melewati batas waktu pengantaran barang 3 hari. Anda dapat membuat pengajuan baru kapan saja.`,
            relatedEntityType: "PawnApplication",
            relatedEntityId: dl.applicationId,
          },
        });
      });

      expiredCount++;
    } catch (error) {
      console.error(`Failed to expire application ${dl.applicationId}:`, error);
    }
  }

  return { checked: expiredDeadlines.length, expired: expiredCount };
}

/**
 * 2. maturity-reminder (AlurProject.docx Sec 7 & Point 33)
 * Sends idempotent H-7, H-3, H-1 reminders ONLY for ACTIVE / PARTIALLY_PAID loans.
 */
export async function runMaturityReminder() {
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const deadlines = await prisma.deadline.findMany({
    where: {
      type: DeadlineType.MATURITY,
      completedAt: null,
      isExpired: false,
      dueAt: { gte: now, lte: in7Days },
      application: {
        status: {
          in: [ApplicationStatus.ACTIVE, ApplicationStatus.PARTIALLY_PAID],
        },
      },
    },
    include: {
      application: {
        include: { settlement: true },
      },
    },
  });

  let remindersSent = 0;

  for (const dl of deadlines) {
    const daysLeft = Math.ceil(
      (dl.dueAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)
    );

    let milestone: "H-1" | "H-3" | "H-7" | null = null;
    if (daysLeft <= 1) milestone = "H-1";
    else if (daysLeft <= 3) milestone = "H-3";
    else if (daysLeft <= 7) milestone = "H-7";

    if (!milestone) continue;

    const title = `Pengingat Jatuh Tempo (${milestone})`;

    const alreadySent = await prisma.notification.findFirst({
      where: {
        userId: dl.application.customerId,
        type: NotificationType.DUE_DATE,
        title,
        relatedEntityId: dl.applicationId,
      },
    });

    if (alreadySent) continue;

    const remaining = dl.application.settlement
      ? Number(dl.application.settlement.remainingAmount.toFixed(0)).toLocaleString("id-ID")
      : "-";

    await prisma.notification.create({
      data: {
        userId: dl.application.customerId,
        type: NotificationType.DUE_DATE,
        channel: NotificationChannel.IN_APP,
        title,
        message: `Pinjaman ${dl.application.applicationNumber} akan jatuh tempo pada ${dl.dueAt.toLocaleDateString("id-ID")} (${daysLeft} hari lagi). Sisa kewajiban: Rp ${remaining}.`,
        relatedEntityType: "PawnApplication",
        relatedEntityId: dl.applicationId,
      },
    });

    remindersSent++;
  }

  return { checked: deadlines.length, remindersSent };
}

/**
 * 3. default-checker (AlurProject.docx Sec 7 & Points 34-35)
 * Identifies ACTIVE / PARTIALLY_PAID loans past maturity + grace period ->
 * transitions to DEFAULTED + Default Notice + AuditLog (NEVER directly auctions,
 * NEVER touches PAID_OFF/COMPLETED, NEVER marks item LOST!).
 */
export async function runDefaultChecker() {
  const now = new Date();
  const cutoff = new Date(now.getTime() - GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);

  const overdueDeadlines = await prisma.deadline.findMany({
    where: {
      type: DeadlineType.MATURITY,
      completedAt: null,
      isExpired: false,
      dueAt: { lt: cutoff },
      application: {
        status: {
          in: [ApplicationStatus.ACTIVE, ApplicationStatus.PARTIALLY_PAID],
        },
      },
    },
    include: {
      application: {
        include: { settlement: true },
      },
    },
  });

  let defaultedCount = 0;

  for (const dl of overdueDeadlines) {
    try {
      await prisma.$transaction(async (tx) => {
        const freshApp = await tx.pawnApplication.findUnique({
          where: { id: dl.applicationId },
        });
        if (
          !freshApp ||
          (freshApp.status !== ApplicationStatus.ACTIVE &&
            freshApp.status !== ApplicationStatus.PARTIALLY_PAID)
        ) {
          return;
        }

        await tx.deadline.update({
          where: { id: dl.id },
          data: { isExpired: true },
        });

        await transitionApplicationStatus(tx, {
          applicationId: dl.applicationId,
          fromStatus: freshApp.status,
          toStatus: ApplicationStatus.DEFAULTED,
          changedById: null,
          notes: `Melewati jatuh tempo dan masa tenggang ${GRACE_PERIOD_DAYS} hari`,
        });

        await tx.auditLog.create({
          data: {
            actorId: null,
            action: AuditAction.UPDATE,
            entityType: "PawnApplication",
            entityId: dl.applicationId,
            beforeData: { status: freshApp.status },
            afterData: {
              status: ApplicationStatus.DEFAULTED,
              gracePeriodDays: GRACE_PERIOD_DAYS,
            },
          },
        });

        await tx.notification.create({
          data: {
            userId: freshApp.customerId,
            type: NotificationType.DUE_DATE,
            channel: NotificationChannel.IN_APP,
            title: "Pemberitahuan Wanprestasi (Default Notice)",
            message: `Pinjaman ${freshApp.applicationNumber} telah melewati tanggal jatuh tempo dan masa tenggang ${GRACE_PERIOD_DAYS} hari. Silakan segera hubungi cabang untuk pelunasan sebelum memasuki tahap penyelesaian/lelang.`,
            relatedEntityType: "PawnApplication",
            relatedEntityId: dl.applicationId,
          },
        });
      });

      defaultedCount++;
    } catch (error) {
      console.error(`Failed to mark application ${dl.applicationId} defaulted:`, error);
    }
  }

  return { checked: overdueDeadlines.length, defaulted: defaultedCount };
}

/**
 * 4. auction-scheduler (AlurProject.docx Sec 7)
 * Opens SCHEDULED auctions at startAt and closes OPEN auctions at endAt via AuctionService.
 */
export async function runAuctionScheduler() {
  const now = new Date();

  const toOpen = await prisma.auction.findMany({
    where: {
      status: AuctionStatus.SCHEDULED,
      startAt: { lte: now },
      endAt: { gt: now },
    },
    select: { id: true },
  });

  let opened = 0;
  for (const a of toOpen) {
    try {
      await AuctionService.openAuction(a.id, null);
      opened++;
    } catch (err) {
      console.error(`Failed to auto-open auction ${a.id}:`, err);
    }
  }

  const toClose = await prisma.auction.findMany({
    where: {
      status: AuctionStatus.OPEN,
      endAt: { lte: now },
    },
    select: { id: true },
  });

  let closed = 0;
  for (const a of toClose) {
    try {
      await AuctionService.closeAuction(a.id, null);
      closed++;
    } catch (err) {
      console.error(`Failed to auto-close auction ${a.id}:`, err);
    }
  }

  return { opened, closed };
}

/**
 * 5. notification-dispatcher (AlurProject.docx Sec 7)
 */
export async function runNotificationDispatcher() {
  return NotificationService.processPendingNotifications(100);
}

/**
 * 6. reconciliation-job (AlurProject.docx Sec 7 & Point 69)
 */
export async function runReconciliationJob() {
  return AccountingService.runReconciliation();
}

export async function runAllSchedulers() {
  const results = {
    deliveryDeadline: await runDeliveryDeadlineChecker(),
    maturityReminder: await runMaturityReminder(),
    defaultChecker: await runDefaultChecker(),
    auctionScheduler: await runAuctionScheduler(),
    notificationDispatcher: await runNotificationDispatcher(),
    reconciliation: await runReconciliationJob(),
    executedAt: new Date().toISOString(),
  };

  return results;
}

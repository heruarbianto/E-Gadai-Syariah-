import { prisma } from "@/app/lib/prisma";
import {
  NotificationType,
  NotificationChannel,
  NotificationStatus,
  UserRole,
} from "@/generated/prisma/enums";

export class NotificationService {
  static async createNotification(data: {
    userId: string;
    type: NotificationType;
    channel?: NotificationChannel;
    title: string;
    message: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
  }) {
    const channel = data.channel ?? NotificationChannel.IN_APP;
    return prisma.notification.create({
      data: {
        userId: data.userId,
        type: data.type,
        channel,
        title: data.title,
        message: data.message,
        relatedEntityType: data.relatedEntityType ?? null,
        relatedEntityId: data.relatedEntityId ?? null,
        status:
          channel === NotificationChannel.IN_APP
            ? NotificationStatus.SENT
            : NotificationStatus.PENDING,
        sentAt: channel === NotificationChannel.IN_APP ? new Date() : null,
      },
    });
  }

  static async createBulkNotification(data: {
    userIds: string[];
    type: NotificationType;
    channel?: NotificationChannel;
    title: string;
    message: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
  }) {
    const uniqueIds = Array.from(new Set(data.userIds));
    if (uniqueIds.length === 0) return { count: 0 };

    const channel = data.channel ?? NotificationChannel.IN_APP;
    const now = new Date();

    return prisma.notification.createMany({
      data: uniqueIds.map((userId) => ({
        userId,
        type: data.type,
        channel,
        title: data.title,
        message: data.message,
        relatedEntityType: data.relatedEntityType ?? null,
        relatedEntityId: data.relatedEntityId ?? null,
        status:
          channel === NotificationChannel.IN_APP
            ? NotificationStatus.SENT
            : NotificationStatus.PENDING,
        sentAt: channel === NotificationChannel.IN_APP ? now : null,
      })),
    });
  }

  static async getUserNotifications(
    userId: string,
    options?: {
      unreadOnly?: boolean;
      limit?: number;
      offset?: number;
    }
  ) {
    const take = Math.min(Math.max(options?.limit ?? 20, 1), 100);
    const skip = Math.max(options?.offset ?? 0, 0);

    return prisma.notification.findMany({
      where: {
        userId,
        ...(options?.unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: "desc" },
      take,
      skip,
    });
  }

  static async getUnreadCount(userId: string) {
    return prisma.notification.count({
      where: { userId, readAt: null },
    });
  }

  static async markAsRead(notificationId: string, userId: string) {
    return prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: {
        status: NotificationStatus.READ,
        readAt: new Date(),
      },
    });
  }

  static async markAllAsRead(userId: string) {
    return prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: {
        status: NotificationStatus.READ,
        readAt: new Date(),
      },
    });
  }

  static async sendNotificationByRole(data: {
    role: UserRole;
    branchId?: string;
    type: NotificationType;
    title: string;
    message: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
  }) {
    const assignments = await prisma.userRoleAssignment.findMany({
      where: {
        role: data.role,
        ...(data.branchId ? { branchId: data.branchId } : {}),
      },
      select: { userId: true },
    });

    const userIds = Array.from(new Set(assignments.map((a) => a.userId)));
    return this.createBulkNotification({
      userIds,
      type: data.type,
      title: data.title,
      message: data.message,
      relatedEntityType: data.relatedEntityType,
      relatedEntityId: data.relatedEntityId,
    });
  }

  /**
   * Point 70: Idempotent dispatcher for pending notifications
   */
  static async processPendingNotifications(limit: number = 100) {
    const pending = await prisma.notification.findMany({
      where: { status: NotificationStatus.PENDING },
      take: limit,
      orderBy: { createdAt: "asc" },
    });

    let dispatched = 0;
    const now = new Date();

    for (const notif of pending) {
      // Atomic conditional update prevents double dispatch across workers
      const res = await prisma.notification.updateMany({
        where: { id: notif.id, status: NotificationStatus.PENDING },
        data: { status: NotificationStatus.SENT, sentAt: now },
      });
      if (res.count > 0) dispatched++;
    }

    return { processed: pending.length, dispatched };
  }
}

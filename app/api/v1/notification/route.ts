import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, hasAnyRole } from "@/app/lib/auth/rbac";
import { NotificationService } from "@/app/lib/services/notification.service";
import { NotificationType, UserRole } from "@/generated/prisma/enums";

const sendByRoleSchema = z.object({
  action: z.literal("send-by-role"),
  role: z.nativeEnum(UserRole),
  branchId: z.string().uuid().optional(),
  type: z.nativeEnum(NotificationType),
  title: z.string().trim().min(2).max(150),
  message: z.string().trim().min(2).max(1000),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const unreadOnly = request.nextUrl.searchParams.get("unreadOnly") === "true";
    const limit = Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 30)));
    const offset = Math.max(0, Number(request.nextUrl.searchParams.get("offset") || 0));

    const [notifications, unreadCount] = await Promise.all([
      NotificationService.getUserNotifications(auth.user.id, {
        unreadOnly,
        limit,
        offset,
      }),
      NotificationService.getUnreadCount(auth.user.id),
    ]);

    return NextResponse.json({ notifications, unreadCount });
  } catch (error) {
    console.error("Get notifications error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat notifikasi" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const body = await request.json();

    if (body?.action === "mark-all-read") {
      await NotificationService.markAllAsRead(auth.user.id);
      return NextResponse.json({ success: true });
    }

    if (typeof body?.notificationId === "string") {
      await NotificationService.markAsRead(body.notificationId, auth.user.id);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "notificationId atau action mark-all-read wajib diisi" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Update notification error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memperbarui status notifikasi" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;

    const body = await request.json();

    if (body?.action === "send-by-role") {
      if (!hasAnyRole(auth.user, [UserRole.ADMIN, UserRole.SUPER_ADMIN])) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Hanya Admin yang dapat mengirim notifikasi massal" }, { status: 403 });
      }
      const parsed = sendByRoleSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }
      const result = await NotificationService.sendNotificationByRole({
        role: parsed.data.role,
        branchId: parsed.data.branchId,
        type: parsed.data.type,
        title: parsed.data.title,
        message: parsed.data.message,
      });
      return NextResponse.json({ result }, { status: 201 });
    }

    if (body?.action === "process-pending") {
      if (!hasAnyRole(auth.user, [UserRole.ADMIN, UserRole.SUPER_ADMIN])) {
        return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
      }
      const result = await NotificationService.processPendingNotifications();
      return NextResponse.json({ result });
    }

    return NextResponse.json({ error: "INVALID_ACTION", message: "Action tidak dikenali" }, { status: 400 });
  } catch (error) {
    console.error("Notification POST error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memproses notifikasi" },
      { status: 500 }
    );
  }
}

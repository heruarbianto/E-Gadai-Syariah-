import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  runAllSchedulers,
  runDeliveryDeadlineChecker,
  runMaturityReminder,
  runDefaultChecker,
  runAuctionScheduler,
  runNotificationDispatcher,
  runReconciliationJob,
} from "@/app/lib/schedulers";
import { requireAuth } from "@/app/lib/auth/rbac";
import { UserRole } from "@/generated/prisma/enums";

function isValidCronSecret(provided: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function authorizeScheduler(request: NextRequest): Promise<boolean> {
  const authHeader = request.headers.get("authorization");
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  if (isValidCronSecret(bearer)) {
    return true;
  }

  // Also allow authenticated SUPER_ADMIN / ADMIN manual trigger
  const auth = await requireAuth(request, {
    roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN],
  });
  return auth.ok;
}

export async function POST(request: NextRequest) {
  try {
    const allowed = await authorizeScheduler(request);
    if (!allowed) {
      return NextResponse.json(
        { error: "UNAUTHORIZED", message: "CRON_SECRET atau otorisasi Admin diperlukan" },
        { status: 401 }
      );
    }

    const job = request.nextUrl.searchParams.get("job") || "all";

    let result: unknown;
    switch (job) {
      case "delivery-deadline":
      case "deadline":
        result = await runDeliveryDeadlineChecker();
        break;
      case "maturity":
        result = await runMaturityReminder();
        break;
      case "default":
        result = await runDefaultChecker();
        break;
      case "auction":
        result = await runAuctionScheduler();
        break;
      case "notification":
        result = await runNotificationDispatcher();
        break;
      case "reconciliation":
        result = await runReconciliationJob();
        break;
      case "all":
      default:
        result = await runAllSchedulers();
        break;
    }

    return NextResponse.json({
      success: true,
      job,
      result,
    });
  } catch (error) {
    console.error("Scheduler error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal menjalankan scheduler" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: "ok",
    jobs: [
      "delivery-deadline",
      "maturity",
      "default",
      "auction",
      "notification",
      "reconciliation",
      "all",
    ],
  });
}

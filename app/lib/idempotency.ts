import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import crypto from "crypto";

const DEFAULT_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STALE_PENDING_MS = 2 * 60 * 1000; // 2 minutes

function isUniqueConstraintError(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002"
  );
}

/**
 * DB-backed atomic idempotency wrapper for money-mutating endpoints.
 * If client supplies `Idempotency-Key` header, concurrent duplicates receive 409
 * and completed retries replay the exact saved response.
 */
export async function withIdempotency(
  request: NextRequest,
  scope: string,
  handler: () => Promise<NextResponse>,
  ttlMs: number = DEFAULT_IDEMPOTENCY_TTL_MS
): Promise<NextResponse> {
  const rawKey = request.headers.get("idempotency-key")?.trim();
  if (!rawKey) {
    return handler();
  }

  const scopedKey = `${scope}:${rawKey}`.slice(0, 190);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  // Clean expired key if present
  await prisma.idempotencyKey
    .deleteMany({
      where: {
        key: scopedKey,
        OR: [
          { expiresAt: { lt: now } },
          {
            status: "PENDING",
            createdAt: { lt: new Date(now.getTime() - STALE_PENDING_MS) },
          },
        ],
      },
    })
    .catch(() => {});

  // Atomically claim key
  let claimed = false;
  try {
    await prisma.idempotencyKey.create({
      data: {
        key: scopedKey,
        status: "PENDING",
        responseBody: "",
        responseStatus: 202,
        expiresAt,
      },
    });
    claimed = true;
  } catch (err) {
    if (!isUniqueConstraintError(err)) {
      throw err;
    }
  }

  if (!claimed) {
    const existing = await prisma.idempotencyKey.findUnique({
      where: { key: scopedKey },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "IDEMPOTENCY_CONFLICT", message: "Silakan ulangi permintaan." },
        { status: 409 }
      );
    }

    if (existing.status === "PENDING") {
      return NextResponse.json(
        {
          error: "REQUEST_IN_PROGRESS",
          message: "Permintaan dengan Idempotency-Key ini sedang diproses.",
        },
        { status: 409 }
      );
    }

    return new NextResponse(existing.responseBody, {
      status: existing.responseStatus,
      headers: {
        "Content-Type": "application/json",
        "X-Idempotency-Replayed": "true",
      },
    });
  }

  try {
    const response = await handler();
    const status = response.status;

    if (status >= 200 && status < 500) {
      const cloned = response.clone();
      const bodyText = await cloned.text();
      await prisma.idempotencyKey.update({
        where: { key: scopedKey },
        data: {
          status: "COMPLETED",
          responseBody: bodyText,
          responseStatus: status,
          expiresAt,
        },
      });
    } else {
      await prisma.idempotencyKey.delete({ where: { key: scopedKey } }).catch(() => {});
    }

    return response;
  } catch (error) {
    await prisma.idempotencyKey.delete({ where: { key: scopedKey } }).catch(() => {});
    throw error;
  }
}

/**
 * Atomic distributed concurrency lock backed by MySQL unique constraint.
 */
export async function withConcurrencyLock<T>(
  resourceKey: string,
  fn: () => Promise<T>,
  ttlMs: number = 30_000
): Promise<T> {
  const lockKey = resourceKey.slice(0, 190);
  const ownerId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  // Purge stale expired lock on this key
  await prisma.concurrencyLock
    .deleteMany({
      where: {
        resourceKey: lockKey,
        expiresAt: { lt: now },
      },
    })
    .catch(() => {});

  try {
    await prisma.concurrencyLock.create({
      data: {
        resourceKey: lockKey,
        lockedAt: now,
        lockedBy: ownerId,
        expiresAt,
      },
    });
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new Error("RESOURCE_LOCKED");
    }
    throw err;
  }

  try {
    return await fn();
  } finally {
    // Only release if still owned by this worker
    await prisma.concurrencyLock
      .deleteMany({
        where: {
          resourceKey: lockKey,
          lockedBy: ownerId,
        },
      })
      .catch(() => {});
  }
}

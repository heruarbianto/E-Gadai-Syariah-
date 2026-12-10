import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import {
  requireAuth,
  assertBranchAccessOrError,
  hasAnyRole,
  isStaffUser,
  getBranchWhereClause,
} from "@/app/lib/auth/rbac";
import { withIdempotency } from "@/app/lib/idempotency";
import { AuctionService } from "@/app/lib/services/auction.service";
import {
  AuctionStatus,
  ItemCondition,
  ItemPhotoType,
  PaymentMethod,
  UserRole,
} from "@/generated/prisma/enums";

const createAuctionSchema = z.object({
  action: z.literal("create").optional(),
  branchId: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(200),
  description: z.string().max(1000).optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        startingPrice: z.union([z.number().positive(), z.string()]),
        reservePrice: z.union([z.number().positive(), z.string()]).optional(),
      })
    )
    .optional(),
});

const addItemSchema = z.object({
  action: z.literal("add-item"),
  auctionId: z.string().uuid(),
  itemId: z.string().uuid(),
  startingPrice: z.union([z.number().positive(), z.string()]),
  reservePrice: z.union([z.number().positive(), z.string()]).optional(),
});

const openOrCloseSchema = z.object({
  action: z.enum(["open", "close"]),
  auctionId: z.string().uuid(),
});

const bidSchema = z.object({
  action: z.literal("bid"),
  auctionItemId: z.string().uuid(),
  amount: z.union([z.number().positive(), z.string()]),
});

const verifyPaymentSchema = z.object({
  action: z.enum(["verify-payment", "settle"]),
  settlementId: z.string().uuid(),
  paymentAmount: z.union([z.number().positive(), z.string()]),
  paymentMethod: z.nativeEnum(PaymentMethod),
  referenceNumber: z.string().max(120).optional(),
});

const deliverSchema = z.object({
  action: z.literal("deliver"),
  settlementId: z.string().uuid(),
  condition: z.nativeEnum(ItemCondition).default(ItemCondition.GOOD),
  description: z.string().max(1000).optional(),
  photos: z
    .array(
      z.object({
        photoType: z.nativeEnum(ItemPhotoType),
        fileUrl: z.string().min(1).max(500),
        fileHash: z.string().max(128).optional(),
      })
    )
    .optional(),
  notes: z.string().max(1000).optional(),
});

const AUCTION_MANAGER_ROLES: UserRole[] = [
  UserRole.AUCTION_ADMIN,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
];

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const auctionId = request.nextUrl.searchParams.get("auctionId");
    if (auctionId) {
      const auction = await AuctionService.getAuctionWithDetails(auctionId);
      if (!auction) {
        return NextResponse.json({ error: "NOT_FOUND", message: "Lelang tidak ditemukan" }, { status: 404 });
      }
      return NextResponse.json({ auction });
    }

    if (isStaffUser(auth.user)) {
      const scope = getBranchWhereClause(auth.user);
      if (scope === null) return NextResponse.json({ auctions: [] });

      const auctions = await prisma.auction.findMany({
        where: scope,
        include: {
          branch: { select: { id: true, name: true, code: true } },
          items: {
            include: {
              item: { select: { id: true, itemCode: true, name: true, category: true } },
              bids: { orderBy: { amount: "desc" }, take: 1 },
              settlement: {
                include: {
                  winner: {
                    select: { id: true, email: true, profile: { select: { fullName: true } } },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      });

      return NextResponse.json({ auctions });
    }

    // Customers see OPEN, SCHEDULED, or auctions where they won
    const auctions = await prisma.auction.findMany({
      where: {
        OR: [
          { status: { in: [AuctionStatus.OPEN, AuctionStatus.SCHEDULED] } },
          { settlements: { some: { winnerUserId: auth.user.id } } },
        ],
      },
      include: {
        branch: { select: { id: true, name: true, code: true } },
        items: {
          include: {
            item: {
              select: {
                id: true,
                itemCode: true,
                name: true,
                category: true,
                brand: true,
                model: true,
                condition: true,
                photos: true,
              },
            },
            bids: {
              orderBy: { amount: "desc" },
              take: 1,
              select: { id: true, amount: true, status: true, createdAt: true },
            },
            settlement: {
              where: { winnerUserId: auth.user.id },
            },
          },
        },
      },
      orderBy: { startAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ auctions });
  } catch (error) {
    console.error("Get auctions error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil data lelang" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  return withIdempotency(request, `auction:${auth.user.id}`, async () => {
    try {
      const body = await request.json();
      const action = body?.action ?? "create";

      if (action === "bid") {
        const parsed = bidSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
        }
        const bid = await AuctionService.placeBid({
          auctionItemId: parsed.data.auctionItemId,
          bidderId: auth.user.id,
          amount: parsed.data.amount,
        });
        return NextResponse.json({ bid }, { status: 201 });
      }

      if (action === "deliver") {
        if (
          !hasAnyRole(auth.user, [
            ...AUCTION_MANAGER_ROLES,
            UserRole.WAREHOUSE,
          ])
        ) {
          return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
        }
        const parsed = deliverSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
        }
        const settlement = await prisma.auctionSettlement.findUnique({
          where: { id: parsed.data.settlementId },
          include: { auction: { select: { branchId: true } } },
        });
        if (!settlement) {
          return NextResponse.json({ error: "NOT_FOUND", message: "Settlement lelang tidak ditemukan" }, { status: 404 });
        }
        const denied = assertBranchAccessOrError(auth.user, settlement.auction.branchId);
        if (denied) return denied;

        const result = await AuctionService.deliverAuctionItem({
          settlementId: parsed.data.settlementId,
          operatorId: auth.user.id,
          condition: parsed.data.condition,
          description: parsed.data.description,
          photos: parsed.data.photos,
          notes: parsed.data.notes,
        });
        return NextResponse.json(result);
      }

      if (action === "verify-payment" || action === "settle") {
        if (
          !hasAnyRole(auth.user, [
            ...AUCTION_MANAGER_ROLES,
            UserRole.CASHIER,
          ])
        ) {
          return NextResponse.json({ error: "FORBIDDEN", message: "Akses ditolak" }, { status: 403 });
        }
        const parsed = verifyPaymentSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
        }
        const settlement = await prisma.auctionSettlement.findUnique({
          where: { id: parsed.data.settlementId },
          include: { auction: { select: { branchId: true } } },
        });
        if (!settlement) {
          return NextResponse.json({ error: "NOT_FOUND", message: "Settlement lelang tidak ditemukan" }, { status: 404 });
        }
        const denied = assertBranchAccessOrError(auth.user, settlement.auction.branchId);
        if (denied) return denied;

        const result = await AuctionService.verifyAuctionPayment({
          settlementId: parsed.data.settlementId,
          actorId: auth.user.id,
          paymentAmount: parsed.data.paymentAmount,
          paymentMethod: parsed.data.paymentMethod,
          referenceNumber: parsed.data.referenceNumber,
        });
        return NextResponse.json(result);
      }

      // All remaining actions require AUCTION_ADMIN, ADMIN, or SUPER_ADMIN
      if (!hasAnyRole(auth.user, AUCTION_MANAGER_ROLES)) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "Hanya Admin Lelang atau Admin yang berwenang mengelola lelang" },
          { status: 403 }
        );
      }

      if (action === "open" || action === "close") {
        const parsed = openOrCloseSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
        }
        const existing = await prisma.auction.findUnique({
          where: { id: parsed.data.auctionId },
          select: { branchId: true },
        });
        if (!existing) {
          return NextResponse.json({ error: "NOT_FOUND", message: "Lelang tidak ditemukan" }, { status: 404 });
        }
        const denied = assertBranchAccessOrError(auth.user, existing.branchId);
        if (denied) return denied;

        if (action === "open") {
          const auction = await AuctionService.openAuction(parsed.data.auctionId, auth.user.id);
          return NextResponse.json({ auction });
        }
        const result = await AuctionService.closeAuction(parsed.data.auctionId, auth.user.id);
        return NextResponse.json(result);
      }

      if (action === "add-item") {
        const parsed = addItemSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
        }
        const existing = await prisma.auction.findUnique({
          where: { id: parsed.data.auctionId },
          select: { branchId: true },
        });
        if (!existing) {
          return NextResponse.json({ error: "NOT_FOUND", message: "Lelang tidak ditemukan" }, { status: 404 });
        }
        const denied = assertBranchAccessOrError(auth.user, existing.branchId);
        if (denied) return denied;

        const auctionItem = await AuctionService.addItem({
          auctionId: parsed.data.auctionId,
          itemId: parsed.data.itemId,
          startingPrice: parsed.data.startingPrice,
          reservePrice: parsed.data.reservePrice,
          actorId: auth.user.id,
        });
        return NextResponse.json({ auctionItem }, { status: 201 });
      }

      // Create auction — NEVER trust createdById from body!
      const parsed = createAuctionSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 400 });
      }

      const branchId = parsed.data.branchId ?? auth.user.primaryBranchId;
      if (!branchId) {
        return NextResponse.json({ error: "VALIDATION_ERROR", message: "branchId wajib diisi" }, { status: 400 });
      }
      const denied = assertBranchAccessOrError(auth.user, branchId);
      if (denied) return denied;

      const auction = await AuctionService.createAuction({
        branchId,
        title: parsed.data.title,
        description: parsed.data.description,
        startAt: new Date(parsed.data.startAt),
        endAt: new Date(parsed.data.endAt),
        createdById: auth.user.id,
        items: parsed.data.items,
      });

      return NextResponse.json({ auction }, { status: 201 });
    } catch (error) {
      console.error("Auction API error:", error);
      return NextResponse.json(
        {
          error: "AUCTION_FAILED",
          message: error instanceof Error ? error.message : "Gagal memproses lelang",
        },
        { status: 400 }
      );
    }
  });
}

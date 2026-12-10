import { prisma } from "@/app/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import {
  ApplicationStatus,
  AuctionStatus,
  BidStatus,
  AuctionSettlementStatus,
  AuctionPaymentStatus,
  AuctionDeliveryStatus,
  PaymentMethod,
  InspectionType,
  ItemCondition,
  ItemPhotoType,
  StorageStatus,
  StorageMovementType,
  CashTransactionType,
  CashTransactionStatus,
  AccountingEntryType,
  AccountingReferenceType,
  AccountingPeriodStatus,
  AuditAction,
  NotificationType,
  NotificationChannel,
} from "@/generated/prisma/enums";
import { add, dec, eq, gt, gte, lte, maxZero, moneyRound, sub, ZERO } from "@/app/lib/money";
import { generateDocNumber } from "@/app/lib/sequence";
import { transitionApplicationStatus } from "@/app/lib/state-machine";
import { withConcurrencyLock } from "@/app/lib/idempotency";

const MIN_BID_INCREMENT = new Prisma.Decimal(10000); // Rp 10.000

export class AuctionService {
  /**
   * Point 37: Create Auction (DRAFT or SCHEDULED)
   */
  static async createAuction(data: {
    branchId: string;
    title: string;
    description?: string;
    startAt: Date;
    endAt: Date;
    createdById: string;
    items?: Array<{
      itemId: string;
      startingPrice: number | string;
      reservePrice?: number | string;
    }>;
  }) {
    if (data.endAt <= data.startAt) {
      throw new Error("Waktu berakhir lelang harus setelah waktu mulai");
    }

    return prisma.$transaction(async (tx) => {
      const auctionNumber = generateDocNumber("AUC");

      const auction = await tx.auction.create({
        data: {
          auctionNumber,
          branchId: data.branchId,
          title: data.title,
          description: data.description ?? null,
          startAt: data.startAt,
          endAt: data.endAt,
          createdById: data.createdById,
          status: AuctionStatus.SCHEDULED,
        },
      });

      if (data.items && data.items.length > 0) {
        for (const itemSpec of data.items) {
          await this.attachItemInTx(tx, {
            auctionId: auction.id,
            auctionBranchId: auction.branchId,
            itemId: itemSpec.itemId,
            startingPrice: itemSpec.startingPrice,
            reservePrice: itemSpec.reservePrice,
            actorId: data.createdById,
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: data.createdById,
          action: AuditAction.AUCTION_CREATE,
          entityType: "Auction",
          entityId: auction.id,
          afterData: {
            auctionNumber: auction.auctionNumber,
            title: auction.title,
            itemCount: data.items?.length ?? 0,
          },
        },
      });

      return tx.auction.findUnique({
        where: { id: auction.id },
        include: { items: { include: { item: true } } },
      });
    });
  }

  /**
   * Point 38: Add eligible PawnItem (application in DEFAULTED or SETTLEMENT) to Auction
   */
  static async addItem(data: {
    auctionId: string;
    itemId: string;
    startingPrice: number | string;
    reservePrice?: number | string;
    actorId: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const auction = await tx.auction.findUnique({
        where: { id: data.auctionId },
      });

      if (!auction) {
        throw new Error("Lelang tidak ditemukan");
      }

      if (
        auction.status !== AuctionStatus.DRAFT &&
        auction.status !== AuctionStatus.SCHEDULED
      ) {
        throw new Error(
          `Barang hanya dapat ditambahkan pada lelang berstatus DRAFT atau SCHEDULED`
        );
      }

      return this.attachItemInTx(tx, {
        auctionId: auction.id,
        auctionBranchId: auction.branchId,
        itemId: data.itemId,
        startingPrice: data.startingPrice,
        reservePrice: data.reservePrice,
        actorId: data.actorId,
      });
    });
  }

  private static async attachItemInTx(
    tx: Prisma.TransactionClient,
    params: {
      auctionId: string;
      auctionBranchId: string;
      itemId: string;
      startingPrice: number | string;
      reservePrice?: number | string;
      actorId: string;
    }
  ) {
    const startingPrice = moneyRound(dec(params.startingPrice));
    if (!gt(startingPrice, ZERO)) {
      throw new Error("Harga awal lelang harus lebih dari 0");
    }

    const reservePrice =
      params.reservePrice !== undefined ? moneyRound(dec(params.reservePrice)) : null;
    if (reservePrice !== null && !gte(reservePrice, startingPrice)) {
      throw new Error("Harga minimum (reserve price) tidak boleh kurang dari harga awal");
    }

    const pawnItem = await tx.pawnItem.findUnique({
      where: { id: params.itemId },
      include: {
        application: true,
        auctionItem: true,
      },
    });

    if (!pawnItem) {
      throw new Error(`Barang jaminan (${params.itemId}) tidak ditemukan`);
    }

    if (pawnItem.application.branchId !== params.auctionBranchId) {
      throw new Error("Barang jaminan harus berasal dari cabang yang sama dengan lelang");
    }

    if (pawnItem.status !== StorageStatus.STORED) {
      throw new Error("Barang jaminan harus berada dalam penyimpanan gudang (STORED)");
    }

    if (pawnItem.auctionItem) {
      throw new Error("Barang jaminan sudah terdaftar di lelang lain");
    }

    const appStatus = pawnItem.application.status;
    if (
      appStatus !== ApplicationStatus.SETTLEMENT &&
      appStatus !== ApplicationStatus.DEFAULTED
    ) {
      throw new Error(
        `Barang hanya dapat dilelang setelah status SETTLEMENT atau DEFAULTED (status saat ini: ${appStatus})`
      );
    }

    // Ensure state path: DEFAULTED -> SETTLEMENT -> AUCTION
    if (appStatus === ApplicationStatus.DEFAULTED) {
      await transitionApplicationStatus(tx, {
        applicationId: pawnItem.application.id,
        fromStatus: ApplicationStatus.DEFAULTED,
        toStatus: ApplicationStatus.SETTLEMENT,
        changedById: params.actorId,
        notes: "Masuk tahap penyelesaian sebelum dilelang",
      });
    }

    await transitionApplicationStatus(tx, {
      applicationId: pawnItem.application.id,
      fromStatus: ApplicationStatus.SETTLEMENT,
      toStatus: ApplicationStatus.AUCTION,
      changedById: params.actorId,
      notes: "Barang jaminan didaftarkan ke dalam lelang resmi",
    });

    const auctionItem = await tx.auctionItem.create({
      data: {
        auctionId: params.auctionId,
        itemId: pawnItem.id,
        startingPrice,
        reservePrice,
      },
    });

    await tx.notification.create({
      data: {
        userId: pawnItem.application.customerId,
        type: NotificationType.AUCTION,
        channel: NotificationChannel.IN_APP,
        title: "Pemberitahuan Pelelangan Barang Jaminan",
        message: `Barang jaminan (${pawnItem.name}) untuk pengajuan ${pawnItem.application.applicationNumber} telah dijadwalkan untuk pelelangan dengan harga pembukaan Rp ${Number(startingPrice.toFixed(0)).toLocaleString("id-ID")}.`,
        relatedEntityType: "Auction",
        relatedEntityId: params.auctionId,
      },
    });

    return auctionItem;
  }

  static async openAuction(auctionId: string, actorId: string | null) {
    return prisma.$transaction(async (tx) => {
      const auction = await tx.auction.findUnique({
        where: { id: auctionId },
        include: { items: true },
      });

      if (!auction) throw new Error("Lelang tidak ditemukan");

      if (
        auction.status !== AuctionStatus.DRAFT &&
        auction.status !== AuctionStatus.SCHEDULED
      ) {
        throw new Error(`Lelang tidak dapat dibuka dari status ${auction.status}`);
      }

      if (auction.items.length === 0) {
        throw new Error("Lelang harus memiliki minimal satu barang sebelum dibuka");
      }

      const updated = await tx.auction.update({
        where: { id: auctionId },
        data: { status: AuctionStatus.OPEN },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: AuditAction.AUCTION_OPEN,
          entityType: "Auction",
          entityId: auctionId,
          beforeData: { status: auction.status },
          afterData: { status: AuctionStatus.OPEN },
        },
      });

      return updated;
    });
  }

  /**
   * Points 39 & 40: Place Bid with concurrency lock, increment rule, owner check,
   * and Outbid Notification to previous highest bidder.
   */
  static async placeBid(data: {
    auctionItemId: string;
    bidderId: string;
    amount: number | string;
  }) {
    const bidAmount = moneyRound(dec(data.amount));
    if (!gt(bidAmount, ZERO)) {
      throw new Error("Nominal penawaran harus lebih dari 0");
    }

    return withConcurrencyLock(`auction-bid:${data.auctionItemId}`, async () => {
      return prisma.$transaction(async (tx) => {
        const auctionItem = await tx.auctionItem.findUnique({
          where: { id: data.auctionItemId },
          include: {
            auction: true,
            item: { include: { application: true } },
            bids: {
              where: { status: { in: [BidStatus.WINNING, BidStatus.ACTIVE] } },
              orderBy: { amount: "desc" },
              take: 1,
            },
          },
        });

        if (!auctionItem) {
          throw new Error("Item lelang tidak ditemukan");
        }

        if (auctionItem.auction.status !== AuctionStatus.OPEN) {
          throw new Error("Lelang sedang tidak dibuka untuk penawaran");
        }

        const now = new Date();
        if (now < auctionItem.auction.startAt || now > auctionItem.auction.endAt) {
          throw new Error("Penawaran berada di luar jadwal aktif lelang");
        }

        if (auctionItem.item.application.customerId === data.bidderId) {
          throw new Error(
            "Pemilik barang jaminan tidak diperbolehkan mengajukan penawaran lelang pada barangnya sendiri"
          );
        }

        const currentHighest = auctionItem.bids[0];
        if (currentHighest) {
          if (currentHighest.bidderId === data.bidderId) {
            throw new Error("Anda sudah menjadi penawar tertinggi saat ini");
          }
          const minimumNextBid = add(currentHighest.amount, MIN_BID_INCREMENT);
          if (!gte(bidAmount, minimumNextBid)) {
            throw new Error(
              `Penawaran minimal harus Rp ${Number(minimumNextBid.toFixed(0)).toLocaleString("id-ID")} (kenaikan minimal Rp ${MIN_BID_INCREMENT.toFixed(0)})`
            );
          }

          await tx.auctionBid.updateMany({
            where: {
              auctionItemId: data.auctionItemId,
              status: { in: [BidStatus.WINNING, BidStatus.ACTIVE] },
            },
            data: { status: BidStatus.OUTBID },
          });

          // Point 40: Outbid Notification (no leakage of winner identity)
          await tx.notification.create({
            data: {
              userId: currentHighest.bidderId,
              type: NotificationType.AUCTION,
              channel: NotificationChannel.IN_APP,
              title: "Penawaran Anda Terlampaui (Outbid)",
              message: `Penawaran Anda untuk barang lelang "${auctionItem.item.name}" telah dilampaui oleh peserta lain. Penawaran tertinggi saat ini: Rp ${Number(bidAmount.toFixed(0)).toLocaleString("id-ID")}.`,
              relatedEntityType: "AuctionItem",
              relatedEntityId: auctionItem.id,
            },
          });
        } else {
          if (!gte(bidAmount, auctionItem.startingPrice)) {
            throw new Error(
              `Penawaran pertama minimal sebesar harga awal Rp ${Number(auctionItem.startingPrice.toFixed(0)).toLocaleString("id-ID")}`
            );
          }
        }

        const bid = await tx.auctionBid.create({
          data: {
            auctionItemId: data.auctionItemId,
            bidderId: data.bidderId,
            amount: bidAmount,
            status: BidStatus.WINNING,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: data.bidderId,
            action: AuditAction.BID,
            entityType: "AuctionBid",
            entityId: bid.id,
            afterData: {
              auctionItemId: data.auctionItemId,
              amount: bidAmount.toFixed(2),
            },
          },
        });

        return bid;
      });
    });
  }

  /**
   * Points 41 & 42 & Sec 6 Transaction Boundary (Auction Close):
   * Atomically closes auction, evaluates reservePrice, sets winningBidId/finalPrice/soldAt,
   * creates AuctionSettlement, notifies winners & owners, and writes AuditLog.
   */
  static async closeAuction(auctionId: string, actorId: string | null) {
    return prisma.$transaction(async (tx) => {
      const auction = await tx.auction.findUnique({
        where: { id: auctionId },
        include: {
          items: {
            include: {
              item: { include: { application: true } },
              bids: {
                where: { status: { in: [BidStatus.WINNING, BidStatus.ACTIVE] } },
                orderBy: { amount: "desc" },
                take: 1,
              },
            },
          },
        },
      });

      if (!auction) throw new Error("Lelang tidak ditemukan");

      if (auction.status !== AuctionStatus.OPEN) {
        throw new Error(`Lelang tidak dapat ditutup dari status ${auction.status}`);
      }

      const now = new Date();
      const settlements = [];

      for (const auctionItem of auction.items) {
        const winningBid = auctionItem.bids[0];
        const meetsReserve =
          winningBid &&
          (auctionItem.reservePrice === null ||
            gte(winningBid.amount, auctionItem.reservePrice));

        if (winningBid && meetsReserve) {
          await tx.auctionBid.update({
            where: { id: winningBid.id },
            data: { status: BidStatus.WINNING },
          });

          await tx.auctionItem.update({
            where: { id: auctionItem.id },
            data: {
              winningBidId: winningBid.id,
              finalPrice: winningBid.amount,
              soldAt: now,
            },
          });

          const settlement = await tx.auctionSettlement.create({
            data: {
              auctionId: auction.id,
              auctionItemId: auctionItem.id,
              winnerUserId: winningBid.bidderId,
              winningAmount: winningBid.amount,
              status: AuctionSettlementStatus.PENDING,
              paymentStatus: AuctionPaymentStatus.PENDING,
              deliveryStatus: AuctionDeliveryStatus.PENDING,
            },
          });

          settlements.push(settlement);

          await tx.notification.create({
            data: {
              userId: winningBid.bidderId,
              type: NotificationType.AUCTION,
              channel: NotificationChannel.IN_APP,
              title: "Selamat! Anda Memenangkan Lelang",
              message: `Anda memenangkan lelang untuk "${auctionItem.item.name}" dengan harga final Rp ${Number(winningBid.amount.toFixed(0)).toLocaleString("id-ID")}. Silakan lakukan pembayaran penyelesaian lelang.`,
              relatedEntityType: "AuctionSettlement",
              relatedEntityId: settlement.id,
            },
          });

          await tx.notification.create({
            data: {
              userId: auctionItem.item.application.customerId,
              type: NotificationType.AUCTION,
              channel: NotificationChannel.IN_APP,
              title: "Barang Jaminan Terjual di Lelang",
              message: `Barang jaminan "${auctionItem.item.name}" terjual dalam lelang sebesar Rp ${Number(winningBid.amount.toFixed(0)).toLocaleString("id-ID")}. Perhitungan pelunasan dan surplus (jika ada) akan diproses setelah pelunasan pemenang.`,
              relatedEntityType: "AuctionSettlement",
              relatedEntityId: settlement.id,
            },
          });
        } else {
          // Unsold (no bids or below reserve price)
          if (winningBid) {
            await tx.auctionBid.update({
              where: { id: winningBid.id },
              data: { status: BidStatus.CANCELLED },
            });
          }

          await tx.notification.create({
            data: {
              userId: auctionItem.item.application.customerId,
              type: NotificationType.AUCTION,
              channel: NotificationChannel.IN_APP,
              title: "Lelang Ditutup — Barang Tidak Terjual",
              message: `Lelang untuk "${auctionItem.item.name}" ditutup tanpa pemenang yang memenuhi harga minimum.`,
              relatedEntityType: "Auction",
              relatedEntityId: auction.id,
            },
          });
        }
      }

      const nextStatus =
        settlements.length > 0 ? AuctionStatus.SETTLEMENT : AuctionStatus.CLOSED;

      const updatedAuction = await tx.auction.update({
        where: { id: auctionId },
        data: {
          status: nextStatus,
          closedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: AuditAction.AUCTION_CLOSE,
          entityType: "Auction",
          entityId: auctionId,
          beforeData: { status: AuctionStatus.OPEN },
          afterData: {
            status: nextStatus,
            soldItems: settlements.length,
            totalItems: auction.items.length,
          },
        },
      });

      return { auction: updatedAuction, settlements };
    });
  }

  /**
   * Point 43 & Sec 6 Transaction Boundary (Auction Payment Verification):
   * Verifies winner payment === winningAmount, creates AuctionPayment (PAID),
   * CashTransaction (AUCTION_RECEIPT), balanced Double-Entry AccountingEntry
   * (settling Qardh/Ujrah/Admin + crediting Surplus Liability 212 if surplus > 0),
   * and updates AuctionSettlement -> PAID, deliveryStatus -> READY.
   */
  static async verifyAuctionPayment(data: {
    settlementId: string;
    actorId: string;
    paymentAmount: number | string;
    paymentMethod: PaymentMethod;
    referenceNumber?: string;
  }) {
    const amount = moneyRound(dec(data.paymentAmount));

    return withConcurrencyLock(`auction-pay:${data.settlementId}`, async () => {
      return prisma.$transaction(async (tx) => {
        const settlement = await tx.auctionSettlement.findUnique({
          where: { id: data.settlementId },
          include: {
            auction: { include: { branch: true } },
            auctionItem: {
              include: {
                item: {
                  include: {
                    application: { include: { settlement: true } },
                  },
                },
              },
            },
          },
        });

        if (!settlement) {
          throw new Error("Data penyelesaian lelang tidak ditemukan");
        }

        if (settlement.paymentStatus === AuctionPaymentStatus.PAID) {
          throw new Error("Pembayaran lelang ini sudah terverifikasi lunas");
        }

        if (!eq(amount, settlement.winningAmount)) {
          throw new Error(
            `Nominal pembayaran (Rp ${amount.toFixed(2)}) harus sama persis dengan harga kemenangan lelang (Rp ${settlement.winningAmount.toFixed(2)})`
          );
        }

        const now = new Date();

        // 1. AuctionPayment (PAID)
        const auctionPayment = await tx.auctionPayment.create({
          data: {
            settlementId: settlement.id,
            amount,
            method: data.paymentMethod,
            referenceNumber: data.referenceNumber?.trim() || null,
            status: AuctionPaymentStatus.PAID,
            paidAt: now,
          },
        });

        // 2. CashTransaction (AUCTION_RECEIPT)
        const cashTransaction = await tx.cashTransaction.create({
          data: {
            transactionNumber: generateDocNumber("CSH", now),
            branchId: settlement.auction.branchId,
            type: CashTransactionType.AUCTION_RECEIPT,
            amount,
            status: CashTransactionStatus.COMPLETED,
            cashierId: data.actorId,
            description: `Penerimaan pembayaran lelang ${settlement.auction.auctionNumber}`,
            completedAt: now,
          },
        });

        // 3. Calculate debt settlement vs customer surplus (Syariah Non-Riba rule!)
        const pawnSettlement = settlement.auctionItem.item.application.settlement;
        const remainingDebt = pawnSettlement
          ? maxZero(dec(pawnSettlement.remainingAmount))
          : ZERO;
        const surplusForCustomer = maxZero(sub(amount, remainingDebt));

        // 4. Balanced Double-Entry Accounting
        await this.postAuctionPaymentJournal(tx, {
          companyId: settlement.auction.branch.companyId,
          branchId: settlement.auction.branchId,
          settlementId: settlement.id,
          auctionNumber: settlement.auction.auctionNumber,
          cashTransactionId: cashTransaction.id,
          method: data.paymentMethod,
          winningAmount: amount,
          pawnSettlement,
          surplusForCustomer,
        });

        // 5. Update PawnSettlement if present
        if (pawnSettlement) {
          const appliedToDebt = lte(amount, remainingDebt) ? amount : remainingDebt;
          const newTotalPaid = add(pawnSettlement.totalPaid, appliedToDebt);
          await tx.pawnSettlement.update({
            where: { id: pawnSettlement.id },
            data: {
              totalPaid: newTotalPaid,
              remainingAmount: maxZero(sub(pawnSettlement.totalDue, newTotalPaid)),
              settledAt: now,
            },
          });
        }

        // 6. Update AuctionSettlement -> PAID, READY for delivery
        const updatedSettlement = await tx.auctionSettlement.update({
          where: { id: settlement.id },
          data: {
            status: AuctionSettlementStatus.PAID,
            paymentStatus: AuctionPaymentStatus.PAID,
            deliveryStatus: AuctionDeliveryStatus.READY,
            paidAt: now,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: data.actorId,
            action: AuditAction.PAYMENT,
            entityType: "AuctionSettlement",
            entityId: settlement.id,
            afterData: {
              auctionPaymentId: auctionPayment.id,
              cashTransactionId: cashTransaction.id,
              winningAmount: amount.toFixed(2),
              surplusForCustomer: surplusForCustomer.toFixed(2),
            },
          },
        });

        await tx.notification.create({
          data: {
            userId: settlement.winnerUserId,
            type: NotificationType.AUCTION,
            channel: NotificationChannel.IN_APP,
            title: "Pembayaran Lelang Terverifikasi",
            message: `Pembayaran lelang sebesar Rp ${Number(amount.toFixed(0)).toLocaleString("id-ID")} telah terverifikasi. Barang siap diserahkan di cabang.`,
            relatedEntityType: "AuctionSettlement",
            relatedEntityId: settlement.id,
          },
        });

        if (gt(surplusForCustomer, ZERO)) {
          await tx.notification.create({
            data: {
              userId: settlement.auctionItem.item.application.customerId,
              type: NotificationType.AUCTION,
              channel: NotificationChannel.IN_APP,
              title: "Pengembalian Kelebihan Hasil Lelang (Surplus)",
              message: `Terdapat kelebihan hasil lelang sebesar Rp ${Number(surplusForCustomer.toFixed(0)).toLocaleString("id-ID")} yang menjadi hak Anda dan tercatat sebagai titipan pengembalian nasabah.`,
              relatedEntityType: "AuctionSettlement",
              relatedEntityId: settlement.id,
            },
          });
        }

        return {
          settlement: updatedSettlement,
          payment: auctionPayment,
          cashTransaction,
          surplusForCustomer: surplusForCustomer.toFixed(2),
        };
      });
    });
  }

  /**
   * Points 44, 45, 71 & Sec 6 Transaction Boundary (Auction Delivery):
   * Ensures paymentStatus === PAID, creates ItemInspection (AUCTION),
   * releases StorageAssignment + StorageMovement (OUT), sets PawnItem = RELEASED,
   * marks AuctionSettlement = COMPLETED / RELEASED, transitions PawnApplication: AUCTION -> COMPLETED.
   */
  static async deliverAuctionItem(data: {
    settlementId: string;
    operatorId: string;
    condition: ItemCondition;
    description?: string;
    photos?: Array<{
      photoType: ItemPhotoType;
      fileUrl: string;
      fileHash?: string;
    }>;
    notes?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const settlement = await tx.auctionSettlement.findUnique({
        where: { id: data.settlementId },
        include: {
          auction: true,
          auctionItem: {
            include: {
              item: {
                include: {
                  application: true,
                  storageAssignment: true,
                },
              },
            },
          },
        },
      });

      if (!settlement) {
        throw new Error("Data penyelesaian lelang tidak ditemukan");
      }

      if (settlement.paymentStatus !== AuctionPaymentStatus.PAID) {
        throw new Error(
          "Barang lelang tidak dapat diserahkan sebelum pembayaran pemenang berstatus PAID"
        );
      }

      if (settlement.deliveryStatus === AuctionDeliveryStatus.RELEASED) {
        throw new Error("Barang lelang sudah diserahkan kepada pemenang");
      }

      const pawnItem = settlement.auctionItem.item;
      const application = pawnItem.application;
      const now = new Date();

      // 1. Outgoing Inspection (AUCTION)
      const inspection = await tx.itemInspection.create({
        data: {
          itemId: pawnItem.id,
          applicationId: application.id,
          branchId: settlement.auction.branchId,
          type: InspectionType.AUCTION,
          performedById: data.operatorId,
          condition: data.condition,
          description: data.description ?? data.notes ?? null,
          photos:
            data.photos && data.photos.length > 0
              ? {
                  create: data.photos.map((p) => ({
                    photoType: p.photoType,
                    fileUrl: p.fileUrl,
                    fileHash: p.fileHash ?? null,
                  })),
                }
              : undefined,
        },
      });

      // 2. Release StorageAssignment + StorageMovement (OUT)
      if (pawnItem.storageAssignment) {
        await tx.storageAssignment.update({
          where: { id: pawnItem.storageAssignment.id },
          data: { isCurrent: false, releasedAt: now },
        });

        await tx.storageMovement.create({
          data: {
            itemId: pawnItem.id,
            locationId: pawnItem.storageAssignment.locationId,
            type: StorageMovementType.OUT,
            performedById: data.operatorId,
            notes: `Penyerahan barang pemenang lelang ${settlement.auction.auctionNumber}`,
          },
        });
      }

      // 3. PawnItem -> RELEASED
      await tx.pawnItem.update({
        where: { id: pawnItem.id },
        data: { status: StorageStatus.RELEASED, releasedAt: now },
      });

      // 4. AuctionSettlement -> COMPLETED & RELEASED
      const updatedSettlement = await tx.auctionSettlement.update({
        where: { id: settlement.id },
        data: {
          status: AuctionSettlementStatus.COMPLETED,
          deliveryStatus: AuctionDeliveryStatus.RELEASED,
          deliveredAt: now,
        },
      });

      // 5. Transition PawnApplication: AUCTION -> COMPLETED
      const completedApp = await transitionApplicationStatus(tx, {
        applicationId: application.id,
        fromStatus: application.status,
        toStatus: ApplicationStatus.COMPLETED,
        changedById: data.operatorId,
        notes: `Transaksi ditutup setelah penyerahan barang lelang ${settlement.auction.auctionNumber}`,
      });

      // 6. Check if all settlements in auction are COMPLETED -> mark Auction COMPLETED
      const remainingOpen = await tx.auctionSettlement.count({
        where: {
          auctionId: settlement.auctionId,
          status: { not: AuctionSettlementStatus.COMPLETED },
        },
      });
      if (remainingOpen === 0) {
        await tx.auction.update({
          where: { id: settlement.auctionId },
          data: { status: AuctionStatus.COMPLETED },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: data.operatorId,
          action: AuditAction.STORAGE_OUT,
          entityType: "AuctionSettlement",
          entityId: settlement.id,
          afterData: {
            deliveryStatus: AuctionDeliveryStatus.RELEASED,
            inspectionId: inspection.id,
            applicationStatus: ApplicationStatus.COMPLETED,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: settlement.winnerUserId,
          type: NotificationType.AUCTION,
          channel: NotificationChannel.IN_APP,
          title: "Barang Lelang Telah Diserahkan",
          message: `Penyerahan barang "${pawnItem.name}" telah selesai dicatat. Terima kasih telah berpartisipasi dalam lelang.`,
          relatedEntityType: "AuctionSettlement",
          relatedEntityId: settlement.id,
        },
      });

      return {
        settlement: updatedSettlement,
        inspection,
        application: completedApp,
      };
    });
  }

  static async getAuctionWithDetails(auctionId: string) {
    return prisma.auction.findUnique({
      where: { id: auctionId },
      include: {
        branch: true,
        items: {
          include: {
            item: {
              include: {
                photos: true,
                application: {
                  select: {
                    id: true,
                    applicationNumber: true,
                    status: true,
                  },
                },
              },
            },
            bids: {
              orderBy: { amount: "desc" },
              include: {
                bidder: {
                  select: { id: true, profile: { select: { fullName: true } } },
                },
              },
            },
            settlement: {
              include: {
                payments: true,
                winner: {
                  select: {
                    id: true,
                    email: true,
                    profile: { select: { fullName: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  private static async postAuctionPaymentJournal(
    tx: Prisma.TransactionClient,
    params: {
      companyId: string;
      branchId: string;
      settlementId: string;
      auctionNumber: string;
      cashTransactionId: string;
      method: PaymentMethod;
      winningAmount: Prisma.Decimal;
      pawnSettlement: {
        principalDue: Prisma.Decimal;
        principalPaid: Prisma.Decimal;
        ujrahDue: Prisma.Decimal;
        ujrahPaid: Prisma.Decimal;
        administrativeDue: Prisma.Decimal;
        administrativePaid: Prisma.Decimal;
      } | null;
      surplusForCustomer: Prisma.Decimal;
    }
  ) {
    const period = await tx.accountingPeriod.findFirst({
      where: {
        companyId: params.companyId,
        status: AccountingPeriodStatus.OPEN,
      },
      orderBy: { startDate: "desc" },
    });

    if (!period) {
      throw new Error("Tidak ada periode akuntansi OPEN untuk jurnal lelang");
    }

    const cashCode = params.method === PaymentMethod.CASH ? "111" : "112";
    const [cashAcc, qardhAcc, auctionRevAcc, surplusAcc] = await Promise.all([
      tx.chartOfAccount.findUnique({
        where: { companyId_code: { companyId: params.companyId, code: cashCode } },
      }),
      tx.chartOfAccount.findUnique({
        where: { companyId_code: { companyId: params.companyId, code: "121" } },
      }),
      tx.chartOfAccount.findUnique({
        where: { companyId_code: { companyId: params.companyId, code: "413" } },
      }),
      tx.chartOfAccount.findUnique({
        where: { companyId_code: { companyId: params.companyId, code: "212" } },
      }),
    ]);

    if (!cashAcc || !qardhAcc || !auctionRevAcc || !surplusAcc) {
      throw new Error("Akun COA lelang (111/112, 121, 413, 212) belum lengkap");
    }

    const entries: Prisma.AccountingEntryCreateManyInput[] = [
      {
        periodId: period.id,
        accountId: cashAcc.id,
        branchId: params.branchId,
        entryType: AccountingEntryType.DEBIT,
        amount: params.winningAmount,
        referenceType: AccountingReferenceType.AUCTION_SETTLEMENT,
        referenceId: params.settlementId,
        cashTransactionId: params.cashTransactionId,
        description: `Penerimaan pembayaran lelang ${params.auctionNumber}`,
      },
    ];

    let remainingCredit = params.winningAmount;

    if (params.pawnSettlement) {
      const principalRem = maxZero(
        sub(params.pawnSettlement.principalDue, params.pawnSettlement.principalPaid)
      );
      const principalCovered = lte(remainingCredit, principalRem)
        ? remainingCredit
        : principalRem;

      if (gt(principalCovered, ZERO)) {
        entries.push({
          periodId: period.id,
          accountId: qardhAcc.id,
          branchId: params.branchId,
          entryType: AccountingEntryType.CREDIT,
          amount: principalCovered,
          referenceType: AccountingReferenceType.AUCTION_SETTLEMENT,
          referenceId: params.settlementId,
          cashTransactionId: params.cashTransactionId,
          description: `Pelunasan pokok Qardh dari hasil lelang ${params.auctionNumber}`,
        });
        remainingCredit = sub(remainingCredit, principalCovered);
      }
    }

    if (gt(params.surplusForCustomer, ZERO)) {
      const surplusCredit = lte(remainingCredit, params.surplusForCustomer)
        ? remainingCredit
        : params.surplusForCustomer;
      if (gt(surplusCredit, ZERO)) {
        entries.push({
          periodId: period.id,
          accountId: surplusAcc.id,
          branchId: params.branchId,
          entryType: AccountingEntryType.CREDIT,
          amount: surplusCredit,
          referenceType: AccountingReferenceType.AUCTION_SETTLEMENT,
          referenceId: params.settlementId,
          cashTransactionId: params.cashTransactionId,
          description: `Titipan surplus hasil lelang milik nasabah (${params.auctionNumber})`,
        });
        remainingCredit = sub(remainingCredit, surplusCredit);
      }
    }

    if (gt(remainingCredit, ZERO)) {
      entries.push({
        periodId: period.id,
        accountId: auctionRevAcc.id,
        branchId: params.branchId,
        entryType: AccountingEntryType.CREDIT,
        amount: remainingCredit,
        referenceType: AccountingReferenceType.AUCTION_SETTLEMENT,
        referenceId: params.settlementId,
        cashTransactionId: params.cashTransactionId,
        description: `Penyelesaian Ujrah/biaya dari hasil lelang ${params.auctionNumber}`,
      });
    }

    await tx.accountingEntry.createMany({ data: entries });
  }
}

import "dotenv/config";
import assert from "node:assert/strict";
import { prisma } from "@/app/lib/prisma";
import { canTransition, assertTransition } from "@/app/lib/state-machine";
import { PawnService } from "@/app/lib/services/pawn.service";
import { ValuationService } from "@/app/lib/services/valuation.service";
import { ApprovalService } from "@/app/lib/services/approval.service";
import { HandoverService } from "@/app/lib/services/handover.service";
import { AgreementService } from "@/app/lib/services/agreement.service";
import { DisbursementService } from "@/app/lib/services/disbursement.service";
import { PaymentService } from "@/app/lib/services/payment.service";
import { SettlementService } from "@/app/lib/services/settlement.service";
import { AuctionService } from "@/app/lib/services/auction.service";
import { AccountingService } from "@/app/lib/services/accounting.service";
import {
  runDeliveryDeadlineChecker,
  runDefaultChecker,
} from "@/app/lib/schedulers";
import {
  ApplicationStatus,
  ContractPartyType,
  DeadlineType,
  DisbursementMethod,
  ItemCategory,
  ItemCondition,
  ItemPhotoType,
  PaymentMethod,
  PaymentType,
  SignatureType,
  StorageStatus,
} from "@/generated/prisma/enums";
import { dec, eq } from "@/app/lib/money";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error("       ", err instanceof Error ? err.message : err);
  }
}

async function createApprovedActiveLoan(ctx: {
  customerId: string;
  branchId: string;
  staffId: string;
  appraiserId: string;
  adminId: string;
  warehouseId: string;
  cashierId: string;
  storageLocationId: string;
  qardh: number;
  durationDays?: number;
}) {
  const app = await PawnService.createApplication({
    customerId: ctx.customerId,
    branchId: ctx.branchId,
    requestedDurationDays: ctx.durationDays ?? 30,
  });

  const item = await PawnService.addItem({
    applicationId: app.id,
    actorId: ctx.customerId,
    category: ItemCategory.LAPTOP,
    name: `Test Laptop ${app.applicationNumber}`,
    brand: "Apple",
    model: "MacBook Pro M3",
    condition: ItemCondition.GOOD,
  });

  for (const angle of [
    ItemPhotoType.FRONT,
    ItemPhotoType.BACK,
    ItemPhotoType.LEFT,
    ItemPhotoType.RIGHT,
  ]) {
    await PawnService.addPhoto({
      itemId: item.id,
      actorId: ctx.customerId,
      type: angle,
      fileUrl: `test-${angle.toLowerCase()}.webp`,
      fileHash: `hash-${angle.toLowerCase()}`,
    });
  }

  await PawnService.submitApplication(app.id, ctx.customerId);
  await PawnService.startReview(app.id, ctx.staffId);

  const val = await ValuationService.createValuation({
    applicationId: app.id,
    itemId: item.id,
    appraiserId: ctx.appraiserId,
    marketValue: ctx.qardh * 2,
    collateralValue: ctx.qardh * 1.5,
    maximumQardh: ctx.qardh,
  });
  await ValuationService.submitValuation(val.id, ctx.appraiserId);
  await ValuationService.approveValuation(val.id, ctx.adminId, ctx.qardh);

  await ApprovalService.approveApplication({
    applicationId: app.id,
    adminId: ctx.adminId,
    approvedQardh: ctx.qardh,
  });

  await HandoverService.receiveItem({
    applicationId: app.id,
    operatorId: ctx.warehouseId,
    condition: ItemCondition.GOOD,
    photos: [],
    storageLocationId: ctx.storageLocationId,
    customerConfirmed: true,
  });

  const { agreement } = await AgreementService.createAgreement({
    applicationId: app.id,
    actorId: ctx.staffId,
  });

  await AgreementService.signAgreement({
    agreementId: agreement.id,
    partyType: ContractPartyType.CUSTOMER,
    signerName: "Budi Santoso",
    signerUserId: ctx.customerId,
    signatureType: SignatureType.ELECTRONIC,
  });

  await AgreementService.signAgreement({
    agreementId: agreement.id,
    partyType: ContractPartyType.COMPANY,
    signerName: "Staff Front Office",
    signerUserId: ctx.staffId,
    signatureType: SignatureType.ELECTRONIC,
  });

  const disbursed = await DisbursementService.createAndExecuteDisbursement({
    applicationId: app.id,
    cashierId: ctx.cashierId,
    method: DisbursementMethod.CASH,
  });

  return { app, item, agreement, disbursed };
}

async function main() {
  console.log("=== Gadaikan Syariah Automated Blueprint Verification ===\n");

  // Load seeded actors & master data (same company GDK)
  const company = await prisma.company.findUniqueOrThrow({ where: { code: "GDK" } });
  const branch = await prisma.branch.findUniqueOrThrow({
    where: { companyId_code: { companyId: company.id, code: "PUSAT" } },
  });
  const storageLoc = await prisma.storageLocation.findFirstOrThrow({
    where: { branchId: branch.id, isActive: true },
  });

  const [
    customer,
    staff,
    appraiser,
    admin,
    warehouse,
    cashier,
    auctionAdmin,
    accountant,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "customer@test.com" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "staff@gadaikanjaya.com" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "appraiser@gadaikanjaya.com" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin@gadaikanjaya.com" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "warehouse@gadaikanjaya.com" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "cashier@gadaikanjaya.com" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "auction@gadaikanjaya.com" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "accountant@gadaikanjaya.com" } }),
  ]);

  const ctx = {
    customerId: customer.id,
    branchId: branch.id,
    staffId: staff.id,
    appraiserId: appraiser.id,
    adminId: admin.id,
    warehouseId: warehouse.id,
    cashierId: cashier.id,
    storageLocationId: storageLoc.id,
  };

  // 1. State Machine Unit Tests
  await test("State Machine allows all AlurProject.docx Section 2 transitions", () => {
    assert.equal(canTransition(ApplicationStatus.DRAFT, ApplicationStatus.SUBMITTED), true);
    assert.equal(canTransition(ApplicationStatus.SUBMITTED, ApplicationStatus.UNDER_REVIEW), true);
    assert.equal(canTransition(ApplicationStatus.UNDER_REVIEW, ApplicationStatus.APPROVED), true);
    assert.equal(canTransition(ApplicationStatus.APPROVED, ApplicationStatus.WAITING_FOR_DELIVERY), true);
    assert.equal(canTransition(ApplicationStatus.WAITING_FOR_DELIVERY, ApplicationStatus.ITEM_RECEIVED), true);
    assert.equal(canTransition(ApplicationStatus.WAITING_FOR_DELIVERY, ApplicationStatus.EXPIRED), true);
    assert.equal(canTransition(ApplicationStatus.ITEM_RECEIVED, ApplicationStatus.AGREEMENT_SIGNED), true);
    assert.equal(canTransition(ApplicationStatus.AGREEMENT_SIGNED, ApplicationStatus.DISBURSED), true);
    assert.equal(canTransition(ApplicationStatus.DISBURSED, ApplicationStatus.ACTIVE), true);
    assert.equal(canTransition(ApplicationStatus.ACTIVE, ApplicationStatus.PAID_OFF), true);
    assert.equal(canTransition(ApplicationStatus.PAID_OFF, ApplicationStatus.COMPLETED), true);
    assert.equal(canTransition(ApplicationStatus.ACTIVE, ApplicationStatus.DEFAULTED), true);
    assert.equal(canTransition(ApplicationStatus.DEFAULTED, ApplicationStatus.SETTLEMENT), true);
    assert.equal(canTransition(ApplicationStatus.SETTLEMENT, ApplicationStatus.AUCTION), true);
    assert.equal(canTransition(ApplicationStatus.AUCTION, ApplicationStatus.COMPLETED), true);
  });

  await test("State Machine rejects invalid shortcut transitions", () => {
    assert.throws(() => assertTransition(ApplicationStatus.DRAFT, ApplicationStatus.APPROVED));
    assert.throws(() => assertTransition(ApplicationStatus.SUBMITTED, ApplicationStatus.DISBURSED));
    assert.throws(() => assertTransition(ApplicationStatus.PAID_OFF, ApplicationStatus.AUCTION));
    assert.throws(() => assertTransition(ApplicationStatus.COMPLETED, ApplicationStatus.ACTIVE));
    assert.throws(() => assertTransition(ApplicationStatus.EXPIRED, ApplicationStatus.ITEM_RECEIVED));
  });

  // 2. Segregation of Duties & Fee Snapshot & Full Happy Path Money Flow
  await test("Full Pawn Lifecycle: DRAFT -> ACTIVE -> Partial/Full Decimal Payment -> PAID_OFF -> Release -> COMPLETED", async () => {
    const app = await PawnService.createApplication({
      customerId: customer.id,
      branchId: branch.id,
      requestedDurationDays: 30,
    });
    const item = await PawnService.addItem({
      applicationId: app.id,
      actorId: customer.id,
      category: ItemCategory.LAPTOP,
      name: "ThinkPad X1 Carbon",
      condition: ItemCondition.GOOD,
    });

    // Submitting without 4 required photo angles must fail
    await assert.rejects(() => PawnService.submitApplication(app.id, customer.id));

    for (const angle of [
      ItemPhotoType.FRONT,
      ItemPhotoType.BACK,
      ItemPhotoType.LEFT,
      ItemPhotoType.RIGHT,
    ]) {
      await PawnService.addPhoto({
        itemId: item.id,
        actorId: customer.id,
        type: angle,
        fileUrl: `x1-${angle}.webp`,
        fileHash: `sha256-${angle}`,
      });
    }

    await PawnService.submitApplication(app.id, customer.id);
    await PawnService.startReview(app.id, staff.id);

    const val = await ValuationService.createValuation({
      applicationId: app.id,
      itemId: item.id,
      appraiserId: appraiser.id,
      marketValue: 5000000,
      collateralValue: 3500000,
      maximumQardh: 2000000,
    });
    await ValuationService.submitValuation(val.id, appraiser.id);

    // Segregation of Duties: Appraiser cannot approve own valuation
    await assert.rejects(() =>
      ValuationService.approveValuation(val.id, appraiser.id, 1000000)
    );

    await ValuationService.approveValuation(val.id, admin.id, 1000000);

    // Server computes Ujrah (30 days * 5000 = 150,000) + Admin (50,000) = 200,000 -> Total 1,200,000
    const approvalRes = await ApprovalService.approveApplication({
      applicationId: app.id,
      adminId: admin.id,
      approvedQardh: 1000000,
    });
    assert.equal(approvalRes.application.status, ApplicationStatus.WAITING_FOR_DELIVERY);
    assert.equal(approvalRes.feeSnapshots.length, 2);
    assert.equal(approvalRes.deadline.type, DeadlineType.ARRIVAL);

    await HandoverService.receiveItem({
      applicationId: app.id,
      operatorId: warehouse.id,
      condition: ItemCondition.GOOD,
      photos: [],
      storageLocationId: storageLoc.id,
      customerConfirmed: true,
    });

    const { agreement } = await AgreementService.createAgreement({
      applicationId: app.id,
      actorId: staff.id,
    });
    assert.equal(eq(agreement.qardhAmount, dec(1000000)), true);
    assert.equal(eq(agreement.ujrahAmount, dec(150000)), true);
    assert.equal(eq(agreement.administrativeFee, dec(50000)), true);
    assert.equal(eq(agreement.totalRepaymentAmount, dec(1200000)), true);

    await AgreementService.signAgreement({
      agreementId: agreement.id,
      partyType: ContractPartyType.CUSTOMER,
      signerName: "Budi Santoso",
      signerUserId: customer.id,
      signatureType: SignatureType.ELECTRONIC,
    });
    const finalSign = await AgreementService.signAgreement({
      agreementId: agreement.id,
      partyType: ContractPartyType.COMPANY,
      signerName: "Staff",
      signerUserId: staff.id,
      signatureType: SignatureType.ELECTRONIC,
    });
    assert.equal(finalSign.fullySigned, true);

    const disb = await DisbursementService.createAndExecuteDisbursement({
      applicationId: app.id,
      cashierId: cashier.id,
      method: DisbursementMethod.CASH,
    });
    assert.equal(disb.application.status, ApplicationStatus.ACTIVE);

    // Regression test for string Decimal comparison bug: 90,000 < 1,200,000 MUST NOT settle!
    const p1 = await PaymentService.createPayment({
      applicationId: app.id,
      customerId: customer.id,
      type: PaymentType.OTHER,
      amount: 90000,
      method: PaymentMethod.CASH,
    });
    const v1 = await PaymentService.verifyPayment({
      paymentId: p1.id,
      verifiedById: cashier.id,
      status: "VERIFIED",
    });
    assert.equal(v1.isPaidOff, false);
    assert.equal(eq(v1.settlement!.remainingAmount, dec(1110000)), true);
    assert.equal(v1.settlement!.settledAt, null);

    // Overpayment MUST be rejected
    await assert.rejects(() =>
      PaymentService.createPayment({
        applicationId: app.id,
        customerId: customer.id,
        type: PaymentType.OTHER,
        amount: 2000000,
        method: PaymentMethod.CASH,
      })
    );

    // Pay exact remaining balance 1,110,000 -> PAID_OFF
    const p2 = await PaymentService.createPayment({
      applicationId: app.id,
      customerId: customer.id,
      type: PaymentType.OTHER,
      amount: 1110000,
      method: PaymentMethod.BANK_TRANSFER,
    });
    const v2 = await PaymentService.verifyPayment({
      paymentId: p2.id,
      verifiedById: cashier.id,
      status: "VERIFIED",
    });
    assert.equal(v2.isPaidOff, true);
    assert.equal(eq(v2.settlement!.remainingAmount, dec(0)), true);

    // Outgoing inspection & Item Release -> COMPLETED
    const rel = await SettlementService.releaseItem({
      applicationId: app.id,
      operatorId: warehouse.id,
      condition: ItemCondition.GOOD,
      customerConfirmed: true,
    });
    assert.equal(rel.application.status, ApplicationStatus.COMPLETED);
    assert.ok(rel.application.completedAt);

    const refreshedItem = await prisma.pawnItem.findUniqueOrThrow({ where: { id: item.id } });
    assert.equal(refreshedItem.status, StorageStatus.RELEASED);
  });

  // 3. Default -> Settlement -> Auction -> Bid/Outbid -> Close -> Winner Payment (+ Surplus) -> Delivery -> COMPLETED
  await test("Default -> Settlement -> Auction -> Outbid -> Surplus Settlement -> Delivery -> COMPLETED", async () => {
    const { app, item } = await createApprovedActiveLoan({ ...ctx, qardh: 500000 });

    // Backdate MATURITY deadline by 15 days (past 7-day grace period)
    await prisma.deadline.updateMany({
      where: { applicationId: app.id, type: DeadlineType.MATURITY },
      data: { dueAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) },
    });

    const defaultRes = await runDefaultChecker();
    assert.ok(defaultRes.defaulted >= 1);

    const defaultedApp = await prisma.pawnApplication.findUniqueOrThrow({ where: { id: app.id } });
    assert.equal(defaultedApp.status, ApplicationStatus.DEFAULTED);

    // Item must STILL be STORED (NOT LOST!)
    const storedItem = await prisma.pawnItem.findUniqueOrThrow({ where: { id: item.id } });
    assert.equal(storedItem.status, StorageStatus.STORED);

    // Move DEFAULTED -> SETTLEMENT
    await SettlementService.initiateDefaultSettlement({
      applicationId: app.id,
      actorId: admin.id,
    });

    const now = new Date();
    const auction = await AuctionService.createAuction({
      branchId: branch.id,
      title: "Lelang Syariah Uji Otomatis",
      startAt: new Date(now.getTime() - 60_000),
      endAt: new Date(now.getTime() + 3600_000),
      createdById: auctionAdmin.id,
      items: [{ itemId: item.id, startingPrice: 600000, reservePrice: 700000 }],
    });
    assert.ok(auction);
    const auctionItemId = auction.items[0].id;

    await AuctionService.openAuction(auction.id, auctionAdmin.id);

    // Owner cannot bid on own item
    await assert.rejects(() =>
      AuctionService.placeBid({
        auctionItemId,
        bidderId: customer.id,
        amount: 750000,
      })
    );

    // Bidder 1 bids 750,000
    await AuctionService.placeBid({
      auctionItemId,
      bidderId: staff.id,
      amount: 750000,
    });

    // Bidder 2 outbids with 900,000 (> total debt 700,000 => surplus 200,000!)
    await AuctionService.placeBid({
      auctionItemId,
      bidderId: accountant.id,
      amount: 900000,
    });

    const outbidNotif = await prisma.notification.findFirst({
      where: {
        userId: staff.id,
        relatedEntityId: auctionItemId,
        title: { contains: "Outbid" },
      },
    });
    assert.ok(outbidNotif, "Previous bidder should receive Outbid notification");

    const closeRes = await AuctionService.closeAuction(auction.id, auctionAdmin.id);
    assert.equal(closeRes.settlements.length, 1);
    const auctionSettlementId = closeRes.settlements[0].id;

    // Delivering before payment MUST fail
    await assert.rejects(() =>
      AuctionService.deliverAuctionItem({
        settlementId: auctionSettlementId,
        operatorId: warehouse.id,
        condition: ItemCondition.GOOD,
      })
    );

    // Verify winner payment 900,000 (debt 700,000 -> customer surplus 200,000)
    const payRes = await AuctionService.verifyAuctionPayment({
      settlementId: auctionSettlementId,
      actorId: cashier.id,
      paymentAmount: 900000,
      paymentMethod: PaymentMethod.BANK_TRANSFER,
    });
    assert.equal(payRes.surplusForCustomer, "200000.00");

    // Deliver item to winner -> COMPLETED
    const delivRes = await AuctionService.deliverAuctionItem({
      settlementId: auctionSettlementId,
      operatorId: warehouse.id,
      condition: ItemCondition.GOOD,
    });
    assert.equal(delivRes.application.status, ApplicationStatus.COMPLETED);
  });

  // 4. 3-Day Delivery Deadline Expiry Test
  await test("Delivery Deadline Checker expires WAITING_FOR_DELIVERY past 3 days", async () => {
    const app = await PawnService.createApplication({
      customerId: customer.id,
      branchId: branch.id,
      requestedDurationDays: 30,
    });
    const item = await PawnService.addItem({
      applicationId: app.id,
      actorId: customer.id,
      category: ItemCategory.GOLD,
      name: "Emas Antam 5g",
      condition: ItemCondition.NEW,
    });
    for (const angle of [
      ItemPhotoType.FRONT,
      ItemPhotoType.BACK,
      ItemPhotoType.LEFT,
      ItemPhotoType.RIGHT,
    ]) {
      await PawnService.addPhoto({
        itemId: item.id,
        actorId: customer.id,
        type: angle,
        fileUrl: `gold-${angle}.webp`,
      });
    }
    await PawnService.submitApplication(app.id, customer.id);
    await PawnService.startReview(app.id, staff.id);
    const val = await ValuationService.createValuation({
      applicationId: app.id,
      itemId: item.id,
      appraiserId: appraiser.id,
      marketValue: 5000000,
      collateralValue: 4500000,
      maximumQardh: 3500000,
    });
    await ValuationService.submitValuation(val.id, appraiser.id);
    await ValuationService.approveValuation(val.id, admin.id, 3000000);
    await ApprovalService.approveApplication({
      applicationId: app.id,
      adminId: admin.id,
      approvedQardh: 3000000,
    });

    // Backdate ARRIVAL deadline
    await prisma.deadline.updateMany({
      where: { applicationId: app.id, type: DeadlineType.ARRIVAL },
      data: { dueAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000) },
    });

    const expRes = await runDeliveryDeadlineChecker();
    assert.ok(expRes.expired >= 1);

    const expiredApp = await prisma.pawnApplication.findUniqueOrThrow({ where: { id: app.id } });
    assert.equal(expiredApp.status, ApplicationStatus.EXPIRED);
  });

  // 5. Reconciliation Balance Test
  await test("Double-Entry Accounting & Cash Reconciliation is 100% balanced with 0 discrepancies", async () => {
    const recon = await AccountingService.runReconciliation(branch.id);
    assert.equal(recon.summary.journalBalanced, true, "Total Debit must equal Total Credit");
    assert.equal(recon.summary.discrepancyCount, 0, JSON.stringify(recon.discrepancies));
  });

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  await prisma.$disconnect();
  if (failed > 0) process.exit(1);
}

main().catch(async (err) => {
  console.error("Test runner fatal error:", err);
  await prisma.$disconnect();
  process.exit(1);
});

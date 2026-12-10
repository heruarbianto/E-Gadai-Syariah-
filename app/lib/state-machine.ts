import { Prisma } from "@/generated/prisma/client";
import { ApplicationStatus } from "@/generated/prisma/enums";

/**
 * Valid state transitions per AlurProject.docx Section 2:
 * DRAFT -> SUBMITTED -> UNDER_REVIEW -> APPROVED -> WAITING_FOR_DELIVERY
 *   -> ITEM_RECEIVED -> AGREEMENT_SIGNED -> DISBURSED -> ACTIVE
 * ACTIVE -> PARTIALLY_PAID -> PAID_OFF -> COMPLETED
 * ACTIVE -> DEFAULTED -> SETTLEMENT -> AUCTION -> COMPLETED
 * SUBMITTED / UNDER_REVIEW -> REJECTED
 * WAITING_FOR_DELIVERY -> EXPIRED
 */
export const ALLOWED_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  [ApplicationStatus.DRAFT]: [ApplicationStatus.SUBMITTED, ApplicationStatus.CANCELLED],
  [ApplicationStatus.SUBMITTED]: [
    ApplicationStatus.UNDER_REVIEW,
    ApplicationStatus.REJECTED,
    ApplicationStatus.CANCELLED,
  ],
  [ApplicationStatus.UNDER_REVIEW]: [
    ApplicationStatus.APPROVED,
    ApplicationStatus.REJECTED,
    ApplicationStatus.NEED_REVISION,
  ],
  [ApplicationStatus.NEED_REVISION]: [
    ApplicationStatus.SUBMITTED,
    ApplicationStatus.CANCELLED,
  ],
  [ApplicationStatus.APPROVED]: [ApplicationStatus.WAITING_FOR_DELIVERY],
  [ApplicationStatus.WAITING_FOR_DELIVERY]: [
    ApplicationStatus.ITEM_RECEIVED,
    ApplicationStatus.EXPIRED,
    ApplicationStatus.CANCELLED,
  ],
  [ApplicationStatus.ITEM_RECEIVED]: [ApplicationStatus.AGREEMENT_SIGNED],
  [ApplicationStatus.AGREEMENT_SIGNED]: [ApplicationStatus.DISBURSED],
  [ApplicationStatus.DISBURSED]: [ApplicationStatus.ACTIVE],
  [ApplicationStatus.ACTIVE]: [
    ApplicationStatus.PARTIALLY_PAID,
    ApplicationStatus.PAID_OFF,
    ApplicationStatus.DEFAULTED,
  ],
  [ApplicationStatus.PARTIALLY_PAID]: [
    ApplicationStatus.PARTIALLY_PAID,
    ApplicationStatus.PAID_OFF,
    ApplicationStatus.DEFAULTED,
  ],
  [ApplicationStatus.PAID_OFF]: [ApplicationStatus.COMPLETED],
  [ApplicationStatus.DEFAULTED]: [
    ApplicationStatus.SETTLEMENT,
    ApplicationStatus.PARTIALLY_PAID,
    ApplicationStatus.PAID_OFF,
  ],
  [ApplicationStatus.SETTLEMENT]: [
    ApplicationStatus.AUCTION,
    ApplicationStatus.PAID_OFF,
    ApplicationStatus.COMPLETED,
  ],
  [ApplicationStatus.AUCTION]: [ApplicationStatus.COMPLETED],
  [ApplicationStatus.REJECTED]: [],
  [ApplicationStatus.EXPIRED]: [],
  [ApplicationStatus.CANCELLED]: [],
  [ApplicationStatus.COMPLETED]: [],
};

export function canTransition(
  from: ApplicationStatus,
  to: ApplicationStatus
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(
  from: ApplicationStatus,
  to: ApplicationStatus
): void {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid status transition from ${from} to ${to}`);
  }
}

export async function transitionApplicationStatus(
  tx: Prisma.TransactionClient,
  params: {
    applicationId: string;
    fromStatus: ApplicationStatus;
    toStatus: ApplicationStatus;
    changedById?: string | null;
    notes?: string;
    extraData?: Prisma.PawnApplicationUpdateInput;
  }
) {
  assertTransition(params.fromStatus, params.toStatus);

  const updateData: Prisma.PawnApplicationUpdateInput = {
    status: params.toStatus,
    ...(params.toStatus === ApplicationStatus.COMPLETED
      ? { completedAt: new Date() }
      : {}),
    ...params.extraData,
  };

  const updated = await tx.pawnApplication.update({
    where: { id: params.applicationId },
    data: updateData,
  });

  await tx.applicationStatusHistory.create({
    data: {
      applicationId: params.applicationId,
      fromStatus: params.fromStatus,
      toStatus: params.toStatus,
      changedById: params.changedById ?? null,
      notes: params.notes,
    },
  });

  return updated;
}

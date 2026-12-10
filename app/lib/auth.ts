import { NextRequest } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { hashSessionToken } from "@/app/lib/session";
import { UserRole, UserStatus } from "@/generated/prisma/enums";

export interface AuthenticatedUser {
  id: string;
  email: string;
  phone: string;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  roles: Array<{ role: UserRole; branchId: string | null }>;
  primaryRole: UserRole;
  primaryBranchId: string | null;
  branchIds: string[];
  permissions: string[];
  profile: {
    id: string;
    fullName: string;
    nik: string | null;
    isComplete: boolean;
    profilePhotoUrl: string | null;
  } | null;
}

export type AuthResult =
  | { authenticated: true; user: AuthenticatedUser; sessionId: string }
  | { authenticated: false; error: string; status: 401 | 403 };

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  [UserRole.SUPER_ADMIN]: [
    "COMPANY_READ", "COMPANY_WRITE", "COMPANY_DELETE",
    "BRANCH_READ", "BRANCH_WRITE", "BRANCH_DELETE",
    "USER_READ", "USER_WRITE", "USER_DELETE",
    "ROLE_READ", "ROLE_WRITE", "ROLE_DELETE",
    "CUSTOMER_READ", "CUSTOMER_WRITE", "CUSTOMER_DELETE",
    "KYC_READ", "KYC_VERIFY",
    "APPLICATION_READ", "APPLICATION_WRITE", "APPLICATION_DELETE",
    "APPLICATION_REVIEW", "APPLICATION_APPROVE", "APPLICATION_REJECT",
    "VALUATION_READ", "VALUATION_WRITE", "VALUATION_APPROVE",
    "AGREEMENT_READ", "AGREEMENT_WRITE", "AGREEMENT_SIGN",
    "DISBURSEMENT_READ", "DISBURSEMENT_WRITE", "DISBURSEMENT_APPROVE",
    "PAYMENT_READ", "PAYMENT_WRITE", "PAYMENT_VERIFY",
    "SETTLEMENT_READ", "SETTLEMENT_WRITE", "SETTLEMENT_PROCESS",
    "HANDOVER_READ", "HANDOVER_WRITE", "HANDOVER_CONFIRM",
    "RELEASE_READ", "RELEASE_WRITE", "RELEASE_CONFIRM",
    "AUCTION_READ", "AUCTION_WRITE", "AUCTION_PUBLISH", "AUCTION_SETTLE", "AUCTION_BID",
    "WAREHOUSE_READ", "WAREHOUSE_WRITE", "WAREHOUSE_MOVE",
    "FEE_READ", "FEE_WRITE",
    "ACCOUNTING_READ", "ACCOUNTING_WRITE",
    "REPORT_READ", "REPORT_EXPORT",
    "AUDIT_READ",
    "NOTIFICATION_READ", "NOTIFICATION_WRITE",
    "SETTINGS_READ", "SETTINGS_WRITE",
    "PROFILE_READ", "PROFILE_WRITE",
  ],
  [UserRole.ADMIN]: [
    "BRANCH_READ", "BRANCH_WRITE",
    "USER_READ", "USER_WRITE",
    "ROLE_READ", "ROLE_WRITE",
    "CUSTOMER_READ", "CUSTOMER_WRITE",
    "KYC_READ", "KYC_VERIFY",
    "APPLICATION_READ", "APPLICATION_WRITE",
    "APPLICATION_REVIEW", "APPLICATION_APPROVE", "APPLICATION_REJECT",
    "VALUATION_READ", "VALUATION_WRITE", "VALUATION_APPROVE",
    "AGREEMENT_READ", "AGREEMENT_WRITE", "AGREEMENT_SIGN",
    "DISBURSEMENT_READ", "DISBURSEMENT_WRITE", "DISBURSEMENT_APPROVE",
    "PAYMENT_READ", "PAYMENT_WRITE", "PAYMENT_VERIFY",
    "SETTLEMENT_READ", "SETTLEMENT_WRITE", "SETTLEMENT_PROCESS",
    "HANDOVER_READ", "HANDOVER_WRITE", "HANDOVER_CONFIRM",
    "RELEASE_READ", "RELEASE_WRITE", "RELEASE_CONFIRM",
    "AUCTION_READ", "AUCTION_WRITE", "AUCTION_PUBLISH", "AUCTION_SETTLE",
    "WAREHOUSE_READ", "WAREHOUSE_WRITE", "WAREHOUSE_MOVE",
    "FEE_READ", "FEE_WRITE",
    "ACCOUNTING_READ", "ACCOUNTING_WRITE",
    "REPORT_READ", "REPORT_EXPORT",
    "AUDIT_READ",
    "NOTIFICATION_READ", "NOTIFICATION_WRITE",
    "SETTINGS_READ", "SETTINGS_WRITE",
    "PROFILE_READ", "PROFILE_WRITE",
  ],
  [UserRole.STAFF]: [
    "CUSTOMER_READ", "CUSTOMER_WRITE",
    "APPLICATION_READ", "APPLICATION_WRITE", "APPLICATION_REVIEW",
    "VALUATION_READ",
    "AGREEMENT_READ", "AGREEMENT_WRITE", "AGREEMENT_SIGN",
    "HANDOVER_READ", "HANDOVER_WRITE", "HANDOVER_CONFIRM",
    "RELEASE_READ", "RELEASE_WRITE", "RELEASE_CONFIRM",
    "WAREHOUSE_READ", "WAREHOUSE_WRITE",
    "PAYMENT_READ",
    "SETTLEMENT_READ",
    "NOTIFICATION_READ",
    "PROFILE_READ", "PROFILE_WRITE",
  ],
  [UserRole.APPRAISER]: [
    "CUSTOMER_READ",
    "APPLICATION_READ", "APPLICATION_REVIEW",
    "VALUATION_READ", "VALUATION_WRITE",
    "AGREEMENT_READ",
    "WAREHOUSE_READ",
    "NOTIFICATION_READ",
    "PROFILE_READ", "PROFILE_WRITE",
  ],
  [UserRole.CASHIER]: [
    "CUSTOMER_READ",
    "APPLICATION_READ",
    "AGREEMENT_READ",
    "DISBURSEMENT_READ", "DISBURSEMENT_WRITE", "DISBURSEMENT_APPROVE",
    "PAYMENT_READ", "PAYMENT_WRITE", "PAYMENT_VERIFY",
    "SETTLEMENT_READ", "SETTLEMENT_WRITE", "SETTLEMENT_PROCESS",
    "RELEASE_READ",
    "NOTIFICATION_READ",
    "PROFILE_READ", "PROFILE_WRITE",
  ],
  [UserRole.WAREHOUSE]: [
    "CUSTOMER_READ",
    "APPLICATION_READ",
    "AGREEMENT_READ",
    "HANDOVER_READ", "HANDOVER_WRITE", "HANDOVER_CONFIRM",
    "RELEASE_READ", "RELEASE_WRITE", "RELEASE_CONFIRM",
    "WAREHOUSE_READ", "WAREHOUSE_WRITE", "WAREHOUSE_MOVE",
    "AUCTION_READ",
    "NOTIFICATION_READ",
    "PROFILE_READ", "PROFILE_WRITE",
  ],
  [UserRole.AUCTION_ADMIN]: [
    "CUSTOMER_READ",
    "APPLICATION_READ",
    "AGREEMENT_READ",
    "AUCTION_READ", "AUCTION_WRITE", "AUCTION_PUBLISH", "AUCTION_SETTLE",
    "WAREHOUSE_READ",
    "SETTLEMENT_READ", "SETTLEMENT_PROCESS",
    "NOTIFICATION_READ",
    "PROFILE_READ", "PROFILE_WRITE",
  ],
  [UserRole.ACCOUNTANT]: [
    "CUSTOMER_READ",
    "APPLICATION_READ",
    "AGREEMENT_READ",
    "DISBURSEMENT_READ",
    "PAYMENT_READ",
    "SETTLEMENT_READ",
    "AUCTION_READ",
    "FEE_READ", "FEE_WRITE",
    "ACCOUNTING_READ", "ACCOUNTING_WRITE",
    "REPORT_READ", "REPORT_EXPORT",
    "AUDIT_READ",
    "NOTIFICATION_READ",
    "PROFILE_READ", "PROFILE_WRITE",
  ],
  [UserRole.CUSTOMER]: [
    "PROFILE_READ", "PROFILE_WRITE",
    "APPLICATION_READ", "APPLICATION_WRITE",
    "AGREEMENT_READ", "AGREEMENT_SIGN",
    "HANDOVER_CONFIRM",
    "PAYMENT_READ", "PAYMENT_WRITE",
    "SETTLEMENT_READ",
    "AUCTION_READ", "AUCTION_BID",
    "NOTIFICATION_READ",
  ],
};

const ROLE_PRIORITY: Record<UserRole, number> = {
  [UserRole.SUPER_ADMIN]: 100,
  [UserRole.ADMIN]: 90,
  [UserRole.ACCOUNTANT]: 80,
  [UserRole.AUCTION_ADMIN]: 70,
  [UserRole.APPRAISER]: 60,
  [UserRole.CASHIER]: 50,
  [UserRole.STAFF]: 40,
  [UserRole.WAREHOUSE]: 30,
  [UserRole.CUSTOMER]: 10,
};

export function extractSessionToken(request: NextRequest): string | null {
  const sessionCookie = request.cookies.get("session")?.value;
  if (sessionCookie) return sessionCookie;

  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  return null;
}

export async function authenticateRequest(
  request: NextRequest
): Promise<AuthResult> {
  const token = extractSessionToken(request);

  if (!token) {
    return { authenticated: false, error: "Autentikasi diperlukan.", status: 401 };
  }

  const tokenHash = hashSessionToken(token);

  const session = await prisma.userSession.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          roles: {
            select: { role: true, branchId: true },
          },
          profile: {
            select: {
              id: true,
              fullName: true,
              nik: true,
              isComplete: true,
              profilePhotoUrl: true,
            },
          },
        },
      },
    },
  });

  if (!session || session.revokedAt !== null) {
    return { authenticated: false, error: "Sesi tidak valid atau telah dicabut.", status: 401 };
  }

  if (session.expiresAt <= new Date()) {
    await prisma.userSession
      .update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      })
      .catch(() => {});
    return { authenticated: false, error: "Sesi telah kedaluwarsa.", status: 401 };
  }

  const user = session.user;

  if (
    user.deletedAt !== null ||
    user.status === UserStatus.DELETED ||
    user.status === UserStatus.SUSPENDED ||
    user.status === UserStatus.BLOCKED
  ) {
    return {
      authenticated: false,
      error: "Akun Anda dinonaktifkan atau diblokir. Hubungi administrator.",
      status: 403,
    };
  }

  // Fallback to CUSTOMER role if legacy self-registered user has no assignment yet
  const roles =
    user.roles.length > 0
      ? user.roles.map((r) => ({ role: r.role, branchId: r.branchId }))
      : [{ role: UserRole.CUSTOMER, branchId: null }];

  let primaryRole: UserRole = UserRole.CUSTOMER;
  let primaryBranchId: string | null = null;
  const permissionSet = new Set<string>();
  const branchSet = new Set<string>();

  for (const r of roles) {
    const perms = ROLE_PERMISSIONS[r.role] ?? [];
    for (const p of perms) permissionSet.add(p);
    if (r.branchId) branchSet.add(r.branchId);

    if (ROLE_PRIORITY[r.role] >= ROLE_PRIORITY[primaryRole]) {
      primaryRole = r.role;
      primaryBranchId = r.branchId;
    }
  }

  return {
    authenticated: true,
    sessionId: session.id,
    user: {
      id: user.id,
      email: user.email,
      phone: user.phone,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      roles,
      primaryRole,
      primaryBranchId,
      branchIds: Array.from(branchSet),
      permissions: Array.from(permissionSet),
      profile: user.profile,
    },
  };
}

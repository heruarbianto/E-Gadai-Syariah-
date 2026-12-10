import { NextRequest, NextResponse } from "next/server";
import { UserRole, UserStatus } from "@/generated/prisma/enums";
import {
  authenticateRequest as baseAuthenticate,
  AuthenticatedUser,
  ROLE_PERMISSIONS,
} from "@/app/lib/auth";

export { ROLE_PERMISSIONS };
export type { AuthenticatedUser };

export const STAFF_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.STAFF,
  UserRole.APPRAISER,
  UserRole.CASHIER,
  UserRole.WAREHOUSE,
  UserRole.AUCTION_ADMIN,
  UserRole.ACCOUNTANT,
];

export interface AuthGuardOptions {
  /** Allow PENDING users (e.g. profile completion, KYC upload, dashboard overview) */
  allowPending?: boolean;
  /** Require at least one of these roles */
  roles?: UserRole[];
  /** Require a specific permission string */
  permission?: string;
}

export type AuthGuardResult =
  | { ok: true; user: AuthenticatedUser; sessionId: string }
  | { ok: false; response: NextResponse };

export function hasRole(user: AuthenticatedUser | undefined, role: UserRole): boolean {
  if (!user) return false;
  return user.roles.some((r) => r.role === role);
}

export function hasAnyRole(user: AuthenticatedUser | undefined, roles: UserRole[]): boolean {
  if (!user) return false;
  return user.roles.some((r) => roles.includes(r.role));
}

export function hasPermission(user: AuthenticatedUser | undefined, permission: string): boolean {
  if (!user) return false;
  return user.permissions.includes(permission);
}

export function isStaffUser(user: AuthenticatedUser | undefined): boolean {
  return hasAnyRole(user, STAFF_ROLES);
}

export function isSuperAdmin(user: AuthenticatedUser | undefined): boolean {
  return hasRole(user, UserRole.SUPER_ADMIN);
}

export function canAccessBranch(user: AuthenticatedUser | undefined, branchId: string): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  return user.branchIds.includes(branchId);
}

export function getBranchWhereClause(
  user: AuthenticatedUser
): { branchId?: { in: string[] } | string } | null {
  if (isSuperAdmin(user)) {
    return {};
  }
  if (user.branchIds.length === 0) {
    return null; // No branch assigned -> deny all branch queries
  }
  if (user.branchIds.length === 1) {
    return { branchId: user.branchIds[0] };
  }
  return { branchId: { in: user.branchIds } };
}

export async function requireAuth(
  request: NextRequest,
  options: AuthGuardOptions = {}
): Promise<AuthGuardResult> {
  const result = await baseAuthenticate(request);

  if (!result.authenticated) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: result.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: result.error },
        { status: result.status }
      ),
    };
  }

  const { user, sessionId } = result;

  if (!options.allowPending && user.status !== UserStatus.ACTIVE) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "ACCOUNT_INACTIVE",
          message:
            "Akun Anda belum aktif. Lengkapi profil dan selesaikan verifikasi KYC terlebih dahulu.",
        },
        { status: 403 }
      ),
    };
  }

  if (options.roles && options.roles.length > 0 && !hasAnyRole(user, options.roles)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "FORBIDDEN",
          message: `Akses ditolak. Diperlukan role: ${options.roles.join(", ")}.`,
        },
        { status: 403 }
      ),
    };
  }

  if (options.permission && !hasPermission(user, options.permission)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "FORBIDDEN",
          message: `Akses ditolak. Diperlukan izin: ${options.permission}.`,
        },
        { status: 403 }
      ),
    };
  }

  return { ok: true, user, sessionId };
}

export function assertBranchAccessOrError(
  user: AuthenticatedUser,
  branchId: string
): NextResponse | null {
  if (canAccessBranch(user, branchId)) {
    return null;
  }
  return NextResponse.json(
    {
      error: "BRANCH_FORBIDDEN",
      message: "Anda tidak memiliki akses ke data cabang ini.",
    },
    { status: 403 }
  );
}

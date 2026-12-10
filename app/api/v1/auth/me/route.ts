import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/app/lib/auth/rbac";
import { prisma } from "@/app/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const { user } = auth;

    const identityDocs = await prisma.identityDocument.findMany({
      where: { userId: user.id },
      select: { verificationStatus: true, type: true, rejectionReason: true },
    });

    const ktpVerified = identityDocs.some(
      (doc) => doc.type === "KTP" && doc.verificationStatus === "VERIFIED"
    );
    const selfieVerified = identityDocs.some(
      (doc) => doc.type === "SELFIE_WITH_KTP" && doc.verificationStatus === "VERIFIED"
    );
    const kycVerified = ktpVerified && selfieVerified;
    const kycPending =
      !kycVerified &&
      identityDocs.some((doc) => doc.verificationStatus === "PENDING");
    const kycRejected =
      !kycVerified &&
      !kycPending &&
      identityDocs.some((doc) => doc.verificationStatus === "REJECTED");

    const profileComplete = user.profile?.isComplete === true;

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.profile?.fullName ?? user.email.split("@")[0] ?? "User",
        phone: user.phone,
        status: user.status,
        kycVerified,
        kycPending,
        kycRejected,
        profileComplete,
        roles: user.roles,
        primaryRole: user.primaryRole,
        primaryBranchId: user.primaryBranchId,
        branchIds: user.branchIds,
        permissions: user.permissions,
        profile: user.profile
          ? {
              fullName: user.profile.fullName,
              nik: user.profile.nik,
              avatarUrl: user.profile.profilePhotoUrl,
              isComplete: user.profile.isComplete,
            }
          : undefined,
      },
    });
  } catch (error) {
    console.error("Auth me error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Authentication failed" },
      { status: 500 }
    );
  }
}

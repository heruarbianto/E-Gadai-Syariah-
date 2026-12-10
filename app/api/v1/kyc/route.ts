import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/app/lib/auth/rbac";
import { KycService } from "@/app/lib/services/kyc.service";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const documents = await KycService.getUserDocuments(auth.user.id);
    const isComplete = await KycService.checkKycComplete(auth.user.id);

    return NextResponse.json({
      documents: documents.map((d) => ({
        id: d.id,
        type: d.type,
        documentNumber: d.documentNumber,
        verificationStatus: d.verificationStatus,
        rejectionReason: d.rejectionReason,
        verifiedAt: d.verifiedAt,
        createdAt: d.createdAt,
        downloadUrl: `/api/v1/kyc/documents/${d.id}`,
      })),
      isComplete,
    });
  } catch (error) {
    console.error("Get KYC Error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal memuat dokumen KYC" },
      { status: 500 }
    );
  }
}

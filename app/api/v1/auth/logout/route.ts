import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { hashSessionToken, getSessionCookieOptions } from "@/app/lib/session";
import { extractSessionToken } from "@/app/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const token = extractSessionToken(request);

    if (token) {
      const tokenHash = hashSessionToken(token);
      const session = await prisma.userSession.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, revokedAt: true },
      });

      if (session && !session.revokedAt) {
        await prisma.$transaction(async (tx) => {
          await tx.userSession.update({
            where: { id: session.id },
            data: { revokedAt: new Date() },
          });
          await tx.auditLog.create({
            data: {
              actorId: session.userId,
              action: "LOGOUT",
              entityType: "UserSession",
              entityId: session.id,
            },
          });
        });
      }
    }

    const response = NextResponse.json(
      { message: "Logout berhasil.", code: "LOGOUT_SUCCESS" },
      { status: 200 }
    );

    response.cookies.set(getSessionCookieOptions(new Date(0), ""));

    return response;
  } catch (error) {
    console.error("LOGOUT_ERROR:", error);
    return NextResponse.json(
      { message: "Terjadi kesalahan saat logout.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}

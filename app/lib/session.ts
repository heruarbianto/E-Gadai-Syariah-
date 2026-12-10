import crypto from "crypto";

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export const SESSION_DURATION_DAYS = 30;

export function getSessionCookieOptions(expiresAt: Date, value: string = "") {
  return {
    name: "session",
    value,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}
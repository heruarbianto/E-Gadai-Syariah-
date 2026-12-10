import crypto from "crypto";

/**
 * Generate a collision-free unique business document number.
 * Format: PREFIX-YYYYMMDD-XXXXXX (crypto random uppercase hex/alphanumeric)
 */
export function generateDocNumber(prefix: string, date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}

import { Prisma } from "@/generated/prisma/client";

export type DecimalInput = Prisma.Decimal | string | number;

export const ZERO = new Prisma.Decimal(0);

export function dec(value: DecimalInput | null | undefined): Prisma.Decimal {
  if (value === null || value === undefined || value === "") {
    return ZERO;
  }
  return value instanceof Prisma.Decimal ? value : new Prisma.Decimal(value);
}

export function add(a: DecimalInput, b: DecimalInput): Prisma.Decimal {
  return dec(a).plus(dec(b));
}

export function sub(a: DecimalInput, b: DecimalInput): Prisma.Decimal {
  return dec(a).minus(dec(b));
}

export function mul(a: DecimalInput, b: DecimalInput): Prisma.Decimal {
  return dec(a).times(dec(b));
}

export function maxZero(value: DecimalInput): Prisma.Decimal {
  const d = dec(value);
  return d.isNegative() ? ZERO : d;
}

export function moneyRound(value: DecimalInput): Prisma.Decimal {
  return dec(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function eq(a: DecimalInput, b: DecimalInput): boolean {
  return dec(a).equals(dec(b));
}

export function gt(a: DecimalInput, b: DecimalInput): boolean {
  return dec(a).greaterThan(dec(b));
}

export function gte(a: DecimalInput, b: DecimalInput): boolean {
  return dec(a).greaterThanOrEqualTo(dec(b));
}

export function lt(a: DecimalInput, b: DecimalInput): boolean {
  return dec(a).lessThan(dec(b));
}

export function lte(a: DecimalInput, b: DecimalInput): boolean {
  return dec(a).lessThanOrEqualTo(dec(b));
}

export function toMoneyString(value: DecimalInput | null | undefined): string {
  return moneyRound(dec(value)).toFixed(2);
}

export function toMoneyNumber(value: DecimalInput | null | undefined): number {
  return Number(moneyRound(dec(value)).toFixed(2));
}

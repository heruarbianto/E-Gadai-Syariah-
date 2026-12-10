import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { requireAuth } from "@/app/lib/auth/rbac";
import {
  AuditAction,
  FeeCalculationType,
  FeeType,
  ItemCategory,
  UserRole,
} from "@/generated/prisma/enums";
import { dec } from "@/app/lib/money";

const createFeeRuleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(500).optional(),
  type: z.nativeEnum(FeeType),
  calculationType: z.nativeEnum(FeeCalculationType),
  itemCategory: z.nativeEnum(ItemCategory).nullable().optional(),
  durationDaysMin: z.number().int().positive().nullable().optional(),
  durationDaysMax: z.number().int().positive().nullable().optional(),
  fixedAmount: z.union([z.number().nonnegative(), z.string()]).nullable().optional(),
  amountPerDay: z.union([z.number().nonnegative(), z.string()]).nullable().optional(),
  amountPerPeriod: z.union([z.number().nonnegative(), z.string()]).nullable().optional(),
  effectiveFrom: z.string().datetime().optional(),
  effectiveUntil: z.string().datetime().nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAuth(request, { allowPending: true });
    if (!auth.ok) return auth.response;

    const rules = await prisma.feeRule.findMany({
      orderBy: [{ isActive: "desc" }, { type: "asc" }, { effectiveFrom: "desc" }],
    });

    return NextResponse.json({ feeRules: rules });
  } catch (error) {
    console.error("Get fee rules error:", error);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "Gagal mengambil aturan tarif" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.ACCOUNTANT],
    });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const parsed = createFeeRuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const rule = await prisma.$transaction(async (tx) => {
      const created = await tx.feeRule.create({
        data: {
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          type: parsed.data.type,
          calculationType: parsed.data.calculationType,
          itemCategory: parsed.data.itemCategory ?? null,
          durationDaysMin: parsed.data.durationDaysMin ?? null,
          durationDaysMax: parsed.data.durationDaysMax ?? null,
          fixedAmount:
            parsed.data.fixedAmount !== undefined && parsed.data.fixedAmount !== null
              ? dec(parsed.data.fixedAmount)
              : null,
          amountPerDay:
            parsed.data.amountPerDay !== undefined && parsed.data.amountPerDay !== null
              ? dec(parsed.data.amountPerDay)
              : null,
          amountPerPeriod:
            parsed.data.amountPerPeriod !== undefined && parsed.data.amountPerPeriod !== null
              ? dec(parsed.data.amountPerPeriod)
              : null,
          effectiveFrom: parsed.data.effectiveFrom
            ? new Date(parsed.data.effectiveFrom)
            : new Date(),
          effectiveUntil: parsed.data.effectiveUntil
            ? new Date(parsed.data.effectiveUntil)
            : null,
          isActive: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: auth.user.id,
          action: AuditAction.CREATE,
          entityType: "FeeRule",
          entityId: created.id,
          afterData: { name: created.name, type: created.type },
        },
      });

      return created;
    });

    return NextResponse.json({ feeRule: rule }, { status: 201 });
  } catch (error) {
    console.error("Create fee rule error:", error);
    return NextResponse.json(
      { error: "CREATE_FEE_RULE_FAILED", message: "Gagal membuat aturan tarif" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAuth(request, {
      roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.ACCOUNTANT],
    });
    if (!auth.ok) return auth.response;

    const body = await request.json();
    const id = typeof body?.id === "string" ? body.id : "";
    const isActive = typeof body?.isActive === "boolean" ? body.isActive : undefined;

    if (!id || isActive === undefined) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "id dan isActive wajib diisi" },
        { status: 400 }
      );
    }

    const updated = await prisma.feeRule.update({
      where: { id },
      data: { isActive },
    });

    return NextResponse.json({ feeRule: updated });
  } catch (error) {
    console.error("Update fee rule error:", error);
    return NextResponse.json(
      { error: "UPDATE_FAILED", message: "Gagal mengubah status aturan tarif" },
      { status: 400 }
    );
  }
}

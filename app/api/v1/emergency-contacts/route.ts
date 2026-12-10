import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { requireAuth } from "@/app/lib/auth/rbac";

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  relationship: z.string().trim().min(2).max(60),
  phone: z.string().trim().regex(/^\+?[0-9]{9,15}$/, "Format nomor telepon tidak valid"),
  address: z.string().trim().max(300).optional(),
});

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, { allowPending: true });
  if (!auth.ok) return auth.response;

  const contacts = await prisma.emergencyContact.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ emergencyContacts: contacts });
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, { allowPending: true });
  if (!auth.ok) return auth.response;

  const body = await request.json();
  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const contact = await prisma.emergencyContact.create({
    data: {
      userId: auth.user.id,
      name: parsed.data.name,
      relationship: parsed.data.relationship,
      phone: parsed.data.phone,
      address: parsed.data.address ?? null,
    },
  });

  return NextResponse.json({ emergencyContact: contact }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request, { allowPending: true });
  if (!auth.ok) return auth.response;

  const id = request.nextUrl.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "id wajib diisi" }, { status: 400 });
  }

  await prisma.emergencyContact.deleteMany({
    where: { id, userId: auth.user.id },
  });

  return NextResponse.json({ success: true });
}

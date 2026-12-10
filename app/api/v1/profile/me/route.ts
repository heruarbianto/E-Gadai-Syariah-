
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { authenticateRequest } from "@/app/lib/auth";
import { Gender, Prisma } from "@/generated/prisma/client";


function jsonResponse(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}





// Lengkapi / ubah profile

const MAX_BODY_SIZE = 10 * 1024;

/**
 * Validasi tanggal lahir.
 *
 * Format input: YYYY-MM-DD
 * Tidak menerima tanggal yang tidak valid atau tanggal di masa depan.
 */
const birthDateSchema = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}$/,
    "Tanggal lahir harus menggunakan format YYYY-MM-DD."
  )
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);

    const date = new Date(Date.UTC(year, month - 1, day));

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, "Tanggal lahir tidak valid.")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const birthDate = Date.UTC(year, month - 1, day);

    const now = new Date();
    const today = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate()
    );

    return birthDate <= today;
  }, "Tanggal lahir tidak boleh di masa depan.");

/**
 * Schema validasi request PATCH.
 *
 * Field yang tidak dikirim tidak akan diubah.
 * Field nullable dapat dikirim null untuk menghapus nilainya.
 *
 * Field yang dikelola backend dan tidak boleh dikirim:
 * - id
 * - userId
 * - profilePhotoUrl
 * - isComplete
 * - completedAt
 * - createdAt
 * - updatedAt
 */
const profilePatchSchema = z
  .object({
    nik: z
      .string()
      .trim()
      .regex(/^\d{16}$/, "NIK harus terdiri dari 16 angka.")
      .nullable()
      .optional(),

    fullName: z
      .string()
      .trim()
      .min(1, "Nama lengkap wajib diisi.")
      .max(150, "Nama lengkap maksimal 150 karakter.")
      .optional(),

    birthPlace: z
      .string()
      .trim()
      .min(1, "Tempat lahir tidak boleh kosong.")
      .max(100, "Tempat lahir maksimal 100 karakter.")
      .nullable()
      .optional(),

    birthDate: birthDateSchema.nullable().optional(),

    gender: z
      .enum(["MALE", "FEMALE", "OTHER"])
      .nullable()
      .optional(),

    address: z
      .string()
      .trim()
      .min(1, "Alamat tidak boleh kosong.")
      .max(500, "Alamat maksimal 500 karakter.")
      .nullable()
      .optional(),

    province: z
      .string()
      .trim()
      .min(1, "Provinsi tidak boleh kosong.")
      .max(100, "Provinsi maksimal 100 karakter.")
      .nullable()
      .optional(),

    city: z
      .string()
      .trim()
      .min(1, "Kota atau kabupaten tidak boleh kosong.")
      .max(100, "Kota atau kabupaten maksimal 100 karakter.")
      .nullable()
      .optional(),

    district: z
      .string()
      .trim()
      .min(1, "Kecamatan tidak boleh kosong.")
      .max(100, "Kecamatan maksimal 100 karakter.")
      .nullable()
      .optional(),

    village: z
      .string()
      .trim()
      .min(1, "Kelurahan atau desa tidak boleh kosong.")
      .max(100, "Kelurahan atau desa maksimal 100 karakter.")
      .nullable()
      .optional(),

    postalCode: z
      .string()
      .trim()
      .regex(/^\d{5}$/, "Kode pos harus terdiri dari 5 angka.")
      .nullable()
      .optional(),

    occupation: z
      .string()
      .trim()
      .min(1, "Pekerjaan tidak boleh kosong.")
      .max(100, "Pekerjaan maksimal 100 karakter.")
      .nullable()
      .optional(),

    employerName: z
      .string()
      .trim()
      .min(1, "Nama perusahaan tidak boleh kosong.")
      .max(150, "Nama perusahaan maksimal 150 karakter.")
      .nullable()
      .optional(),

    monthlyIncome: z
      .string()
      .trim()
      .regex(
        /^(0|[1-9]\d{0,15})(\.\d{1,2})?$/,
        "Penghasilan harus berupa angka nonnegatif dengan maksimal 16 digit sebelum koma dan 2 digit desimal."
      )
      .nullable()
      .optional(),
  })
  .strict();

/**
 * Field yang digunakan untuk menghitung kelengkapan profil.
 */
type ProfileCompletionInput = {
  nik: string | null;
  fullName: string;
  birthPlace: string | null;
  birthDate: Date | null;
  gender: Gender | null;

  address: string | null;
  province: string | null;
  city: string | null;
  district: string | null;
  village: string | null;
  postalCode: string | null;

  occupation: string | null;
  employerName: string | null;
  monthlyIncome: Prisma.Decimal | null;
};

/**
 * Menentukan kelengkapan profil.
 *
 * Kebijakan pada implementasi ini:
 * 1. NIK wajib.
 * 2. Nama, tempat lahir, tanggal lahir, dan gender wajib.
 * 3. Alamat dan seluruh wilayah wajib.
 * 4. Kode pos wajib.
 * 5. Pekerjaan wajib.
 * 6. Nama tempat kerja wajib untuk pekerjaan karyawan tertentu.
 * 7. Penghasilan bulanan wajib.
 *
 * profilePhotoUrl tidak diwajibkan.
 */
function isProfileComplete(
  profile: ProfileCompletionInput
): boolean {
  const requiredTextFields = [
    profile.nik,
    profile.fullName,
    profile.birthPlace,
    profile.address,
    profile.province,
    profile.city,
    profile.district,
    profile.village,
    profile.postalCode,
    profile.occupation,
  ];

  const hasRequiredTextFields = requiredTextFields.every(
    (value) =>
      typeof value === "string" && value.trim().length > 0
  );

  if (!hasRequiredTextFields) {
    return false;
  }

  if (!profile.birthDate || !profile.gender) {
    return false;
  }

  if (profile.monthlyIncome === null) {
    return false;
  }

  const occupation = profile.occupation?.trim().toLowerCase() ?? "";

  const employeeOccupations = [
    "karyawan swasta",
    "karyawan negeri",
    "pegawai negeri",
    "pns",
  ];

  if (
    employeeOccupations.includes(occupation) &&
    !profile.employerName?.trim()
  ) {
    return false;
  }

  return true;
}

/**
 * Mengubah string YYYY-MM-DD menjadi Date.
 *
 * Tanggal disimpan pada tengah malam UTC agar tidak bergeser
 * akibat perbedaan zona waktu.
 */
function parseBirthDate(
  value: string | null | undefined
): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Memeriksa apakah body request berupa object JSON.
 */
function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}



export async function GET(request: NextRequest) {
  try {
    /*
     * 1. Validasi token login.
     */
    const auth = await authenticateRequest(request);

    if (!auth.authenticated) {
      return jsonResponse(
        {
          message: auth.error,
          code: auth.status === 403 ? "FORBIDDEN" : "UNAUTHENTICATED",
        },
        auth.status,
      );
    }

    /*
     * 2. Ambil userId dari hasil autentikasi.
     *
     * Jangan mengambil userId dari query parameter
     * atau request body.
     */
    const userId = auth.user.id;

    /*
     * 3. Cari profil milik pengguna yang login.
     */
    const profile = await prisma.userProfile.findUnique({
      where: {
        userId,
      },
      select: {
        id: true,
        nik: true,
        fullName: true,
        birthPlace: true,
        birthDate: true,
        gender: true,
        address: true,
        province: true,
        city: true,
        district: true,
        village: true,
        postalCode: true,
        occupation: true,
        employerName: true,
        monthlyIncome: true,
        profilePhotoUrl: true,
        isComplete: true,
        completedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    /*
     * 4. Jika profil belum dibuat, kembalikan null.
     *
     * GET tidak membuat record baru di database.
     */
    if (!profile) {
      return jsonResponse({
        message: "Profil belum dilengkapi.",
        data: null,
        meta: {
          profileExists: false,
          isComplete: false,
        },
      });
    }

    /*
     * 5. Profil ditemukan.
     */
    return jsonResponse({
      message: "Profil berhasil diambil.",
      data: profile,
      meta: {
        profileExists: true,
        isComplete: profile.isComplete,
      },
    });
  } catch (error) {
    console.error(
      "Get profile API error:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return jsonResponse(
      {
        message: "Terjadi kesalahan saat mengambil profil.",
        code: "INTERNAL_ERROR",
      },
      500,
    );
  }
}


/**
 * PATCH /api/v1/profile/me
 *
 * Membuat profil baru atau memperbarui sebagian profil.
 */
export async function PATCH(request: NextRequest) {
  try {
    // 1. Autentikasi
    const auth = await authenticateRequest(request);

    if (!auth.authenticated) {
      return NextResponse.json(
        {
          message: auth.error,
          code: auth.status === 403 ? "FORBIDDEN" : "UNAUTHENTICATED",
        },
        { status: auth.status }
      );
    }

    // 2. Validasi Content-Type
    const contentType = request.headers.get("content-type");

    if (
      !contentType ||
      !contentType
        .split(";")[0]
        .trim()
        .toLowerCase()
        .includes("application/json")
    ) {
      return NextResponse.json(
        {
          message: "Content-Type harus application/json.",
          code: "UNSUPPORTED_MEDIA_TYPE",
        },
        { status: 415 }
      );
    }

    // 3. Pemeriksaan awal ukuran body
    const contentLength = request.headers.get("content-length");

    if (contentLength !== null) {
      const parsedLength = Number(contentLength);

      if (
        !Number.isFinite(parsedLength) ||
        parsedLength < 0
      ) {
        return NextResponse.json(
          {
            message: "Content-Length tidak valid.",
            code: "INVALID_CONTENT_LENGTH",
          },
          { status: 400 }
        );
      }

      if (parsedLength > MAX_BODY_SIZE) {
        return NextResponse.json(
          {
            message: "Ukuran request maksimal 10 KB.",
            code: "PAYLOAD_TOO_LARGE",
          },
          { status: 413 }
        );
      }
    }

    // 4. Membaca body dan memeriksa ukuran sebenarnya
    const rawBody = await request.text();

    const bodySize = new TextEncoder().encode(rawBody).byteLength;

    if (bodySize > MAX_BODY_SIZE) {
      return NextResponse.json(
        {
          message: "Ukuran request maksimal 10 KB.",
          code: "PAYLOAD_TOO_LARGE",
        },
        { status: 413 }
      );
    }

    // 5. Parse JSON
    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        {
          message: "Format JSON tidak valid.",
          code: "INVALID_JSON",
        },
        { status: 400 }
      );
    }

    // 6. Pastikan body berupa object
    if (!isPlainObject(body)) {
      return NextResponse.json(
        {
          message: "Body harus berupa object JSON.",
          code: "INVALID_BODY",
        },
        { status: 400 }
      );
    }

    // 7. Validasi input menggunakan Zod
    const validation = profilePatchSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          message: "Data profil tidak valid.",
          code: "VALIDATION_ERROR",
          errors: validation.error.flatten().fieldErrors,
        },
        { status: 422 }
      );
    }

    const updates = validation.data;

    // 8. Pastikan ada field yang diperbarui
    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        {
          message: "Minimal satu field harus dikirim.",
          code: "EMPTY_UPDATE",
        },
        { status: 400 }
      );
    }

    // 9. Ambil profil yang sudah ada
    const existingProfile =
      await prisma.userProfile.findUnique({
        where: {
          userId: auth.user.id,
        },
        select: {
          id: true,
          userId: true,

          nik: true,
          fullName: true,
          birthPlace: true,
          birthDate: true,
          gender: true,

          address: true,
          province: true,
          city: true,
          district: true,
          village: true,
          postalCode: true,

          occupation: true,
          employerName: true,
          monthlyIncome: true,

          profilePhotoUrl: true,
          isComplete: true,
          completedAt: true,

          createdAt: true,
          updatedAt: true,
        },
      });

    // 10. fullName wajib saat membuat profil pertama kali
    if (
      !existingProfile &&
      !updates.fullName?.trim()
    ) {
      return NextResponse.json(
        {
          message:
            "Nama lengkap wajib diisi ketika membuat profil pertama kali.",
          code: "FULL_NAME_REQUIRED",
          errors: {
            fullName: ["Nama lengkap wajib diisi."],
          },
        },
        { status: 422 }
      );
    }

    // 11. Gabungkan data lama dan perubahan yang diminta
    const finalProfile: ProfileCompletionInput = {
      nik:
        updates.nik !== undefined
          ? updates.nik
          : existingProfile?.nik ?? null,

      fullName:
        updates.fullName !== undefined
          ? updates.fullName
          : existingProfile?.fullName ?? "",

      birthPlace:
        updates.birthPlace !== undefined
          ? updates.birthPlace
          : existingProfile?.birthPlace ?? null,

      birthDate:
        updates.birthDate !== undefined
          ? parseBirthDate(updates.birthDate) ?? null
          : existingProfile?.birthDate ?? null,

      gender:
        updates.gender !== undefined
          ? updates.gender
          : existingProfile?.gender ?? null,

      address:
        updates.address !== undefined
          ? updates.address
          : existingProfile?.address ?? null,

      province:
        updates.province !== undefined
          ? updates.province
          : existingProfile?.province ?? null,

      city:
        updates.city !== undefined
          ? updates.city
          : existingProfile?.city ?? null,

      district:
        updates.district !== undefined
          ? updates.district
          : existingProfile?.district ?? null,

      village:
        updates.village !== undefined
          ? updates.village
          : existingProfile?.village ?? null,

      postalCode:
        updates.postalCode !== undefined
          ? updates.postalCode
          : existingProfile?.postalCode ?? null,

      occupation:
        updates.occupation !== undefined
          ? updates.occupation
          : existingProfile?.occupation ?? null,

      employerName:
        updates.employerName !== undefined
          ? updates.employerName
          : existingProfile?.employerName ?? null,

      monthlyIncome:
        updates.monthlyIncome !== undefined
          ? updates.monthlyIncome === null
            ? null
            : new Prisma.Decimal(updates.monthlyIncome)
          : existingProfile?.monthlyIncome ?? null,
    };

    // 12. Hitung status kelengkapan di backend
    const complete = isProfileComplete(finalProfile);

    let completedAt: Date | null = null;

    if (complete) {
      completedAt =
        existingProfile?.completedAt ?? new Date();
    }

    // 13. Siapkan data update
    const updateData: Prisma.UserProfileUpdateInput = {
      ...(updates.nik !== undefined && {
        nik: updates.nik,
      }),

      ...(updates.fullName !== undefined && {
        fullName: updates.fullName,
      }),

      ...(updates.birthPlace !== undefined && {
        birthPlace: updates.birthPlace,
      }),

      ...(updates.birthDate !== undefined && {
        birthDate: parseBirthDate(updates.birthDate),
      }),

      ...(updates.gender !== undefined && {
        gender: updates.gender,
      }),

      ...(updates.address !== undefined && {
        address: updates.address,
      }),

      ...(updates.province !== undefined && {
        province: updates.province,
      }),

      ...(updates.city !== undefined && {
        city: updates.city,
      }),

      ...(updates.district !== undefined && {
        district: updates.district,
      }),

      ...(updates.village !== undefined && {
        village: updates.village,
      }),

      ...(updates.postalCode !== undefined && {
        postalCode: updates.postalCode,
      }),

      ...(updates.occupation !== undefined && {
        occupation: updates.occupation,
      }),

      ...(updates.employerName !== undefined && {
        employerName: updates.employerName,
      }),

      ...(updates.monthlyIncome !== undefined && {
        monthlyIncome:
          updates.monthlyIncome === null
            ? null
            : new Prisma.Decimal(updates.monthlyIncome),
      }),

      isComplete: complete,
      completedAt,
    };

    // 14. Siapkan data pembuatan profil
    const createData: Prisma.UserProfileUncheckedCreateInput = {
      userId: auth.user.id,

      nik: finalProfile.nik,
      fullName: finalProfile.fullName,
      birthPlace: finalProfile.birthPlace,
      birthDate: finalProfile.birthDate,
      gender: finalProfile.gender,

      address: finalProfile.address,
      province: finalProfile.province,
      city: finalProfile.city,
      district: finalProfile.district,
      village: finalProfile.village,
      postalCode: finalProfile.postalCode,

      occupation: finalProfile.occupation,
      employerName: finalProfile.employerName,
      monthlyIncome: finalProfile.monthlyIncome,

      isComplete: complete,
      completedAt,
    };

    // 15. Simpan perubahan.
    // Jika profil sudah ada, update.
    // Jika belum ada, create.
    const profile = await prisma.userProfile.upsert({
      where: {
        userId: auth.user.id,
      },
      update: updateData,
      create: createData,
      select: {
        id: true,
        userId: true,

        nik: true,
        fullName: true,
        birthPlace: true,
        birthDate: true,
        gender: true,

        address: true,
        province: true,
        city: true,
        district: true,
        village: true,
        postalCode: true,

        occupation: true,
        employerName: true,
        monthlyIncome: true,

        profilePhotoUrl: true,
        isComplete: true,
        completedAt: true,

        createdAt: true,
        updatedAt: true,
      },
    });

    // 16. Response berhasil
    return NextResponse.json(
      {
        message: profile.isComplete
          ? "Profil berhasil disimpan dan sudah lengkap."
          : "Profil berhasil disimpan, tetapi belum lengkap.",

        data: {
          ...profile,
          monthlyIncome:
            profile.monthlyIncome?.toString() ?? null,
        },

        meta: {
          profileExists: true,
          isComplete: profile.isComplete,
          completedAt: profile.completedAt,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    // 17. Tangani konflik constraint unik Prisma
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const target = error.meta?.target;
      const targetText = Array.isArray(target)
        ? target.join(",")
        : String(target ?? "");

      if (targetText.toLowerCase().includes("nik")) {
        return NextResponse.json(
          {
            message: "NIK sudah digunakan oleh akun lain.",
            code: "NIK_ALREADY_EXISTS",
            errors: {
              nik: ["NIK sudah terdaftar."],
            },
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          message:
            "Data bertentangan dengan data unik yang sudah terdaftar.",
          code: "UNIQUE_CONSTRAINT_VIOLATION",
        },
        { status: 409 }
      );
    }

    console.error("[PATCH /api/v1/profile/me]", error);

    return NextResponse.json(
      {
        message: "Terjadi kesalahan saat menyimpan profil.",
        code: "INTERNAL_SERVER_ERROR",
      },
      { status: 500 }
    );
  }
}


import { unlink } from "node:fs/promises";
import {
  saveProfilePhoto,
  deleteProfilePhotoFile,
  isValidProfilePhotoFileName,
  ProfilePhotoValidationError,
  getProfilePhotoPath,
} from "@/app/lib/profile-photo-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { authenticateRequest } from "@/app/lib/auth";
import { readFile } from "fs/promises";





const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_FILE_SIZE + 64 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const PHOTO_URL_PREFIX = "/api/v1/profile/me/photo?file=";

/**
 * Membuat URL foto berdasarkan nama file.
 */
function createPhotoUrl(fileName: string): string {
  return `${PHOTO_URL_PREFIX}${encodeURIComponent(fileName)}`;
}

/**
 * Mengambil nama file dari URL foto yang tersimpan.
 *
 * Hanya URL internal yang sesuai format yang diterima.
 */
function getFileNameFromPhotoUrl(
  photoUrl: string | null | undefined,
  userId: string
): string | null {
  if (!photoUrl || !photoUrl.startsWith(PHOTO_URL_PREFIX)) {
    return null;
  }

  try {
    const url = new URL(photoUrl, "http://localhost");

    if (url.pathname !== "/api/v1/profile/me/photo") {
      return null;
    }

    const fileName = url.searchParams.get("file");

    if (
      !fileName ||
      !isValidProfilePhotoFileName(fileName)
    ) {
      return null;
    }

    // Pastikan nama file berhubungan dengan pemilik profil.
    if (!fileName.toLowerCase().endsWith(`-${userId.toLowerCase()}.webp`)) {
      return null;
    }

    return fileName;
  } catch {
    return null;
  }
}




/**
 * POST /api/v1/profile/me/photo
 *
 * Mengunggah atau mengganti foto profil.
 *
 * Request: multipart/form-data
 * Field: photo
 */
export async function POST(request: NextRequest) {
  let newFileName: string | null = null;

  try {
    // 1. Autentikasi pengguna.
    const auth = await authenticateRequest(request);

    if (!auth.authenticated) {
      return NextResponse.json(
        {
          message: "Autentikasi diperlukan.",
          code: "UNAUTHORIZED",
        },
        { status: 401 }
      );
    }

    // 2. Validasi Content-Type.
    const contentType = request.headers.get("content-type") ?? "";

    if (
      !contentType
        .split(";")[0]
        .trim()
        .toLowerCase()
        .includes("multipart/form-data")
    ) {
      return NextResponse.json(
        {
          message: "Content-Type harus multipart/form-data.",
          code: "UNSUPPORTED_MEDIA_TYPE",
        },
        { status: 415 }
      );
    }

    // 3. Batasi ukuran request sebelum memproses form.
    const contentLength = request.headers.get("content-length");

    if (contentLength !== null) {
      const size = Number(contentLength);

      if (!Number.isSafeInteger(size) || size < 0) {
        return NextResponse.json(
          {
            message: "Content-Length tidak valid.",
            code: "INVALID_CONTENT_LENGTH",
          },
          { status: 400 }
        );
      }

      if (size > MAX_REQUEST_SIZE) {
        return NextResponse.json(
          {
            message: "Ukuran request terlalu besar. Maksimal foto 2 MB.",
            code: "PAYLOAD_TOO_LARGE",
          },
          { status: 413 }
        );
      }
    }

    // 4. Pastikan profil sudah dibuat melalui PATCH profil.
    const profile = await prisma.userProfile.findUnique({
      where: {
        userId: auth.user.id,
      },
      select: {
        id: true,
        profilePhotoUrl: true,
      },
    });

    if (!profile) {
      return NextResponse.json(
        {
          message:
            "Profil belum dibuat. Lengkapi data profil terlebih dahulu.",
          code: "PROFILE_NOT_FOUND",
        },
        { status: 409 }
      );
    }

    // 5. Parse multipart form.
    let formData: FormData;

    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        {
          message: "Form upload tidak valid.",
          code: "INVALID_MULTIPART_FORM",
        },
        { status: 400 }
      );
    }

    // 6. Pastikan field photo berupa file.
    const photo = formData.get("photo");

    if (
      !photo ||
      typeof photo === "string" ||
      typeof photo.arrayBuffer !== "function"
    ) {
      return NextResponse.json(
        {
          message: "File foto wajib dikirim pada field photo.",
          code: "PHOTO_REQUIRED",
        },
        { status: 400 }
      );
    }

    // 7. Tolak file kosong.
    if (photo.size <= 0) {
      return NextResponse.json(
        {
          message: "File foto kosong.",
          code: "EMPTY_FILE",
        },
        { status: 400 }
      );
    }

    // 8. Validasi ukuran file.
    if (photo.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          message: "Ukuran foto maksimal 2 MB.",
          code: "PHOTO_TOO_LARGE",
        },
        { status: 413 }
      );
    }

    // 9. Pemeriksaan MIME type awal.
    // MIME type saja tidak dianggap bukti bahwa file aman.
    if (!ALLOWED_MIME_TYPES.has(photo.type.toLowerCase())) {
      return NextResponse.json(
        {
          message: "Format foto harus JPEG, PNG, atau WebP.",
          code: "INVALID_PHOTO_TYPE",
        },
        { status: 415 }
      );
    }

    // 10. Baca file ke buffer setelah batas ukuran diperiksa.
    const arrayBuffer = await photo.arrayBuffer();
    const inputBuffer = Buffer.from(arrayBuffer);

    if (
      inputBuffer.length === 0 ||
      inputBuffer.length > MAX_FILE_SIZE
    ) {
      return NextResponse.json(
        {
          message: "Ukuran file foto tidak valid.",
          code: "INVALID_PHOTO_SIZE",
        },
        { status: 400 }
      );
    }

    // 11. Simpan melalui fungsi terpisah.
    // Fungsi ini memeriksa format aktual dan melakukan
    // pemrosesan ulang menjadi WebP.
    const savedPhoto = await saveProfilePhoto(
      inputBuffer,
      auth.user.id
    );

    newFileName = savedPhoto.fileName;

    const photoUrl = createPhotoUrl(savedPhoto.fileName);

    // 12. Simpan URL ke database.
    // Jika database gagal, file baru akan dibersihkan.
    const updatedProfile = await prisma.userProfile.update({
      where: {
        userId: auth.user.id,
      },
      data: {
        profilePhotoUrl: photoUrl,
      },
      select: {
        id: true,
        profilePhotoUrl: true,
        isComplete: true,
        updatedAt: true,
      },
    });

    // 13. Setelah database berhasil menunjuk ke foto baru,
    // hapus foto lama jika berasal dari penyimpanan lokal ini.
    const oldFileName = getFileNameFromPhotoUrl(
      profile.profilePhotoUrl,
      auth.user.id
    );

    if (
      oldFileName &&
      oldFileName !== savedPhoto.fileName
    ) {
      try {
        await deleteProfilePhotoFile(oldFileName);
      } catch (cleanupError) {
        // Upload baru tetap berhasil. Kegagalan pembersihan
        // file lama perlu dicatat agar bisa ditangani.
        console.error(
          "[PROFILE PHOTO] Gagal membersihkan foto lama:",
          cleanupError
        );
      }
    }

    // 14. Response berhasil.
    return NextResponse.json(
      {
        message: "Foto profil berhasil diunggah.",
        data: {
          profilePhotoUrl: updatedProfile.profilePhotoUrl,
          fileName: savedPhoto.fileName,
          mimeType: "image/webp",
          size: savedPhoto.size,
          width: savedPhoto.width,
          height: savedPhoto.height,
          isComplete: updatedProfile.isComplete,
          updatedAt: updatedProfile.updatedAt,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    // Jika file baru sudah disimpan tetapi update database
    // gagal, bersihkan file baru agar tidak menjadi orphan.
    if (newFileName) {
      try {
        await deleteProfilePhotoFile(newFileName);
      } catch (cleanupError) {
        console.error(
          "[PROFILE PHOTO] Gagal membersihkan file baru:",
          cleanupError
        );
      }
    }

    if (error instanceof ProfilePhotoValidationError) {
      return NextResponse.json(
        {
          message: error.message,
          code: "INVALID_PROFILE_PHOTO",
        },
        { status: 422 }
      );
    }

    console.error("[POST /api/v1/profile/me/photo]", error);

    return NextResponse.json(
      {
        message: "Terjadi kesalahan saat mengunggah foto profil.",
        code: "INTERNAL_SERVER_ERROR",
      },
      { status: 500 }
    );
  }
}







export async function GET(request: NextRequest) {
  try {
    // 1. Validasi autentikasi
    const auth = await authenticateRequest(request);

    if (!auth.authenticated) {
      return NextResponse.json(
        {
          message: "Anda harus login untuk mengakses foto profil.",
          code: "UNAUTHORIZED",
        },
        { status: 401 },
      );
    }

    // 2. Ambil nama file dari query parameter
    const fileName = request.nextUrl.searchParams.get("file");

    if (!fileName || !isValidProfilePhotoFileName(fileName)) {
      return NextResponse.json(
        {
          message: "Nama file foto tidak valid.",
          code: "INVALID_FILE_NAME",
        },
        { status: 400 },
      );
    }

    // 3. Pastikan foto merupakan milik pengguna yang login
    const userId = auth.user.id;

    const profile = await prisma.userProfile.findUnique({
      where: { userId },
      select: { profilePhotoUrl: true },
    });

    if (!profile?.profilePhotoUrl) {
      return NextResponse.json(
        {
          message: "Foto profil belum tersedia.",
          code: "PHOTO_NOT_FOUND",
        },
        { status: 404 },
      );
    }

    const expectedUrl =
      `/api/v1/profile/me/photo?file=${encodeURIComponent(fileName)}`;

    if (
      profile.profilePhotoUrl !== expectedUrl ||
      !fileName.toLowerCase().endsWith(`-${userId}.webp`.toLowerCase())
    ) {
      return NextResponse.json(
        {
          message: "Anda tidak memiliki akses ke foto ini.",
          code: "PHOTO_ACCESS_DENIED",
        },
        { status: 403 },
      );
    }

    // 4. Ambil lokasi file dari helper penyimpanan
    const filePath = getProfilePhotoPath(fileName);

    // 5. Baca file gambar dari disk
    let imageBuffer: Buffer;

    try {
      imageBuffer = await readFile(filePath);
    } catch {
      return NextResponse.json(
        {
          message: "File foto tidak ditemukan di penyimpanan.",
          code: "PHOTO_FILE_NOT_FOUND",
        },
        { status: 404 },
      );
    }

    // 6. Kembalikan gambar sebagai respons HTTP
    return new NextResponse(new Uint8Array(imageBuffer), {
      status: 200,
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(imageBuffer.length),
        "Content-Disposition": 'inline; filename="profile.webp"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    console.error("GET profile photo error:", error);

    return NextResponse.json(
      {
        message: "Terjadi kesalahan saat mengambil foto profil.",
        code: "INTERNAL_SERVER_ERROR",
      },
      { status: 500 },
    );
  }
}




/**
 * DELETE /api/v1/profile/me/photo
 *
 * Menghapus foto profil milik pengguna yang sedang login.
 */
export async function DELETE(request: NextRequest) {
  try {
    // 1. Validasi autentikasi
    const auth = await authenticateRequest(request);

    if (!auth.authenticated) {
      return NextResponse.json(
        {
          message: "Anda harus login untuk menghapus foto profil.",
          code: "UNAUTHORIZED",
        },
        { status: 401 },
      );
    }

    const userId = auth.user.id;

    // 2. Ambil foto profil milik pengguna yang login
    const profile = await prisma.userProfile.findUnique({
      where: { userId },
      select: {
        profilePhotoUrl: true,
        isComplete: true,
      },
    });

    if (!profile) {
      return NextResponse.json(
        {
          message: "Profil pengguna tidak ditemukan.",
          code: "PROFILE_NOT_FOUND",
        },
        { status: 404 },
      );
    }

    // 3. Jika foto memang belum tersedia, tidak perlu menghapus apa pun
    if (!profile.profilePhotoUrl) {
      return NextResponse.json(
        {
          message: "Foto profil sudah tidak tersedia.",
          data: {
            profilePhotoUrl: null,
            isComplete: profile.isComplete,
          },
        },
        { status: 200 },
      );
    }

    // 4. Validasi URL agar hanya foto dari endpoint ini yang diproses
    const photoUrl = profile.profilePhotoUrl;

    const prefix = "/api/v1/profile/me/photo?file=";

    if (!photoUrl.startsWith(prefix)) {
      return NextResponse.json(
        {
          message: "URL foto profil tidak valid.",
          code: "INVALID_PHOTO_URL",
        },
        { status: 400 },
      );
    }

    let fileName: string;

    try {
      fileName = decodeURIComponent(photoUrl.slice(prefix.length));
    } catch {
      return NextResponse.json(
        {
          message: "Nama file foto tidak valid.",
          code: "INVALID_FILE_NAME",
        },
        { status: 400 },
      );
    }

    // 5. Validasi nama file dan kepemilikan
    if (
      !isValidProfilePhotoFileName(fileName) ||
      !fileName.toLowerCase().endsWith(`-${userId}.webp`.toLowerCase())
    ) {
      return NextResponse.json(
        {
          message: "Foto tidak valid atau bukan milik pengguna ini.",
          code: "PHOTO_ACCESS_DENIED",
        },
        { status: 403 },
      );
    }

    // 6. Hapus referensi foto dari database terlebih dahulu
    await prisma.userProfile.update({
      where: { userId },
      data: {
        profilePhotoUrl: null,
      },
    });

    // 7. Hapus file dari penyimpanan
    let fileDeleted = true;

    try {
      const filePath = getProfilePhotoPath(fileName);
      await unlink(filePath);
    } catch (error) {
      const fsError = error as NodeJS.ErrnoException;

      if (fsError.code !== "ENOENT") {
        // Referensi database sudah dihapus, tetapi file gagal dihapus.
        // Catat agar dapat dibersihkan oleh proses maintenance.
        fileDeleted = false;
        console.error("Gagal menghapus file foto profil:", error);
      }
    }

    // 8. Kembalikan hasil
    return NextResponse.json(
      {
        message: fileDeleted
          ? "Foto profil berhasil dihapus."
          : "Referensi foto berhasil dihapus, tetapi file fisik gagal dihapus.",
        data: {
          profilePhotoUrl: null,
          fileDeleted,
          isComplete: profile.isComplete,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("DELETE profile photo error:", error);

    return NextResponse.json(
      {
        message: "Terjadi kesalahan saat menghapus foto profil.",
        code: "INTERNAL_SERVER_ERROR",
      },
      { status: 500 },
    );
  }
}
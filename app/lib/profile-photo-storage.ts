import "server-only";

import path from "node:path";
import { mkdir, open, unlink } from "node:fs/promises";
import sharp, { type Metadata, type OutputInfo } from "sharp";

const rawPhotoDir = process.env.PROFILE_PHOTO_DIR;
const PROFILE_PHOTO_DIR =
  rawPhotoDir && !rawPhotoDir.startsWith("~")
    ? rawPhotoDir
    : path.join(process.cwd(), "uploads", "profile-photos");

const MAX_INPUT_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 25_000_000;
const MAX_IMAGE_DIMENSION = 8000;

const USER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PROFILE_FILENAME_PATTERN =
  /^\d{8}-\d{6}-\d{3}-[0-9a-f-]{36}\.webp$/i;

export type SavedProfilePhoto = {
  fileName: string;
  absolutePath: string;
  size: number;
  width: number;
  height: number;
};

export class ProfilePhotoValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfilePhotoValidationError";
  }
}

/**
 * Mengembalikan direktori penyimpanan foto profil.
 */
export function getProfilePhotoDirectory(): string {
  return path.resolve(/*turbopackIgnore: true*/ PROFILE_PHOTO_DIR);
}

/**
 * Memastikan user ID sesuai format UUID.
 */
function validateUserId(userId: string): void {
  if (!USER_ID_PATTERN.test(userId)) {
    throw new Error("Format user ID tidak valid.");
  }
}

/**
 * Memastikan nama file adalah nama yang dibuat oleh server.
 */
export function isValidProfilePhotoFileName(
  fileName: string
): boolean {
  return PROFILE_FILENAME_PATTERN.test(fileName);
}

/**
 * Membuat nama file berdasarkan waktu dan ID pengguna.
 *
 * Format:
 * YYYYMMDD-HHmmss-SSS-USERID.webp
 */
function createProfilePhotoFileName(userId: string): string {
  validateUserId(userId);

  const now = new Date();

  const year = now.getFullYear().toString();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  const seconds = String(now.getSeconds()).padStart(2, "0");
  const milliseconds = String(now.getMilliseconds()).padStart(3, "0");

  const dateTime =
    `${year}${month}${day}-` +
    `${hours}${minutes}${seconds}-` +
    `${milliseconds}`;

  return `${dateTime}-${userId}.webp`;
}

/**
 * Memastikan direktori penyimpanan tersedia.
 */
async function ensureStorageDirectory(): Promise<void> {
  await mkdir(getProfilePhotoDirectory(), {
    recursive: true,
    mode: 0o700,
  });
}

/**
 * Memvalidasi dan mengonversi gambar menjadi WebP.
 *
 * Format input yang diperbolehkan:
 * - JPEG
 * - PNG
 * - WebP
 *
 * Output:
 * - WebP
 * - Maksimal 1024 x 1024 piksel
 * - Metadata gambar tidak dipertahankan secara default
 */
export async function saveProfilePhoto(
  input: Buffer,
  userId: string
): Promise<SavedProfilePhoto> {
  validateUserId(userId);

  if (!Buffer.isBuffer(input) || input.length === 0) {
    throw new ProfilePhotoValidationError(
      "File gambar kosong atau tidak valid."
    );
  }

  if (input.length > MAX_INPUT_BYTES) {
    throw new ProfilePhotoValidationError(
      "Ukuran foto maksimal 2 MB."
    );
  }

  const image = sharp(input, {
    failOn: "error",
    limitInputPixels: MAX_IMAGE_PIXELS,
    animated: false,
  });

  let metadata: Metadata;

  try {
    metadata = await image.metadata();
  } catch {
    throw new ProfilePhotoValidationError(
      "File bukan gambar yang valid atau gambar rusak."
    );
  }

  if (
    !metadata.format ||
    !["jpeg", "png", "webp"].includes(metadata.format)
  ) {
    throw new ProfilePhotoValidationError(
      "Format foto harus JPEG, PNG, atau WebP."
    );
  }

  if (!metadata.width || !metadata.height) {
    throw new ProfilePhotoValidationError(
      "Dimensi gambar tidak valid."
    );
  }

  if (
    metadata.width > MAX_IMAGE_DIMENSION ||
    metadata.height > MAX_IMAGE_DIMENSION
  ) {
    throw new ProfilePhotoValidationError(
      "Dimensi foto maksimal 8000 x 8000 piksel."
    );
  }

  if (
    metadata.width * metadata.height >
    MAX_IMAGE_PIXELS
  ) {
    throw new ProfilePhotoValidationError(
      "Resolusi foto terlalu besar."
    );
  }

  // Menolak gambar animasi multi-frame.
  if ((metadata.pages ?? 1) > 1) {
    throw new ProfilePhotoValidationError(
      "Gambar animasi tidak diperbolehkan."
    );
  }

  let output: Buffer;
  let outputInfo: OutputInfo;

  try {
    const result = await image
      .rotate()
      .resize({
        width: 1024,
        height: 1024,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({
        quality: 85,
        effort: 4,
      })
      .toBuffer({
        resolveWithObject: true,
      });

    output = result.data;
    outputInfo = result.info;
  } catch {
    throw new ProfilePhotoValidationError(
      "Foto gagal diproses."
    );
  }

  if (output.length === 0) {
    throw new ProfilePhotoValidationError(
      "Hasil pemrosesan foto kosong."
    );
  }

  // Pastikan direktori hanya dapat diakses oleh pemiliknya,
  // dengan tetap mengikuti kebijakan permission sistem operasi.
  await ensureStorageDirectory();

  const fileName = createProfilePhotoFileName(userId);
  const directory = getProfilePhotoDirectory();
  const absolutePath = path.join(directory, fileName);

  // File dibuat secara eksklusif agar file yang sudah ada
  // tidak tertimpa secara tidak sengaja.
  const fileHandle = await open(absolutePath, "wx", 0o600);

  try {
    await fileHandle.writeFile(output);
    await fileHandle.sync();
  } catch (error) {
    await fileHandle.close().catch(() => undefined);
    await unlink(absolutePath).catch(() => undefined);
    throw error;
  }

  await fileHandle.close();

  return {
    fileName,
    absolutePath,
    size: output.length,
    width: outputInfo.width,
    height: outputInfo.height,
  };
}

/**
 * Menghapus foto berdasarkan nama file yang sudah divalidasi.
 *
 * Jangan pernah menerima absolutePath langsung dari request pengguna.
 */
export async function deleteProfilePhotoFile(
  fileName: string
): Promise<void> {
  if (!isValidProfilePhotoFileName(fileName)) {
    throw new Error("Nama file foto tidak valid.");
  }

  const directory = getProfilePhotoDirectory();
  const absolutePath = path.resolve(directory, fileName);

  // Pastikan file tetap berada di dalam direktori penyimpanan.
  if (path.dirname(absolutePath) !== directory) {
    throw new Error("Path file foto tidak valid.");
  }

  try {
    await unlink(absolutePath);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }

    throw error;
  }
}

/**
 * Mengambil path file hanya dari nama file yang valid.
 */
export function getProfilePhotoPath(
  fileName: string
): string {
  if (!isValidProfilePhotoFileName(fileName)) {
    throw new Error("Nama file foto tidak valid.");
  }

  const directory = getProfilePhotoDirectory();
  const absolutePath = path.resolve(directory, fileName);

  if (path.dirname(absolutePath) !== directory) {
    throw new Error("Path file foto tidak valid.");
  }

  return absolutePath;
}
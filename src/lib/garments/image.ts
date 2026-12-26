import "server-only";
import sharp from "sharp";
import { ServiceError } from "./errors";

/** Same as the storage bucket's limit. The browser sends far less, because it resizes first. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_EDGE = 1600;
/** A small file can unpack into gigabytes. 50 MP still allows a photo straight from a phone. */
const MAX_PIXELS = 50_000_000;
const TIMEOUT_SECONDS = 15;

type Format = "jpeg" | "png" | "webp";

/** Goes by the first bytes only, so sharp never sees a format we do not accept (SVG, TIFF, GIF). */
export function sniffFormat(bytes: Uint8Array): Format | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes[0] === 0x89 && ascii(1, 8) === "PNG\r\n\x1a\n") return "png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

async function open(bytes: Uint8Array, allowed: readonly Format[]) {
  if (bytes.byteLength > MAX_FILE_BYTES) throw new ServiceError("too_large", "That photo is too large. The limit is 5 MB.");
  const format = sniffFormat(bytes);
  if (!format || !allowed.includes(format)) throw unsupported();
  const image = sharp(bytes, { limitInputPixels: MAX_PIXELS }).timeout({ seconds: TIMEOUT_SECONDS });
  // Reads the header only, so an oversized image is refused before any pixels are decoded.
  const metadata = await image.metadata().catch((error: unknown) => {
    throw isPixelLimit(error) ? tooManyPixels() : unsupported();
  });
  if (metadata.width * metadata.height > MAX_PIXELS) throw tooManyPixels();
  return { image, metadata };
}

/** Upright JPEG, at most 1600 px, without EXIF or any other metadata. */
export async function processOriginal(bytes: Uint8Array): Promise<Uint8Array> {
  const { image } = await open(bytes, ["jpeg", "png", "webp"]);
  return image
    .rotate()
    .resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .jpeg({ quality: 85 })
    .toBuffer()
    .catch(() => { throw unsupported(); });
}

/** WebP with real transparency. A picture that is fully solid or fully empty is not a cutout. */
export async function processCutout(bytes: Uint8Array): Promise<Uint8Array> {
  const { image, metadata } = await open(bytes, ["webp", "png"]);
  if (!metadata.hasAlpha) throw notCutout();
  try {
    const output = await image
      .resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb")
      .webp({ quality: 85, alphaQuality: 90 })
      .toBuffer();
    const { channels } = await sharp(output).ensureAlpha().stats();
    const alpha = channels[3];
    if (alpha.min === 255 || alpha.max === 0) throw notCutout();
    return output;
  } catch (error) {
    throw error instanceof ServiceError ? error : unsupported();
  }
}

const isPixelLimit = (error: unknown) => error instanceof Error && /pixel limit/i.test(error.message);
const unsupported = () => new ServiceError("unsupported_image", "We couldn't read that photo. Please use a JPEG, PNG or WebP.");
const tooManyPixels = () => new ServiceError("too_large", "That photo has too many pixels. Please use a smaller one.");
const notCutout = () => new ServiceError("unsupported_image", "That cutout has no transparent background.");

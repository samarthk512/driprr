import { fitWithin } from "./maths";

const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.85;

export type PrepareErrorCode = "heic_unsupported" | "unreadable" | "encode_failed";

const MESSAGES: Record<PrepareErrorCode, string> = {
  heic_unsupported:
    "This browser can't open HEIC photos. Export the photo as a JPEG and add it again, or add it from your iPhone.",
  unreadable: "We couldn't open this file. It may be damaged or not a photo. Try a JPEG or PNG.",
  encode_failed: "We couldn't prepare this photo on your device. Close some other tabs and try again.",
};

/** `message` is plain English and can be shown to the user as it is. */
export class PrepareImageError extends Error {
  readonly code: PrepareErrorCode;

  constructor(code: PrepareErrorCode, cause?: unknown) {
    super(MESSAGES[code], { cause });
    this.name = "PrepareImageError";
    this.code = code;
  }
}

/**
 * Turns a chosen file into the JPEG we upload: upright, at most 1600 px, on white where it was transparent.
 * Redrawing the picture is what removes EXIF data, including the location.
 */
export async function prepareImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    // Applies the EXIF rotation by default. The option that says so explicitly throws in older browsers.
    bitmap = await createImageBitmap(file);
  } catch (error) {
    throw new PrepareImageError((await isHeic(file)) ? "heic_unsupported" : "unreadable", error);
  }

  const canvas = document.createElement("canvas");
  try {
    const { width, height } = fitWithin(bitmap, MAX_SIDE);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new PrepareImageError("encode_failed");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new PrepareImageError("encode_failed");
    return blob;
  } finally {
    bitmap.close();
    // Safari keeps canvas memory until garbage collection unless the canvas is emptied.
    canvas.width = canvas.height = 0;
  }
}

/** Looks at the first bytes, because browsers often give HEIC files an empty type. */
async function isHeic(file: File): Promise<boolean> {
  if (/^image\/hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) return true;
  try {
    return /^ftyp(hei[cfmsx]|hev[cmsx]|mif1|msf1)/.test(await file.slice(4, 12).text());
  } catch {
    return false;
  }
}

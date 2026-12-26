import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_FILE_BYTES, processCutout, processOriginal, sniffFormat } from "./image";

const solid = (width: number, height: number, alpha?: number) =>
  sharp({ create: { width, height, channels: alpha === undefined ? 3 : 4, background: { r: 9, g: 9, b: 200, alpha } } });

describe("processOriginal", () => {
  it("rotates, shrinks and drops EXIF", async () => {
    const input = await solid(2400, 1200).withExif({ IFD0: { Artist: "someone" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const meta = await sharp(await processOriginal(input)).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 800, height: 1600 });
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("goes by content, accepts PNG and WebP, and does not enlarge", async () => {
    for (const input of [await solid(50, 40, 0.5).png().toBuffer(), await solid(50, 40).webp().toBuffer()]) {
      expect(await sharp(await processOriginal(input)).metadata()).toMatchObject({ format: "jpeg", width: 50, hasAlpha: false });
    }
  });

  it.each([
    ["SVG", '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'], ["GIF", "GIF89a......"], ["empty", ""],
    ["a JPEG header with rubbish after it", "\xff\xd8\xff\xe0 rubbish"],
  ])("refuses %s", async (_label, content) => {
    await expect(processOriginal(Buffer.from(content, "latin1"))).rejects.toMatchObject({ code: "unsupported_image" });
  });

  it("refuses a truncated photo", async () => {
    const whole = await sharp({ create: { width: 600, height: 600, channels: 3, background: "red", noise: { type: "gaussian", mean: 128, sigma: 40 } } }).jpeg().toBuffer();
    await expect(processOriginal(whole.subarray(0, whole.length / 2))).rejects.toMatchObject({ code: "unsupported_image" });
  });

  it("refuses too many bytes and too many pixels", async () => {
    await expect(processOriginal(new Uint8Array(MAX_FILE_BYTES + 1))).rejects.toMatchObject({ code: "too_large" });
    const bomb = await solid(9000, 9000).png().toBuffer();
    expect(bomb.byteLength).toBeLessThan(MAX_FILE_BYTES);
    await expect(processOriginal(bomb)).rejects.toMatchObject({ code: "too_large" });
  });
});

describe("processCutout", () => {
  it("refuses pictures without real transparency, and JPEG", async () => {
    for (const input of [
      await solid(9, 9).png().toBuffer(), await solid(9, 9, 1).png().toBuffer(),
      await solid(9, 9, 0).webp().toBuffer(), await solid(9, 9).jpeg().toBuffer(),
    ]) await expect(processCutout(input)).rejects.toMatchObject({ code: "unsupported_image" });
  });
});

it("sniffs formats", () => {
  expect(sniffFormat(Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"))).toBe("webp");
  expect(sniffFormat(Buffer.from("RIFF\0\0\0\0WAVE", "latin1"))).toBeNull();
});

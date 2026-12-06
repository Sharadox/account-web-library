import sharp from "sharp";

/** The formats `createTestImage` makes. */
export type TestImageFormat = "png" | "jpeg" | "gif" | "webp" | "avif" | "svg";

/**
 * A real, valid image for tests (a plain color), made by the same decoder that checks uploads: PNG, JPEG, GIF, WebP,
 * AVIF or SVG, 2 by 2 pixels unless asked otherwise.
 *
 * @example
 * const png = await createTestImage("png", { width: 5000, height: 1 });
 */
export async function createTestImage(
  format: TestImageFormat,
  { width = 2, height = 2 }: { width?: number; height?: number } = {},
): Promise<Uint8Array> {
  if (format === "svg")
    return new TextEncoder().encode(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#123456"/></svg>`,
    );
  const image = sharp({ create: { width, height, channels: 3, background: "#123456" } });
  return new Uint8Array(await image[format]().toBuffer());
}

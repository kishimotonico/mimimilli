import { measureCoverDimensions, type CoverDimensions } from "./thumbnailCache.ts";

export const COVER_EXTENSION_BY_CONTENT_TYPE: Readonly<Record<string, string>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** 先頭バイトから画像形式を判定する。判定できないときはnull */
export function sniffImageContentType(body: Uint8Array): string | null {
  const startsWith = (offset: number, bytes: number[]) =>
    bytes.every((byte, index) => body[offset + index] === byte);
  if (startsWith(0, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(0, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(0, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (startsWith(0, [0x52, 0x49, 0x46, 0x46]) && startsWith(8, [0x57, 0x45, 0x42, 0x50])) {
    return "image/webp";
  }
  return null;
}

export interface ReadableCover {
  extension: string;
  dimensions: CoverDimensions;
}

/** カバーの本体が、作品へ適用できる画像として読めるか。形式を判定でき、寸法を計測できるときだけ返す */
export async function inspectDlsiteCover(body: Uint8Array): Promise<ReadableCover | null> {
  const contentType = sniffImageContentType(body);
  const extension = contentType ? COVER_EXTENSION_BY_CONTENT_TYPE[contentType] : undefined;
  if (!extension) return null;
  const dimensions = await measureCoverDimensions(body);
  return dimensions ? { extension, dimensions } : null;
}

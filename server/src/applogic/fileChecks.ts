// Checks of uploaded files by their content (magic bytes), not by their name or declared type.
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

export type DetectedType = 'jpg' | 'png' | 'pdf' | null;

export function detectFileType(data: Buffer): DetectedType {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpg';
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'png';
  }
  if (data.length >= 5 && data.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  return null;
}

/** Fully decodes a JPEG or PNG image and returns its size, or null when it does not decode. */
export function decodeImageSize(data: Buffer, type: 'jpg' | 'png'): { width: number; height: number } | null {
  try {
    if (type === 'png') {
      const png = PNG.sync.read(data);
      return { width: png.width, height: png.height };
    }
    const image = jpeg.decode(data, { useTArray: true, maxResolutionInMP: 100, maxMemoryUsageInMB: 1024 });
    return { width: image.width, height: image.height };
  } catch {
    return null;
  }
}

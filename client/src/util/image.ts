// Down-scales photos in the browser before the upload. Images that are already small enough,
// or that the browser cannot decode, are sent unchanged so that the server can check them.
import { RULES } from '../messages';

const MAX_SIDE = RULES.photo.downscaleMaxSide;

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.88));
}

function scaledSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Draws a video frame (the camera) into a JPEG file no larger than MAX_SIDE on its longer side. */
export async function captureFrame(video: HTMLVideoElement): Promise<File | null> {
  const { width, height } = scaledSize(video.videoWidth, video.videoHeight);
  if (!width || !height) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.drawImage(video, 0, 0, width, height);
  const blob = await canvasToJpeg(canvas);
  return blob ? new File([blob], 'rating-plate.jpg', { type: 'image/jpeg' }) : null;
}

/** Down-scales a chosen image file; PDFs and files that do not decode are returned unchanged. */
export async function downscaleImageFile(file: File): Promise<File> {
  if (!['image/jpeg', 'image/png'].includes(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  try {
    if (Math.max(bitmap.width, bitmap.height) <= MAX_SIDE) return file;
    const { width, height } = scaledSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height);
    const blob = await canvasToJpeg(canvas);
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } finally {
    bitmap.close();
  }
}

/**
 * Prepare a photo picked on this device for upload (Academy achievements): drawn upright onto a canvas, at most 1600 px on
 * its longest side, and saved as JPEG under the server's limit. Drawing it anew also leaves out the place, camera and other
 * hidden data of the file. The server checks and cleans the picture again (server/family/pictures.ts).
 */
export const PHOTO_SOURCE_MAX = 20 * 1024 * 1024;
export interface PreparedPhoto {
  dataUrl: string;
  bytes: number;
  width: number;
  height: number;
}

/** The size to draw at: only ever smaller, both sides whole and at least 1. */
export function fitWithin(w: number, h: number, side: number): { width: number; height: number } {
  const scale = Math.min(1, side / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

const load = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      reject(new Error('This file is not a picture the browser can open. Use a JPEG, PNG or WebP photo.'));
    };
    img.src = URL.createObjectURL(file);
  });

export async function preparePhoto(file: File, maxBytes: number): Promise<PreparedPhoto> {
  if (!/^image\/(jpeg|png|webp|avif|heic|heif)$/.test(file.type) && !/\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)) {
    throw new Error('Choose a photo (JPEG, PNG or WebP).');
  }
  if (file.size > PHOTO_SOURCE_MAX) throw new Error('The photo is larger than 20 MB. Choose a smaller one.');
  const img = await load(file);
  try {
    if (Math.min(img.naturalWidth, img.naturalHeight) < 200) throw new Error('The photo is too small. Choose one of at least 200 x 200 pixels.');
    for (const side of [1600, 1280, 1024, 800]) {
      const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, side);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const g = canvas.getContext('2d');
      if (!g) throw new Error('This browser cannot prepare the photo.');
      g.fillStyle = 'white';   // a see-through PNG
      g.fillRect(0, 0, width, height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, width, height);
      for (const quality of [0.85, 0.75, 0.65]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (!blob || blob.type !== 'image/jpeg') throw new Error('This browser cannot prepare the photo.');
        if (blob.size > maxBytes) continue;
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(new Error('The photo could not be read.'));
          r.readAsDataURL(blob);
        });
        return { dataUrl, bytes: blob.size, width, height };
      }
    }
    throw new Error('The photo stays too large even when made smaller. Choose another one.');
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

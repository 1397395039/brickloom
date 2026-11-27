import { rgbToHex } from '@brick/spec';

/**
 * Reads an image File and returns a compressed Data URL (max 1200px wide)
 * so uploaded product photos & logos stay fast in localStorage and JSON payloads.
 */
export async function readFileAsOptimizedDataUrl(file: File, maxDimension = 1200): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(new Error('读取图片文件失败')));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.addEventListener('load', () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      if (scale >= 1 && file.size < 350_000) {
        resolve(rawUrl);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      resolve(canvas.toDataURL(mime, 0.86));
    });
    img.addEventListener('error', () => resolve(rawUrl));
    img.src = rawUrl;
  });
}

/**
 * Pure client-side Canvas dominant brand color extractor.
 * Filters out transparent, near-white, near-black, and muddy gray pixels,
 * clusters remaining chromatic pixels by hue bucket, and returns a clean #RRGGBB seed hex
 * for our OKLCH safe palette generator.
 */
export async function extractBrandSeedColor(imageDataUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.addEventListener('load', () => {
      const size = 48;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);

      const bins = Array.from({ length: 24 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i]!;
        const g = data[i + 1]!;
        const b = data[i + 2]!;
        const a = data[i + 3]!;
        if (a < 140) continue;

        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const delta = max - min;
        const lum = (max + min) / 510;
        const sat = max === 0 ? 0 : delta / max;

        // Ignore near-white, near-black, and achromatic gray background pixels
        if (lum < 0.08 || lum > 0.93 || sat < 0.16) continue;

        let hue = 0;
        if (delta > 0) {
          if (max === r) hue = ((g - b) / delta) % 6;
          else if (max === g) hue = (b - r) / delta + 2;
          else hue = (r - g) / delta + 4;
          hue *= 60;
          if (hue < 0) hue += 360;
        }

        const binIdx = Math.min(23, Math.floor(hue / 15));
        const weight = sat * (1 - Math.abs(lum - 0.5) * 0.9);
        const bucket = bins[binIdx]!;
        bucket.weight += weight;
        bucket.r += r * weight;
        bucket.g += g * weight;
        bucket.b += b * weight;
      }

      let best = bins[0]!;
      for (const bin of bins) {
        if (bin.weight > best.weight) best = bin;
      }

      if (best.weight <= 0.01) {
        resolve(null);
        return;
      }

      resolve(rgbToHex(best.r / best.weight, best.g / best.weight, best.b / best.weight));
    });
    img.addEventListener('error', () => resolve(null));
    img.src = imageDataUrl;
  });
}

import { PNG } from 'pngjs';

export type FocusVisibility = 'visible' | 'weak' | 'none';

export interface FocusDiff {
  visibility: FocusVisibility;
  changedPixels: number;
  contrastPixels: number;
  required: number;
}

function luminance(r: number, g: number, b: number): number {
  const c = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function contrast(a: number, b: number): number {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

// Compares the element area with and without focus. "none": almost nothing changes
// (fails 2.4.7, AA). "weak": something changes, but fewer pixels than a third of a 1px
// outline change with 3:1 contrast. 2.4.13 (AAA) asks for a 2px outline at 3:1.
export function compareFocus(focused: Buffer, unfocused: Buffer, elWidth: number, elHeight: number, scale: number): FocusDiff {
  const a = PNG.sync.read(focused);
  const b = PNG.sync.read(unfocused);
  const w = Math.min(a.width, b.width);
  const h = Math.min(a.height, b.height);
  let changedPixels = 0;
  let contrastPixels = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ia = (y * a.width + x) * 4;
      const ib = (y * b.width + x) * 4;
      const d = Math.abs(a.data[ia] - b.data[ib]) + Math.abs(a.data[ia + 1] - b.data[ib + 1]) + Math.abs(a.data[ia + 2] - b.data[ib + 2]);
      if (d < 30) continue;
      changedPixels++;
      const la = luminance(a.data[ia], a.data[ia + 1], a.data[ia + 2]);
      const lb = luminance(b.data[ib], b.data[ib + 1], b.data[ib + 2]);
      if (contrast(la, lb) >= 3) contrastPixels++;
    }
  }
  const required = Math.max(8, Math.round(2 * (elWidth + elHeight) * scale));
  let visibility: FocusVisibility = 'visible';
  if (changedPixels < required / 2) visibility = 'none';
  else if (contrastPixels < required / 3) visibility = 'weak';
  return { visibility, changedPixels, contrastPixels, required };
}

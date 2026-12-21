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
// A change that runs along most of the element's width or height, such as an underline
// or a bar at one side, is an indicator even though it covers less than the outline would.
export function compareFocus(
  focused: Buffer,
  unfocused: Buffer,
  perimeter: number,
  scale: number,
  box?: { width: number; height: number },
): FocusDiff {
  const a = PNG.sync.read(focused);
  const b = PNG.sync.read(unfocused);
  const w = Math.min(a.width, b.width);
  const h = Math.min(a.height, b.height);
  let changedPixels = 0;
  let contrastPixels = 0;
  const rows = new Array<number>(h).fill(0);
  const cols = new Array<number>(w).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ia = (y * a.width + x) * 4;
      const ib = (y * b.width + x) * 4;
      const d = Math.abs(a.data[ia] - b.data[ib]) + Math.abs(a.data[ia + 1] - b.data[ib + 1]) + Math.abs(a.data[ia + 2] - b.data[ib + 2]);
      if (d < 30) continue;
      changedPixels++;
      rows[y]++;
      cols[x]++;
      const la = luminance(a.data[ia], a.data[ia + 1], a.data[ia + 2]);
      const lb = luminance(b.data[ib], b.data[ib + 1], b.data[ib + 2]);
      if (contrast(la, lb) >= 3) contrastPixels++;
    }
  }
  // A 1px outline at device pixel ratio 2 is twice as long and twice as thick in screenshot
  // pixels, so the count scales with the square of the ratio.
  const required = Math.max(8, Math.round(perimeter * scale * scale));
  // Half the length leaves room for the gaps an underline leaves under descenders.
  const line =
    !!box &&
    ((box.width * scale >= 8 && Math.max(...rows) >= (box.width * scale) / 2) ||
      (box.height * scale >= 8 && Math.max(...cols) >= (box.height * scale) / 2));
  let visibility: FocusVisibility = 'visible';
  if (changedPixels < required / 2) visibility = line ? 'weak' : 'none';
  else if (contrastPixels < required / 3) visibility = 'weak';
  return { visibility, changedPixels, contrastPixels, required };
}

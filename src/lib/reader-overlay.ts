type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;
type Size = Pick<DOMRect, 'width' | 'height'>;

/** Prefer a free side, then minimize overlap when a long selection fills the viewport. */
export function placeOverlay(view: Box, anchor: Box, size: Size, preferSide = false) {
  const gap = 8;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const { width, height } = size;
  const sides = [[anchor.right + gap, anchor.top], [anchor.left - width - gap, anchor.top]];
  const vertical = [[anchor.left, anchor.bottom + gap], [anchor.left, anchor.top - height - gap]];
  const candidates = preferSide ? [...sides, ...vertical] : [...vertical, ...sides];
  return candidates.map(([x, y]) => {
    const left = clamp(x, view.left, view.right - width);
    const top = clamp(y, view.top, view.bottom - height);
    const overlap = Math.max(0, Math.min(left + width, anchor.right) - Math.max(left, anchor.left)) *
      Math.max(0, Math.min(top + height, anchor.bottom) - Math.max(top, anchor.top));
    return { left, top, overlap };
  }).sort((a, b) => a.overlap - b.overlap)[0];
}

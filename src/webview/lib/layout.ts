/**
 * Waits for an element's rendered box to stop changing across consecutive
 * animation frames before invoking the callback.
 *
 * A single requestAnimationFrame after mount is not always enough: CSS grid
 * track sizing, dialog open animations, and webview host resize handshakes
 * can all still be settling on the first frame, so fitting against that
 * transient size produces a stale cols/rows count until something else
 * (e.g. the user dragging a splitter) forces a real resize.
 */
export function fitWhenLayoutStable(
  element: HTMLElement,
  onStable: () => void,
  { maxFrames = 30, stableFrames = 2 }: { maxFrames?: number; stableFrames?: number } = {}
): () => void {
  let cancelled = false;
  let rafId = 0;
  let frame = 0;
  let stableCount = 0;
  let lastWidth = -1;
  let lastHeight = -1;

  const tick = () => {
    if (cancelled) return;

    const { width, height } = element.getBoundingClientRect();
    const hasSize = width > 0 && height > 0;
    const unchanged = width === lastWidth && height === lastHeight;
    lastWidth = width;
    lastHeight = height;
    stableCount = hasSize && unchanged ? stableCount + 1 : 0;
    frame += 1;

    if ((hasSize && stableCount >= stableFrames) || frame >= maxFrames) {
      onStable();
      return;
    }

    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}

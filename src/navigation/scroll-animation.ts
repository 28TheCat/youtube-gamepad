// Keep one animation per scrolling element. Targets may change between frames.
export function createScrollAnimation() {
  type Motion = { x: number; y: number; time: number; frame: number };
  const motions = new Map<HTMLElement, Motion>();
  function cancel(element: HTMLElement) {
    const motion = motions.get(element);
    if (motion) { cancelAnimationFrame(motion.frame); motions.delete(element); }
  }
  function stop() {
    for (const motion of motions.values()) cancelAnimationFrame(motion.frame);
    motions.clear();
  }
  function scroll(element: HTMLElement, x: number, y: number) {
    const reduced = !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches;
    const existing = motions.get(element);
    if (reduced) {
      if (existing) { cancelAnimationFrame(existing.frame); motions.delete(element); }
      element.scrollTo({ left: x, top: y, behavior: 'instant' });
      return;
    }
    if (existing) { existing.x = x; existing.y = y; return; }
    const motion: Motion = { x, y, time: 0, frame: 0 };
    motions.set(element, motion);
    const tick = (time: number) => {
      if (!element.isConnected || document.hidden) { motions.delete(element); return; }
      const dt = motion.time ? Math.min(40, time - motion.time) : 16;
      motion.time = time;
      const left = element.scrollLeft, top = element.scrollTop;
      const targetX = Math.max(0, Math.min(element.scrollWidth - element.clientWidth, motion.x));
      const targetY = Math.max(0, Math.min(element.scrollHeight - element.clientHeight, motion.y));
      const distance = Math.max(Math.abs(targetX - left), Math.abs(targetY - top));
      const ratio = distance <= 1 ? 1 : 1 - Math.exp(-dt / 45);
      element.scrollTo({ left: left + (targetX - left) * ratio, top: top + (targetY - top) * ratio, behavior: 'instant' });
      if (distance <= 1 || (element.scrollLeft === left && element.scrollTop === top)) {
        element.scrollTo({ left: targetX, top: targetY, behavior: 'instant' });
        motions.delete(element);
      } else motion.frame = requestAnimationFrame(tick);
    };
    motion.frame = requestAnimationFrame(tick);
  }
  return { scroll, stop, cancel };
}

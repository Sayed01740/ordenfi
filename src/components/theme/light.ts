/**
 * Light drawing, through `<html data-light>`: a still background and no glass blur.
 * It is only for a device seen to be slow, and lasts until the tab closes. Layout, colours and small movements stay.
 */
const KEY = "ordenfi:light";
const EVENT = "ordenfi:light";

export function isLight() {
  return "light" in document.documentElement.dataset;
}

export function goLight() {
  if (isLight()) return;
  document.documentElement.dataset.light = "";
  try { sessionStorage.setItem(KEY, "1"); } catch { /* Private windows can refuse storage. */ }
  window.dispatchEvent(new Event(EVENT));
}

export function onLight(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

const FRAMES = 30;
const SLOW_MS = 30;

/**
 * Times the frames while the visitor scrolls. Two slow stretches in a row mean the device needs light drawing.
 * After that it marks each scroll with `data-scrolling`, so looping scenes can rest until it ends.
 */
export function watchScroll() {
  const root = document.documentElement;
  let rest = 0, frame = 0, last = 0, moved = 0, count = 0, total = 0, strikes = 0;
  const step = (now: number) => {
    frame = 0;
    const gap = now - last;
    // One long stop is a script or a page load, not slow drawing.
    if (last && gap < 250) { count++; total += gap; }
    last = now;
    if (count === FRAMES) {
      strikes = total / FRAMES > SLOW_MS ? strikes + 1 : 0;
      count = total = 0;
      if (strikes === 2) { goLight(); return; }
    }
    if (now - moved < 150) frame = requestAnimationFrame(step);
    else last = 0;
  };
  const scroll = () => {
    if (isLight()) {
      if (!rest) root.dataset.scrolling = "";
      clearTimeout(rest);
      rest = window.setTimeout(() => { rest = 0; delete root.dataset.scrolling; }, 180);
      return;
    }
    moved = performance.now();
    if (!frame) frame = requestAnimationFrame(step);
  };
  window.addEventListener("scroll", scroll, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(rest);
    delete root.dataset.scrolling;
    window.removeEventListener("scroll", scroll);
  };
}

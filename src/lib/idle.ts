type Connection = { saveData?: boolean; effectiveType?: string };

/** Whether the visitor's connection leaves room for files they have not asked for yet. */
export function canLoadAhead() {
  const link = (navigator as Navigator & { connection?: Connection }).connection;
  return !link?.saveData && !/2g$/.test(link?.effectiveType ?? "");
}

/** Runs once the page has loaded and is quiet, so it never competes with a tap. Returns a way to cancel. */
export function whenIdle(run: () => void, waitMs = 4000) {
  let idle = 0, timer = 0;
  const start = () => {
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(run, { timeout: waitMs });
    else timer = window.setTimeout(run, 600);
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
  return () => {
    window.removeEventListener("load", start);
    if (idle) window.cancelIdleCallback(idle);
    window.clearTimeout(timer);
  };
}

/** A device and connection that can fetch a whole page early without being slowed by it. */
export function isStrongDevice() {
  const { connection, deviceMemory = 8, hardwareConcurrency = 8 } = navigator as Navigator & { connection?: Connection; deviceMemory?: number };
  return canLoadAhead() && (connection?.effectiveType ?? "4g") === "4g" && deviceMemory >= 4 && hardwareConcurrency >= 4;
}

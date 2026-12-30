"use client";

import { setMotion, useMotionOn } from "./motion";

/** Lets a visitor turn the site's motion on or off, whatever the device setting is. */
export function MotionSwitch({ className }: { className?: string }) {
  const on = useMotionOn();
  return (
    <button type="button" role="switch" aria-checked={on} className={`motion-switch ${className ?? ""}`} onClick={() => setMotion(!on)}>
      <i aria-hidden="true" />Motion {on ? "on" : "off"}
    </button>
  );
}

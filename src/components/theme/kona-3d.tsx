"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { ACT_COLUMNS, ACT_ROWS, poseAt, type KonaAct } from "./kona-acts";
import { motionIsOn, onMotionChange } from "./motion";

/** The turn sheet holds one turn of the model, 8 frames across and 6 down. REST is where every act begins. */
const COLUMNS = 8, ROWS = 6, LAST = COLUMNS * ROWS - 1, REST = 18;
/** Seconds of quiet before Kona repeats the act without being asked. */
const QUIET = 9;

function show(layer: HTMLElement, frame: number, columns: number, rows: number) {
  layer.style.backgroundPosition = `${((frame % columns) / (columns - 1)) * 100}% ${(Math.floor(frame / columns) / (rows - 1)) * 100}%`;
}

async function load(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
}

/** Kona, rendered in 3D. Turns towards the pointer, sways when nothing moves, and does one act:
    on coming into view, on hover or tap, and now and then in between. */
export function Kona3D({ act, className }: { act: KonaAct; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const [turnLayer, actLayer] = node.children as unknown as HTMLElement[];
    let running = 0, last = 0, inView = false, ready = false, loading = false, actReady = false, gone = false;
    let at = REST, shown = -1, aim = 0, moved = -Infinity;
    let wanted = false, began = 0, playing = false, quietSince = 0, actShown = -1;

    function rest(now: number) {
      playing = false;
      quietSince = now;
      delete node!.dataset.acting;
      node!.style.removeProperty("--sunk");
      actLayer.style.transform = "";
    }
    function step(now: number) {
      running = requestAnimationFrame(step);
      const passed = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (playing) {
        const pose = poseAt(act, (now - began) / 1000);
        if (!pose) { rest(now); return; }
        const frame = Math.round(pose.frame);
        if (frame !== actShown) show(actLayer, actShown = frame, ACT_COLUMNS, ACT_ROWS);
        actLayer.style.transform = `translate3d(0, ${(-pose.lift * 100).toFixed(2)}%, 0)`;
        if (act === "hide") node!.style.setProperty("--sunk", Math.min(1, -pose.lift * 12).toFixed(3));
        return;
      }
      if (now - quietSince > QUIET * 1000) wanted = true;
      const start = wanted && actReady;
      const sway = 0.38 + 0.3 * Math.sin(now / 1500);
      const goal = start ? REST : (now - moved < 2600 ? aim : sway) * LAST;
      at += (goal - at) * (1 - Math.exp(-passed * (start ? 16 : 4.4)));
      const frame = Math.round(at);
      if (frame !== shown) show(turnLayer, shown = frame, COLUMNS, ROWS);
      if (start && Math.abs(at - REST) < 0.5) {
        wanted = false;
        playing = true;
        began = now;
        show(actLayer, actShown = 0, ACT_COLUMNS, ACT_ROWS);
        node!.dataset.acting = act;
      }
    }
    function sync() {
      cancelAnimationFrame(running);
      if (!motionIsOn()) { rest(0); delete node!.dataset.turning; }
      if (!motionIsOn() || !inView || document.hidden) { if (playing) rest(performance.now()); return; }
      if (ready) {
        node!.dataset.turning = "";
        last = performance.now();
        running = requestAnimationFrame(step);
      } else if (!loading) {
        loading = true;
        load("/theme/kona-turn.webp").then(() => {
          ready = true;
          if (!gone) sync();
          return load(`/theme/kona-${act}.webp`);
        }).then(() => { actReady = true; }).catch(() => { loading = false; /* What has loaded stays. */ });
      }
    }
    function look(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !inView) return;
      const box = node!.getBoundingClientRect();
      aim = Math.min(1, Math.max(0, 0.5 + (event.clientX - box.left - box.width * 0.44) / window.innerWidth));
      moved = performance.now();
    }
    const ask = () => { if (!playing) wanted = true; };
    const hover = (event: PointerEvent) => { if (event.pointerType === "mouse") ask(); };

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting !== inView) { inView = entry.isIntersecting; quietSince = performance.now(); sync(); }
      if (entry.intersectionRatio > 0.7) ask();
    }, { threshold: [0, 0.75] });
    observer.observe(node);
    const stop = onMotionChange(sync);
    window.addEventListener("pointermove", look, { passive: true });
    node.addEventListener("pointerenter", hover);
    node.addEventListener("click", ask);
    document.addEventListener("visibilitychange", sync);
    return () => {
      gone = true;
      cancelAnimationFrame(running);
      observer.disconnect();
      stop();
      window.removeEventListener("pointermove", look);
      node.removeEventListener("pointerenter", hover);
      node.removeEventListener("click", ask);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [act]);

  return <div ref={ref} className={`kona-3d ${className ?? ""}`} aria-hidden="true"><i /><i style={{ "--act": `url("/theme/kona-${act}.webp")` } as CSSProperties} /></div>;
}

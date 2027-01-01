"use client";

import { useEffect, useRef } from "react";
import { ACT_COLUMNS, poseAt, type KonaAct } from "./kona-acts";
import { canLoadAhead, whenIdle } from "@/lib/idle";
import { motionIsOn, onMotionChange } from "./motion";

/** The turn sheet holds one turn of the model, 8 frames across and 6 down. REST is where every act begins. */
export const COLUMNS = 8, LAST = 47, REST = 18;
/** Seconds of quiet before Kona repeats the act without being asked. */
const QUIET = 9;
/** Pixels of one frame in the full and the small sheets. A turn frame sits in the middle of the wider act frame. */
const FULL = { act: 432, turn: 368, height: 448, suffix: "" };
export const SMALL = { act: 270, turn: 230, height: 280, suffix: "-small" };

/** Where a frame goes on the canvas. Kona stands right of the middle in an act frame, so that frame moves
    left by as much as a turn frame moves right. Without this Kona jumps sideways between the two. */
export const frameLeft = (size: typeof FULL, width: number) => (width === size.act ? size.turn - size.act : size.act - size.turn) / 2;

/** Decoded away from the page's own thread, once, and kept while a Kona on the page needs it. */
export async function load(name: string) {
  const reply = await fetch(`/theme/kona-${name}.webp`, { priority: "low" });
  if (!reply.ok) throw new Error("Kona's sheet did not load");
  return createImageBitmap(await reply.blob());
}

/** Kona, rendered in 3D. Turns towards the mouse, sways when nothing moves, and does one act:
    on coming into view, on hover or tap, and now and then in between. */
export function Kona3D({ act, className }: { act: KonaAct; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    const canvas = node?.querySelector("canvas");
    // A software canvas copies one small frame at a time, so the whole sheet never goes to the graphics memory.
    const pen = canvas?.getContext("2d", { willReadFrequently: true });
    if (!node || !canvas || !pen) return;

    const wanted = node.clientWidth * Math.min(2, window.devicePixelRatio || 1);
    const size = wanted <= 260 ? SMALL : FULL;
    const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    canvas.width = size.act;
    canvas.height = size.height;

    let actSheet: ImageBitmap | null = null, turnSheet: ImageBitmap | null = null;
    let running = 0, last = 0, inView = false, loading = false, gone = false;
    let at = REST, aim = 0, moved = -Infinity, drawn = "";
    let asked = false, playing = false, began = 0, quietSince = 0;

    function draw(sheet: ImageBitmap, width: number, frame: number) {
      const key = `${width}:${frame}`;
      if (key === drawn) return;
      drawn = key;
      pen!.clearRect(0, 0, size.act, size.height);
      pen!.drawImage(sheet, (frame % ACT_COLUMNS) * width, Math.floor(frame / COLUMNS) * size.height, width, size.height, frameLeft(size, width), 0, width, size.height);
    }
    function rest(now: number) {
      playing = false;
      quietSince = now;
      delete node!.dataset.acting;
      node!.style.removeProperty("--sunk");
      canvas!.style.transform = "";
    }
    function step(now: number) {
      running = requestAnimationFrame(step);
      const passed = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (playing) {
        const pose = poseAt(act, (now - began) / 1000);
        if (!pose) { rest(now); return; }
        draw(actSheet!, size.act, Math.round(pose.frame));
        canvas!.style.transform = `translate3d(0, ${(-pose.lift * 100).toFixed(2)}%, 0)`;
        if (act === "hide") node!.style.setProperty("--sunk", Math.min(1, -pose.lift * 12).toFixed(3));
        return;
      }
      if (now - quietSince > QUIET * 1000) asked = true;
      if (turnSheet) {
        const sway = 0.38 + 0.3 * Math.sin((now - quietSince) / 1500);
        const goal = asked ? REST : (now - moved < 2600 ? aim : sway) * LAST;
        at += (goal - at) * (1 - Math.exp(-passed * (asked ? 16 : 4.4)));
        draw(turnSheet, size.turn, Math.round(at));
      } else {
        draw(actSheet!, size.act, 0);
        canvas!.style.transform = `rotate(${(1.3 * Math.sin((now - quietSince) / 900)).toFixed(2)}deg)`;
      }
      if (asked && Math.abs(at - REST) < 0.5) {
        asked = false;
        playing = true;
        began = now;
        node!.dataset.acting = act;
      }
    }
    function sync() {
      cancelAnimationFrame(running);
      if (!motionIsOn()) delete node!.dataset.ready;
      if (!motionIsOn() || !inView || document.hidden || !actSheet) { if (playing) rest(performance.now()); return; }
      last = performance.now();
      if (!node!.dataset.ready) { quietSince = last; draw(actSheet, size.act, 0); node!.dataset.ready = ""; }
      running = requestAnimationFrame(step);
    }
    /** The act comes first. Only a mouse can lead Kona's eyes, so touch screens skip the turn sheet. */
    async function fetchSheets() {
      if (loading || !motionIsOn() || !canLoadAhead()) return;
      loading = true;
      try {
        const first = await load(act + size.suffix);
        if (gone) { first.close(); return; }
        actSheet = first;
        sync();
        if (!mouse) return;
        const second = await load(`turn${size.suffix}`);
        if (gone) second.close(); else turnSheet = second;
      } catch { loading = false; /* What has loaded stays, and the still picture stays under it. */ }
    }
    function look(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !inView) return;
      const box = node!.getBoundingClientRect();
      aim = Math.min(1, Math.max(0, 0.5 + (event.clientX - box.left - box.width * 0.44) / window.innerWidth));
      moved = performance.now();
    }
    const ask = () => { if (!playing) asked = true; };
    const hover = (event: PointerEvent) => { if (event.pointerType === "mouse") ask(); };
    const motionChanged = () => { if (near) void fetchSheets(); sync(); };

    let near = false, cancelWait = () => {};
    const nearby = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      cancelWait();
      // The page itself comes first. Kona is a still picture until then.
      if (near) cancelWait = whenIdle(() => void fetchSheets(), 1200);
    }, { rootMargin: "900px 0px" });
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting !== inView) { inView = entry.isIntersecting; quietSince = performance.now(); sync(); }
      if (entry.intersectionRatio > 0.7) ask();
    }, { threshold: [0, 0.75] });
    nearby.observe(node);
    observer.observe(node);
    const stop = onMotionChange(motionChanged);
    if (mouse) window.addEventListener("pointermove", look, { passive: true });
    node.addEventListener("pointerenter", hover);
    node.addEventListener("click", ask);
    document.addEventListener("visibilitychange", sync);
    return () => {
      gone = true;
      cancelWait();
      cancelAnimationFrame(running);
      nearby.disconnect();
      observer.disconnect();
      stop();
      window.removeEventListener("pointermove", look);
      node.removeEventListener("pointerenter", hover);
      node.removeEventListener("click", ask);
      document.removeEventListener("visibilitychange", sync);
      actSheet?.close();
      turnSheet?.close();
    };
  }, [act]);

  return <div ref={ref} className={`kona-3d ${className ?? ""}`} aria-hidden="true"><canvas /></div>;
}

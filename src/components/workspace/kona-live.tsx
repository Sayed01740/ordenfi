"use client";

import { useEffect, useRef } from "react";
import { COLUMNS, frameLeft, LAST, load, REST, SMALL } from "@/components/theme/kona-3d";
import { poseAt } from "@/components/theme/kona-acts";
import { motionIsOn, onMotionChange } from "@/components/theme/motion";
import { canLoadAhead, whenIdle } from "@/lib/idle";
import type { KonaChatAct, KonaCue } from "./kona-chat-cue";

/** Frames 0 to 11 reach the pose, and 11 to 39 is one loop that ends where it began. */
const REACHED = 11, LOOP = 28;
/** Seconds for one loop, how many loops, and whether Kona then stays in the pose. */
const acts: Record<KonaChatAct, { seconds: number; times: number; stays?: boolean }> = {
  wave: { seconds: 0.95, times: 3 },
  read: { seconds: 2.2, times: 2, stays: true },
  think: { seconds: 3.2, times: Infinity },
  point: { seconds: 1.5, times: 3, stays: true },
  happy: { seconds: 0.9, times: 3 },
  sad: { seconds: 2.4, times: 2, stays: true },
};
/** What Kona does unasked, in turn, after this many quiet seconds. Happy stays for confirmed transactions. */
const UNASKED = ["wink", "wave"] as const, QUIET = 10;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Kona in 3D, for the chat and the button that opens it. `alive` Kona looks around and follows the mouse all the
    time. Otherwise Kona moves only when something happens, so the amounts in a conversation stay easy to read. */
export function KonaLive({ place, cue, alive, autoPilot, busy }: { place: "button" | "chat"; cue: KonaCue; alive: boolean; autoPilot: boolean; busy: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const wanted = useRef({ cue, alive });
  const wake = useRef(() => {});

  useEffect(() => {
    wanted.current = { cue, alive };
    wake.current();
  }, [cue, alive]);

  useEffect(() => {
    const node = ref.current;
    const canvas = node?.querySelector("canvas");
    const pen = canvas?.getContext("2d", { willReadFrequently: true });
    if (!node || !canvas || !pen) return;
    canvas.width = SMALL.act;
    canvas.height = SMALL.height;

    const mouse = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const sheets = new Map<string, ImageBitmap>();
    const loading = new Set<string>();
    /** Greetings and celebrations that are over. Clearing the message box does not bring them back. */
    const seen = new Set<string>();
    let running = 0, last = 0, inView = false, gone = false, drawn = "";
    let act: KonaChatAct | "wink" | null = null, key = "", played = "";
    let phase: "rest" | "in" | "loop" | "stay" | "out" = "rest";
    let reach = 0, turn = 0, turns = 0;
    let at = REST, aim = REST, moved = -Infinity, winked = 0;
    let quietSince = performance.now(), unasked: "wink" | "wave" | null = null, count = 0;
    // On the button Kona waits for the page, so the money tools are ready first.
    let allowed = place === "chat";

    function draw(name: string, width: number, frame: number) {
      const sheet = sheets.get(name), next = `${name}:${frame}`;
      if (!sheet || next === drawn) return;
      drawn = next;
      pen!.clearRect(0, 0, SMALL.act, SMALL.height);
      pen!.drawImage(sheet, (frame % COLUMNS) * width, Math.floor(frame / COLUMNS) * SMALL.height, width, SMALL.height, frameLeft(SMALL, width), 0, width, SMALL.height);
      // The light stays on the chest while Kona turns.
      node!.style.setProperty("--chest", `${(name === "turn" ? 35.7 + 0.32 * frame : 41.5).toFixed(1)}%`);
      node!.dataset.ready = "";
    }
    async function fetchSheet(name: string) {
      if (sheets.has(name) || loading.has(name) || !allowed || !canLoadAhead()) return;
      loading.add(name);
      try {
        const sheet = await load(name + SMALL.suffix);
        if (gone) { sheet.close(); return; }
        sheets.set(name, sheet);
        loading.delete(name);
        start();
      } catch { /* The picture that is already there stays. It is not asked for again. */ }
    }
    /** Thinking comes back with every message. The other sheets go once Kona has moved on. */
    function tidy(keep: string) {
      for (const [name, sheet] of sheets) if (name !== keep && name !== "turn" && (place === "button" || (name !== "think" && name !== "read"))) { sheet.close(); sheets.delete(name); }
    }
    function step(now: number) {
      running = 0;
      const passed = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { cue: next, alive: awake } = wanted.current;
      const pending = next && next.key !== played && !seen.has(next.key) ? next : null;
      let lift = 0;

      if (phase === "rest") {
        if (awake && !pending && !unasked && now - quietSince > QUIET * 1000) unasked = UNASKED[count++ % UNASKED.length];
        if (pending || !awake) unasked = null;
        const waiting = pending ?? (unasked ? { act: unasked, key: "unasked" } : null);
        if (waiting && !sheets.has(waiting.act)) void fetchSheet(waiting.act);
        const sway = (0.38 + 0.3 * Math.sin((now - quietSince) / 1500)) * LAST;
        const goal = waiting || !awake ? REST : now - moved < 2600 ? aim : sway;
        at += (goal - at) * (1 - Math.exp(-passed * (waiting ? 16 : 5)));
        const settled = Math.abs(goal - at) < 0.4;
        if (sheets.has("turn")) draw("turn", SMALL.turn, Math.round(at));
        if (waiting && settled && sheets.has(waiting.act)) {
          act = waiting.act; key = waiting.key;
          if (pending) played = key;
          phase = "in"; reach = turn = turns = winked = 0;
          if (pending && (act === "wave" || act === "happy")) seen.add(key);
          tidy(act);
        } else if (settled && !(awake && sheets.has("turn"))) return;
      } else if (act === "wink") {
        winked += passed * (pending ? 3 : 1);
        const pose = poseAt("wink", winked);
        if (pose) draw("wink", SMALL.act, Math.round(pose.frame));
        else { phase = "rest"; at = REST; quietSince = now; unasked = null; }
      } else {
        const { seconds, times, stays } = acts[act!];
        const over = unasked ? Boolean(pending) : next?.key !== key;
        if (phase === "in") {
          reach = Math.min(1, reach + passed / 0.42);
          if (over) phase = "out"; else if (reach === 1) phase = "loop";
        } else if (phase === "loop") {
          // A new event does not wait for the whole loop.
          turn += (passed / seconds) * (over ? Math.max(3, seconds * 3) : 1);
          if (turn >= 1) { turn = 0; turns++; if (over || (turns >= times && !stays)) phase = "out"; else if (turns >= times) phase = "stay"; }
        } else if (phase === "stay") {
          if (over) phase = "out";
        } else {
          reach = Math.max(0, reach - passed / 0.32);
          if (reach === 0) { phase = "rest"; at = REST; quietSince = now; unasked = null; }
        }
        draw(act!, SMALL.act, Math.round(phase === "loop" ? REACHED + turn * LOOP : ease(reach) * REACHED));
        if (act === "happy" && phase === "loop") lift = 0.11 * Math.abs(Math.sin(turn * Math.PI * 2));
        node!.style.translate = lift ? `0 ${(-lift * 100).toFixed(2)}%` : "";
        if (phase === "stay") return;
      }
      running = requestAnimationFrame(step);
    }
    function start() {
      if (running || gone || !inView || document.hidden || !motionIsOn()) return;
      last = performance.now();
      running = requestAnimationFrame(step);
    }
    function sync() {
      cancelAnimationFrame(running);
      running = 0;
      if (!motionIsOn()) { delete node!.dataset.ready; drawn = ""; phase = "rest"; node!.style.translate = ""; }
      start();
    }
    wake.current = () => {
      // The same event can come back later, such as thinking about the next message.
      if (wanted.current.cue?.key !== played) played = "";
      if (inView && wanted.current.alive && motionIsOn()) void fetchSheet("turn");
      start();
    };
    function look(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !inView || !wanted.current.alive) return;
      const box = node!.getBoundingClientRect();
      aim = LAST * Math.min(1, Math.max(0, 0.5 + (event.clientX - box.left - box.width * 0.44) / window.innerWidth));
      moved = performance.now();
      start();
    }

    let cancelWait = () => {};
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === inView) return;
      inView = entry.isIntersecting;
      cancelWait();
      if (inView) {
        // Every opening of an empty chat gets its greeting.
        if (wanted.current.cue?.act === "wave" && phase === "rest") { played = ""; seen.delete("wave"); }
        quietSince = performance.now();
        wake.current();
        cancelWait = whenIdle(() => {
          allowed = true;
          if (place === "button") wake.current(); else if (motionIsOn()) void fetchSheet("think");
        }, 1200);
      }
      sync();
    });
    observer.observe(node);
    /** The mouse on the button, or the keyboard, gets a wave. */
    const greet = () => { if (phase === "rest" && wanted.current.alive) { unasked = "wave"; start(); } };
    const button = place === "button" ? node.closest("button") : null;
    button?.addEventListener("pointerenter", greet);
    button?.addEventListener("focus", greet);
    const stop = onMotionChange(() => { wake.current(); sync(); });
    if (mouse) window.addEventListener("pointermove", look, { passive: true });
    document.addEventListener("visibilitychange", sync);
    return () => {
      gone = true;
      wake.current = () => {};
      cancelWait();
      cancelAnimationFrame(running);
      observer.disconnect();
      stop();
      button?.removeEventListener("pointerenter", greet);
      button?.removeEventListener("focus", greet);
      window.removeEventListener("pointermove", look);
      document.removeEventListener("visibilitychange", sync);
      sheets.forEach((sheet) => sheet.close());
    };
  }, [place]);

  return <div ref={ref} className={`kona-3d ${place === "chat" ? "kona-live" : "kona-button"}`} data-large={(place === "chat" && alive) || undefined} data-act={cue?.act} aria-hidden="true"><canvas />{autoPilot && <i className="kona-light" data-busy={busy || undefined} />}</div>;
}

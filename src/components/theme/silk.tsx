"use client";

import { useEffect, useRef } from "react";
import { whenIdle } from "@/lib/idle";
import { motionIsOn, onMotionChange } from "./motion";
import { isLight, onLight, goLight, watchScroll } from "./light";
import { createCloth, type Cloth, type ClothNews } from "./silk-cloth";
import type { SilkMessage } from "./silk-worker";

/** Draws in a worker, so a busy graphics chip never holds up a tap or a scroll. Older browsers draw on the page. */
function openCloth(canvas: HTMLCanvasElement, tell: (news: ClothNews) => void): Cloth {
  if (typeof Worker === "undefined" || !canvas.transferControlToOffscreen) return createCloth(canvas, tell);
  const worker = new Worker(new URL("./silk-worker.ts", import.meta.url));
  const send = (message: SilkMessage, moved: Transferable[] = []) => worker.postMessage(message, moved);
  const offscreen = canvas.transferControlToOffscreen();
  worker.onmessage = ({ data }: MessageEvent<ClothNews>) => tell(data);
  send({ canvas: offscreen }, [offscreen]);
  return {
    size: (width, height) => send({ size: [width, height] }),
    scroll: (top) => send({ scroll: top }),
    play: (on) => send({ play: on }),
    still: () => send({ still: true }),
    stop: () => worker.terminate(),
  };
}

/** The moving cloth behind every page. One small canvas, drawn soft and stretched to the window. */
export function Silk() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let close = () => {};
    let closed = false, picture = "";
    const cancel = whenIdle(() => {
      const canvas = document.createElement("canvas");
      host.append(canvas);
      const cloth = openCloth(canvas, (news) => {
        if (news === "ready") host.dataset.ready = "true";
        else if (news === "slow") goLight();
        else void showPicture(news);
      });
      // Light drawing swaps the canvas for the same view as a plain picture.
      const showPicture = async (blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url;
        try { await image.decode(); } catch { URL.revokeObjectURL(url); return; }
        if (closed) { URL.revokeObjectURL(url); return; }
        picture = url;
        host.style.background = `url("${url}") center / 100% 100% no-repeat`;
        cloth.stop();
        canvas.remove();
      };
      const resize = () => cloth.size(window.innerWidth, window.innerHeight);
      const scroll = () => cloth.scroll(window.scrollY);
      const sync = () => cloth.play(motionIsOn() && !document.hidden && !isLight());
      resize();
      scroll();
      sync();
      const stop = onMotionChange(sync);
      const stopLight = onLight(cloth.still);
      if (isLight()) cloth.still();
      const stopWatch = watchScroll();
      window.addEventListener("resize", resize);
      window.addEventListener("scroll", scroll, { passive: true });
      document.addEventListener("visibilitychange", sync);
      close = () => {
        cloth.stop();
        stop();
        stopLight();
        stopWatch();
        window.removeEventListener("resize", resize);
        window.removeEventListener("scroll", scroll);
        document.removeEventListener("visibilitychange", sync);
        canvas.remove();
        if (picture) URL.revokeObjectURL(picture);
        host.style.background = "";
        delete host.dataset.ready;
      };
    }, 1500);
    return () => { closed = true; cancel(); close(); };
  }, []);

  return <div ref={ref} className="silk" aria-hidden="true" />;
}

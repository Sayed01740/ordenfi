import { createCloth, type Cloth } from "./silk-cloth";

export type SilkMessage = { canvas?: OffscreenCanvas; size?: [number, number]; scroll?: number; play?: boolean; still?: boolean };

let cloth: Cloth | null = null;

self.onmessage = ({ data }: MessageEvent<SilkMessage>) => {
  if (data.canvas) cloth = createCloth(data.canvas, (news) => self.postMessage(news));
  if (data.size) cloth?.size(...data.size);
  if (data.scroll !== undefined) cloth?.scroll(data.scroll);
  if (data.play !== undefined) cloth?.play(data.play);
  if (data.still) cloth?.still();
};

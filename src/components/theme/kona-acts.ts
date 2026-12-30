/** What Kona does in each place. Every sheet holds 40 frames, 8 across and 5 down:
    0 is the resting pose, 11 is the pose reached, and 11 to 39 is one loop that ends where it began. */
export const ACT_COLUMNS = 8, ACT_ROWS = 5;
const REACHED = 11, LOOP = 28, END = 39;

export type KonaAct = "wave" | "wink" | "happy" | "hide";
/** `lift` is a share of Kona's height: above 0 is a hop, below 0 is behind the edge Kona stands on. */
export type KonaPose = { frame: number; lift: number };

const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const loop = (t: number, seconds: number) => REACHED + ((t / seconds) % 1) * LOOP;

/** Reach the pose, repeat the loop, then return to rest. */
function repeat(t: number, seconds: number, times: number, lift = (turns: number) => 0 * turns): KonaPose | null {
  const reach = 0.42, held = seconds * times;
  if (t < reach) return { frame: ease(t / reach) * REACHED, lift: 0 };
  if (t < reach + held) return { frame: loop(t - reach, seconds), lift: lift((t - reach) / seconds) };
  const back = (t - reach - held) / 0.38;
  return back < 1 ? { frame: (1 - ease(back)) * REACHED, lift: 0 } : null;
}

const HIDDEN = -1.08, PEEK = -0.5;
const acts: Record<KonaAct, (t: number) => KonaPose | null> = {
  wave: (t) => repeat(t, 0.95, 3),
  happy: (t) => repeat(t, 0.9, 3, (turns) => 0.11 * Math.abs(Math.sin(turns * Math.PI * 2))),
  wink(t) {
    if (t < 1.15) return { frame: (t / 1.15) * END, lift: 0 };
    if (t < 2.1) return { frame: END, lift: 0 };
    return t < 2.7 ? { frame: (1 - ease((t - 2.1) / 0.6)) * END, lift: 0 } : null;
  },
  /** Hands up, down behind the edge, a look left and right, then back on top. */
  hide(t) {
    if (t < 0.35) return { frame: ease(t / 0.35) * REACHED, lift: 0 };
    if (t < 0.8) return { frame: REACHED, lift: HIDDEN * ease((t - 0.35) / 0.45) };
    if (t < 1.4) return { frame: REACHED, lift: HIDDEN };
    if (t < 1.9) return { frame: REACHED, lift: HIDDEN + (PEEK - HIDDEN) * ease((t - 1.4) / 0.5) };
    if (t < 3.9) return { frame: loop(t - 1.9, 2), lift: PEEK };
    if (t < 4.4) return { frame: REACHED, lift: PEEK * (1 - ease((t - 3.9) / 0.5)) };
    return t < 4.8 ? { frame: (1 - ease((t - 4.4) / 0.4)) * REACHED, lift: 0 } : null;
  },
};

/** Kona's pose `seconds` into an act, or null once it is over. */
export const poseAt = (act: KonaAct, seconds: number) => acts[act](seconds);

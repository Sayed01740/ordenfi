"use client";

import { useRef, type ReactNode } from "react";
import { motion, MotionConfig, useScroll, useTransform } from "framer-motion";
import { Kona3D } from "@/components/theme/kona-3d";
import { useMotionOn } from "@/components/theme/motion";
import styles from "./ordenfi-landing.module.css";

/** The product board leans back, then stands up as the page scrolls. Kona stands on its edge. */
export function HeroStage({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const on = useMotionOn();
  const { scrollYProgress } = useScroll({ target: stage, offset: ["start end", "end start"] });
  const lean = useTransform(scrollYProgress, [0, 0.42], [24, 0]);
  const grow = useTransform(scrollYProgress, [0, 0.42], [0.9, 1]);
  return (
    <MotionConfig reducedMotion="never">
      <div ref={stage} className={styles.stage}>
        <motion.div className={styles.board} style={on ? { rotateX: lean, scale: grow } : undefined}><Kona3D act="wave" className={styles.host} />{children}</motion.div>
      </div>
    </MotionConfig>
  );
}

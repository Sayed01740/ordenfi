/*
 * From Uiverse.io by chicogale - https://uiverse.io/chicogale/brown-panda-75
 * MIT License, Copyright (c) chicogale (federico)
 */

"use client";

import { useId } from "react";
import styles from "./kona-view-toggle.module.css";

export function KonaViewToggle({ docked, onDockChange }: {
  docked: boolean;
  onDockChange: (docked: boolean) => void;
}) {
  const id = useId();

  return (
    <div className={`${styles.wrapper} kona-dock-toggle`} title={docked ? "Switch to pop-up" : "Dock Kona on the right"}>
      <input
        className={styles.checkbox}
        id={id}
        type="checkbox"
        role="switch"
        checked={docked}
        onChange={event => onDockChange(event.currentTarget.checked)}
        aria-label="Dock Kona on the right"
      />
      <label className={styles.toggle} htmlFor={id}>
        <span className={styles.track}>
          <span className={styles.trackGlow} />
          <span className={styles.trackDots} aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </span>
        <span className={styles.thumb} aria-hidden="true">
          <span className={styles.thumbShadow} />
          <span className={styles.thumbHighlight} />
          <span className={styles.thumbIcon}>
            <svg viewBox="0 0 24 24">
              <path d="M16.5 12c0-2.48-2.02-4.5-4.5-4.5S7.5 9.52 7.5 12s2.02 4.5 4.5 4.5 4.5-2.02 4.5-4.5Zm-4.5 7.5A7.5 7.5 0 1 1 19.5 12a7.5 7.5 0 0 1-7.5 7.5Zm0-16.5a9 9 0 0 0-9 9H0l3.89 3.89.07.14L8 12H5a7 7 0 1 1 2.06 4.94l-1.42 1.42A9 9 0 1 0 12 3Z" />
            </svg>
          </span>
        </span>
        <span className={styles.particles} aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </span>
      </label>
      <span className={styles.labels} aria-hidden="true">
        <span>Pop</span>
        <span>Dock</span>
      </span>
    </div>
  );
}

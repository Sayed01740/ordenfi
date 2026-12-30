"use client";

import { useSyncExternalStore } from "react";

/**
 * Motion is on or off for the whole site through `<html data-motion>`.
 * It follows the device setting until the visitor uses the Motion switch in the footer.
 */
const KEY = "ordenfi:motion";
const EVENT = "ordenfi:motion";

export function motionIsOn() {
  return document.documentElement.dataset.motion === "on";
}

export function setMotion(on: boolean) {
  document.documentElement.dataset.motion = on ? "on" : "off";
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* Private windows can refuse storage. */ }
  window.dispatchEvent(new Event(EVENT));
}

export function onMotionChange(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

export function useMotionOn() {
  return useSyncExternalStore(onMotionChange, motionIsOn, () => false);
}

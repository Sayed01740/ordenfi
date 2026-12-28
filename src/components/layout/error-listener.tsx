"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

export function ErrorListener() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => reportError("page", event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => reportError("page", event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}

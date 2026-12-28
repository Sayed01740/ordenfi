"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LEGACY_DOC_ANCHORS } from "@/lib/docs/nav";

/** Old links such as /docs#bridge open the page that replaced that section. */
export function LegacyAnchorRedirect() {
  const router = useRouter();
  useEffect(() => {
    const target = LEGACY_DOC_ANCHORS[window.location.hash.slice(1)];
    if (target && target !== "/docs") router.replace(target);
  }, [router]);
  return null;
}

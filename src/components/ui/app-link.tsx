"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ComponentProps } from "react";
import { isStrongDevice, whenIdle } from "@/lib/idle";

/** A thin bar at the top while the next page is on its way, so a tap never looks ignored. */
function OnItsWay() {
  return useLinkStatus().pending ? <span className="link-bar" aria-hidden="true" /> : null;
}

/** A link to a heavy page. A strong device fetches the page while this one is quiet.
    Any other device starts on the first touch, hover or focus, so reading a page costs nothing extra. */
export function AppLink({ href, children, ...rest }: Omit<ComponentProps<typeof Link>, "href" | "prefetch"> & { href: string }) {
  const router = useRouter();
  const ahead = () => router.prefetch(href);
  useEffect(() => isStrongDevice() ? whenIdle(() => router.prefetch(href)) : undefined, [router, href]);
  return <Link href={href} prefetch={false} onPointerEnter={ahead} onTouchStart={ahead} onFocus={ahead} {...rest}>{children}<OnItsWay /></Link>;
}

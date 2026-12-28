"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

/** Shown only when the root layout itself fails, so it cannot rely on the site's styles. */
export default function RootError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => reportError("page-crash", error), [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#111315", color: "#f4f4f5", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Ordenfi could not load</h1>
          <p style={{ margin: "0 0 20px", lineHeight: 1.5 }}>If you had just sent a payment, check your wallet activity before trying again.</p>
          <button type="button" onClick={() => window.location.reload()} style={{ padding: "10px 16px", borderRadius: 10, border: 0, fontSize: 15, cursor: "pointer" }}>Reload the page</button>
        </main>
      </body>
    </html>
  );
}

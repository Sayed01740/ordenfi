import type { ReactNode } from "react";

/** The centred page opening: small spaced label, gradient title, one line of help. */
export function PageHead({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <p className="page-kicker">{kicker}</p>
      <h1 className="sweep">{title}</h1>
      {children && <div className="page-lead">{children}</div>}
    </header>
  );
}

# Landing Footer Redesign

## Intent

Replace the current cinematic landing footer with the supplied editorial contact-card structure. The new footer should feel calmer, more direct, and easier to scan while retaining Ordenfi's dark graphite and lime identity.

## Goals

- Use a large two-line `Your money. In order.` headline inside one rounded dark container.
- Make `support@ordenfi.xyz`, `/app`, and `https://x.com/ordenfi` the three primary contact/action destinations.
- Keep the existing landing anchors for Features, How it works, and Use cases, plus the Docs route.
- Fit without horizontal overflow on 390px mobile and normal desktop widths.
- Preserve visible focus states, external-link disclosure, and reduced-motion safety.

## Non-goals and anti-goals

- Do not invent follower counts, meeting links, additional social profiles, legal routes, or claims.
- Do not retain the marquee, oversized background wordmark, remote font import, or scroll-trigger animation from the current footer.
- Do not change the rest of the landing page.

## Constraints

- Reuse the current Next.js, React, Tailwind, Lucide, brand tokens, official social constants, and existing routes.
- Use Host Grotesk through the existing project typography rather than the template's Geist reference.
- Keep official contact details centralized in `src/lib/social.ts`.

## Approaches

1. **Literal template port:** closest to the pasted markup, but would ship fake social metrics, unavailable routes, and another font. Rejected.
2. **Restyle the existing cinematic footer:** preserves compatibility but keeps unnecessary GSAP, marquee, and visual noise. Rejected.
3. **Replace the footer internals with an Ordenfi-adapted editorial card:** selected because it preserves the supplied composition while using only truthful product content and existing routes.

## Approved structure

- Large card with restrained radial light and a quiet dot field.
- Headline split into `Your money.` and muted `In order.` lines.
- Three action groups: Support, Open workspace, Follow along.
- Explore links: Features, How it works, Use cases, Documentation.
- Final rule and a concise 2026 Ordenfi / Arc Network copyright line.


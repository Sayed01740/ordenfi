import { describe, expect, it } from "vitest";
import { getLandingFooterLinks, ORDENFI_SUPPORT_EMAIL, ORDENFI_SUPPORT_MAILTO, ORDENFI_X_HANDLE, ORDENFI_X_URL } from "./social";

describe("official Ordenfi contact links", () => {
  it("points visitors to the official X profile and support inbox", () => {
    expect({
      xUrl: ORDENFI_X_URL,
      xHandle: ORDENFI_X_HANDLE,
      email: ORDENFI_SUPPORT_EMAIL,
      mailto: ORDENFI_SUPPORT_MAILTO,
    }).toEqual({
      xUrl: "https://x.com/ordenfi",
      xHandle: "@ordenfi",
      email: "support@ordenfi.xyz",
      mailto: "mailto:support@ordenfi.xyz",
    });
  });

  it("builds the truthful landing footer navigation without placeholder destinations", () => {
    expect(getLandingFooterLinks()).toEqual({
      primary: [
        { label: "support@ordenfi.xyz", href: "mailto:support@ordenfi.xyz", kind: "email" },
        { label: "Go to App", href: "/app", kind: "app" },
        { label: "@ordenfi", href: "https://x.com/ordenfi", kind: "social" },
      ],
      explore: [
        { label: "Features", href: "#features" },
        { label: "How it works", href: "#workflow" },
        { label: "Use cases", href: "#use-cases" },
        { label: "Documentation", href: "/docs" },
      ],
    });
  });
});

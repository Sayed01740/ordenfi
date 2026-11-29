/** Official project social links */
export const ORDENFI_X_URL = "https://x.com/ordenfi";
export const ORDENFI_X_HANDLE = "@ordenfi";
export const ORDENFI_SUPPORT_EMAIL = "support@ordenfi.xyz";
export const ORDENFI_SUPPORT_MAILTO = `mailto:${ORDENFI_SUPPORT_EMAIL}`;
export const AGFUSION_X_URL = ORDENFI_X_URL;
export const AGFUSION_X_HANDLE = ORDENFI_X_HANDLE;

export function getLandingFooterLinks(options: {
  supportEmail?: string;
  appUrl?: string;
  appLabel?: string;
  xUrl?: string;
  xHandle?: string;
  docsUrl?: string;
} = {}) {
  const supportEmail = options.supportEmail ?? ORDENFI_SUPPORT_EMAIL;
  return {
    primary: [
      { label: supportEmail, href: `mailto:${supportEmail}`, kind: "email" as const },
      { label: options.appLabel ?? "Go to App", href: options.appUrl ?? "/app", kind: "app" as const },
      { label: options.xHandle ?? ORDENFI_X_HANDLE, href: options.xUrl ?? ORDENFI_X_URL, kind: "social" as const },
    ],
    explore: [
      { label: "Features", href: "#features" },
      { label: "How it works", href: "#workflow" },
      { label: "Use cases", href: "#use-cases" },
      { label: "Documentation", href: options.docsUrl ?? "/docs" },
    ],
  };
}

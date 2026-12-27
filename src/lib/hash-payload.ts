/** JSON carried after "#" in a link. Browsers do not send that part, so it stays out of server logs. */
export function encodeHashPayload(value: unknown): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(JSON.stringify(value))) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Untrusted: the caller must validate the result. */
export function decodeHashPayload(encoded: string, maxLength: number): unknown {
  try {
    if (encoded.length > maxLength) throw new Error("too long");
    const binary = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
  } catch {
    throw new Error("This link is damaged or incomplete. Ask for a new one.");
  }
}

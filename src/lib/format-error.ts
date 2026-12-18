/**
 * Converts unknown thrown values (Error, viem error, EIP-1193 plain object,
 * string, etc.) into a readable single-string message, never "[object Object]".
 */
export function formatErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const seen = new Set<unknown>();

  function extract(value: unknown, depth = 0): string | null {
    if (value == null || depth > 4) return null;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed || trimmed === "[object Object]") return null;
      return trimmed;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    if (typeof value !== "object") return null;
    if (seen.has(value)) return null;
    seen.add(value);

    const obj = value as Record<string, unknown>;
    const candidateKeys = ["reason", "detail", "details", "shortMessage", "message", "error_description"];
    const genericMessages = new Set([
      "An unknown RPC error occurred.",
      "Internal JSON-RPC error.",
      "Transaction failed.",
    ]);
    for (const key of candidateKeys) {
      if (key in obj) {
        const found = extract(obj[key], depth + 1);
        if (found && !genericMessages.has(found)) return found;
      }
    }

    if ("error" in obj) {
      const nested = extract(obj.error, depth + 1);
      if (nested) return nested;
    }
    if ("data" in obj) {
      const nested = extract(obj.data, depth + 1);
      if (nested) return nested;
    }
    if ("cause" in obj) {
      const nested = extract(obj.cause, depth + 1);
      if (nested) return nested;
    }

    if (obj.code === 4001) {
      return "Transaction was rejected in your wallet.";
    }

    if (!(value instanceof Error)) {
      try {
        const json = JSON.stringify(obj);
        if (json && json !== "{}" && json !== "[]") {
          return json.length > 220 ? `${json.slice(0, 217)}...` : json;
        }
      } catch {
        return null;
      }
    }

    return null;
  }

  return extract(err) ?? fallback;
}

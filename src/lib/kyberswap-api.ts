/** KyberSwap aggregator endpoint for Arc Mainnet. Server only: it may read the API key. */
export function kyberBaseUrl(): { base: string; headers: Record<string, string> } {
  const apiKey = process.env.KYBERSWAP_API_KEY?.trim();
  const clientId = process.env.KYBERSWAP_CLIENT_ID?.trim() || "ordenfi";
  if (apiKey) {
    return {
      base: "https://api.kyberswap.com/swap/arc/api/v1",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
    };
  }
  return {
    base: "https://aggregator-api.kyberswap.com/arc/api/v1",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "x-client-id": clientId,
    },
  };
}

## Rate limits

Limits count requests from one IP address in one minute. They may change.

| Endpoint | Requests per minute |
|---|---|
| `GET /api/kyberswap/route` | 30 |
| `POST /api/kyberswap/route` | 20 |
| `POST /api/uniswap/quote` | 20 |
| `GET /api/v1/swap/quote` | 60 |
| `GET /api/kybercross` | 30 |
| `POST /api/kybercross` | 20 |
| `GET /api/analytics/protocol-volume` | 60 |
| `GET /api/lifi/tokens` | 60 |
| `POST /api/mcp` | 300 |

## Error format

Errors return an HTTP status and a short code or message:

```json
{ "error": "rate_limited" }
```

| Status | Example | What to do |
|---|---|---|
| 400 | `invalid_amount`, `invalid_token_pair`, `invalid_slippage_bps` | Fix the request. Retrying will not help |
| 413 | `request_too_large` | Send a smaller body |
| 422 | A message from the quote service | Change the pair, amount or chain |
| 429 | `rate_limited` | Wait a minute, then slow down |
| 502 | A message from KyberSwap, LI.FI or another provider | Retry after a few seconds |
| 503 | `chain_unavailable`, `kybercross_api_key_missing` | Retry later |

Errors from KyberSwap can keep their own status and message.

## Retry safely

Quotes can be retried at any time. **Never retry a transaction that was already sent.** Look up its hash first, because a second send pays twice.

```ts
async function quote(url: string, tries = 3): Promise<Response> {
  const response = await fetch(url);
  const retryable = response.status === 429 || response.status >= 500;
  if (!retryable || tries <= 1) return response;
  await new Promise((resolve) => setTimeout(resolve, response.status === 429 ? 60_000 : 3_000));
  return quote(url, tries - 1);
}
```

## Contract errors

| Error | Meaning |
|---|---|
| `SlippageExceeded` | The output was below the minimum, so the swap was cancelled |
| `TargetNotAllowed` | The router does not allow that exchange contract |
| `FeeTooHigh` | A fee was above the 1% limit |
| `BatchTooLarge` | A batch had more than 200 recipients |
| `DEADLINE_NOT_PASSED` | An escrow refund was tried too early |

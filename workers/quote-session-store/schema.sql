CREATE TABLE IF NOT EXISTS arc_quote_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL CHECK (length(token_hash) = 64),
  account TEXT NOT NULL CHECK (length(account) = 42),
  chain_id INTEGER NOT NULL CHECK (chain_id = 5042),
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS arc_quote_sessions_expires_at_idx
  ON arc_quote_sessions (expires_at);

CREATE INDEX IF NOT EXISTS arc_quote_sessions_account_expires_at_idx
  ON arc_quote_sessions (account, expires_at);

CREATE TABLE IF NOT EXISTS ordenfi_transactions (
  client_id TEXT PRIMARY KEY NOT NULL,
  wallet_address TEXT,
  type TEXT NOT NULL,
  status TEXT NOT NULL,
  amount TEXT NOT NULL,
  token TEXT NOT NULL,
  token_out TEXT,
  from_chain TEXT,
  to_chain TEXT,
  recipient TEXT,
  tx_hash TEXT,
  explorer_url TEXT,
  execution_mode TEXT NOT NULL DEFAULT 'live',
  message TEXT,
  steps_json TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS ordenfi_transactions_wallet_idx
  ON ordenfi_transactions (wallet_address, created_at DESC);

CREATE INDEX IF NOT EXISTS ordenfi_transactions_created_idx
  ON ordenfi_transactions (created_at DESC);

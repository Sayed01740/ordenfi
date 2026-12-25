# OrdenFiRouterV3 — Arc MAINNET (chain 5042) deploy + Blockscout verify
#
# Usage (your own PowerShell terminal — key stays hidden and never leaves this machine):
#   cd contracts
#   .\deploy-router-v3.ps1

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$foundryBin = Join-Path $env:USERPROFILE ".foundry\bin"
if (Test-Path $foundryBin) { $env:Path = "$foundryBin;$env:Path" }
if (-not (Get-Command forge -ErrorAction SilentlyContinue)) { throw "forge not found. Install Foundry (foundryup)." }

$RPC          = if ($env:ARC_RPC_URL) { $env:ARC_RPC_URL } else { "https://rpc.mainnet.arc.io" }
$CHAIN_ID     = 5042
$EXPLORER     = "https://explorer.arc.io"
$VERIFIER_URL = "$EXPLORER/api/"

# Chain sanity check
$rpcChain = [Convert]::ToInt64((& cast chain-id --rpc-url $RPC).Trim())
if ($rpcChain -ne $CHAIN_ID) { throw "RPC $RPC reports chain $rpcChain, expected $CHAIN_ID (Arc Mainnet)." }

# Hidden private key prompt (checks $env:PRIVATE_KEY or contracts/.env first, otherwise prompts masked)
$pk = $env:PRIVATE_KEY
if (-not $pk -and (Test-Path ".env")) {
  $line = Get-Content ".env" | Where-Object { $_ -match '^\s*PRIVATE_KEY\s*=' } | Select-Object -First 1
  if ($line) { $pk = ($line -split "=", 2)[1].Trim().Trim('"') }
}
if (-not $pk) {
  $sec = Read-Host "Paste MAINNET deployer private key (hidden)" -AsSecureString
  $pk = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}
if (-not $pk.StartsWith("0x")) { $pk = "0x$pk" }

$deployer = (& cast wallet address --private-key $pk).Trim()
Write-Host "Deploying OrdenFiRouterV3 from $deployer on Arc Mainnet (5042)..." -ForegroundColor Cyan

$env:PRIVATE_KEY = $pk
try {
  & forge script script/DeployOrdenFiRouterV3.s.sol:DeployOrdenFiRouterV3 `
    --rpc-url $RPC `
    --broadcast `
    --verify `
    --verifier blockscout `
    --verifier-url $VERIFIER_URL
} finally {
  Remove-Item Env:\PRIVATE_KEY -ErrorAction SilentlyContinue
  $pk = $null
}

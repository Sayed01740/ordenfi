const TOOL_LABELS: Record<string, string> = {
  get_balances: "Checking your balance",
  get_wallet_state: "Checking your wallet",
  estimate_bridge: "Estimating the bridge",
  estimate_swap: "Estimating the swap",
  estimate_send: "Estimating the fee",
  prepare_payment: "Preparing your plan",
  execute_bridge: "Bridging",
  execute_swap: "Swapping",
  execute_send: "Sending",
  execute_route: "Bridging and sending",
  retry_bridge: "Resuming the bridge",
  generate_code: "Writing the code",
  explain_arc: "Looking that up",
  get_arc_network_info: "Looking up the network",
  assess_route_risk: "Checking the route",
  get_transaction_status: "Checking the transaction",
  register_erc8004_agent: "Registering the agent",
};

/** What a tool is doing, in words a user understands. */
export function toolLabel(name: string): string {
  return TOOL_LABELS[name] || "Working on it";
}

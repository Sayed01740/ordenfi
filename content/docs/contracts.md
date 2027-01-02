The contracts are written in Solidity 0.8.24 and built for the Cancun EVM with 200 optimizer runs. The source is in the [contracts folder](https://github.com/Sayed01740/ordenfi/tree/main/contracts).

## Arc Mainnet

| Contract | Use | Address | Sourcify match |
|---|---|---|---|
| OrdenFiRouterV3 | Current swap router | `0xa207bb7c8550311a5d255eb6f78207935f2e7523` | [Exact](https://repo.sourcify.dev/5042/0xa207bb7c8550311a5d255eb6f78207935f2e7523) |
| OrdenFiRouterV2 | Earlier swap router | `0x0123735279dbF2E327B7ac1071fB470bd72e9CA5` | [Yes](https://repo.sourcify.dev/5042/0x0123735279dbF2E327B7ac1071fB470bd72e9CA5) |
| OrdenFiRouter | First router, still used to record sends and bridges | `0x11a77a75f468e57fa8c009f54764e389b4f3fe32` | [Exact](https://repo.sourcify.dev/5042/0x11a77a75f468e57fa8c009f54764e389b4f3fe32) |
| OrdenFiDisperse | Batch payments | `0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0` | [Yes](https://repo.sourcify.dev/5042/0x1E24dB5F90a5BaF8e11A4736F835Dfc43dCB23a0) |
| OrdenFiEscrow | Escrow | `0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F` | [Exact](https://repo.sourcify.dev/5042/0x206ffcc9510E9ffF0F0262D2d7485D8Cc13f023F) |
| OrdenFiRegistry | Project and module records | `0x06B16942e9bcE49b38281704eDBeE4CAE28FD884` | [Exact](https://repo.sourcify.dev/5042/0x06B16942e9bcE49b38281704eDBeE4CAE28FD884) |

A Sourcify match means the published source compiles to the code on Arc. It does not mean the code is safe.

## Other networks

| Network | Contract | Address |
|---|---|---|
| Base | OrdenFiRouter | `0xf25757227337130fb33a70a31affd782ffa44f6d` |
| Arc Testnet | OrdenFiRegistry | `0x883e5b891e552faCB0cf6cfa23BD9B7953FaDea4` |
| Arc Testnet | OrdenFiEscrow | `0x3c3E16f6E30f9Df54d9A78e74446cEda2919FB2c` |
| Arc Testnet | OrdenFiDisperse | `0x37d42057D6914fC7eA231DD1F47A3A51314d8688` |

## Who controls them

The routers and the escrow are controlled by one ordinary wallet, `0xB00f41172c23d31571a3bE850AA0e81e58Ab8828`. It is not a multisig and changes have no delay.

| Contract | The owner can | The owner cannot |
|---|---|---|
| RouterV3 | Set the fee up to 1%, change who receives fees, and choose allowed exchanges | Charge more than 1%, or take tokens from your wallet without a transaction you sign |
| Escrow | Decide disputes, set the fee up to 5% and change who receives it | Send escrowed money to anyone except the worker, the client or the fee address |
| Disperse | Nothing, because it has no owner | |

The contracts cannot be upgraded in place. A new version gets a new address.

## Router

`executeSwapV3` pulls the input token, calls an allowed exchange, checks the output against `minAmountOut` and pays the recipient. It clears its token approvals before it finishes.

```solidity
struct SwapV3Params {
    address target;
    address tokenIn;
    uint256 amountIn;
    address tokenOut;
    uint256 minAmountOut;
    address recipient;
    address partnerRecipient;
    uint16 partnerFeeBps;
    bytes32 routeHash;
    bytes swapCalldata;
    string tag;
    PermitParams permit;
}

function executeSwapV3(SwapV3Params calldata p) external payable returns (uint256 netOut);
```

Each swap emits `SwapExecutedV2`, which includes the gross output and any fee.

## Escrow

| Function | Who can call it |
|---|---|
| `createTask`, `createTaskNative` | Anyone, as the client |
| `submitProof` | The worker |
| `releasePayment` | The client |
| `disputeTask` | The client or the worker |
| `resolveDispute` | The arbiter |
| `refundExpired` | Anyone, after the deadline and only if no proof was submitted |

## Disperse

`disperseToken`, `disperseTokenEqual` and `disperseNative` pay up to 200 addresses. If one transfer fails, the whole batch reverts.

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {OrdenFiRouterV2} from "./OrdenFiRouterV2.sol";
import {IRouterERC20} from "./OrdenFiRouter.sol";

interface IERC20PermitV3 {
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}

interface IPermit2V3 {
    function approve(address token, address spender, uint160 amount, uint48 expiration) external;
}

/**
 * @title OrdenFiRouterV3
 * @notice Backward-compatible upgrade of OrdenFiRouterV2 adding:
 *          - Native Permit2 routing support for Uniswap Universal Router (v2.1.2)
 *            so Uniswap V2/V3/V4 and xStocks / Stock Token swaps execute through OrdenFiRouterV3.
 *          - Optional EIP-2612 `permit()` single-transaction swap (`executeSwapV3`)
 *            eliminating separate on-chain approve transactions for permit-enabled tokens (USDC/EURC).
 *          - Safe zero-then-amount approval handling for all Arc ERC-20 tokens.
 *          - Preserves `OrdenFiAction` and `SwapExecutedV2` events for Analytics & DefiLlama.
 */
contract OrdenFiRouterV3 is OrdenFiRouterV2 {
    string public constant ROUTER_V3_VERSION = "3.0.0";

    address public immutable permit2;
    mapping(address => bool) public permit2Targets;

    event Permit2TargetUpdated(address indexed target, bool enabled);

    struct PermitParams {
        uint256 value;
        uint256 deadline;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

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

    constructor(
        address initialOwner,
        address initialTreasury,
        address permit2Address,
        address[] memory initialTargets,
        address[] memory initialPermit2Targets
    ) OrdenFiRouterV2(initialOwner, initialTreasury, initialTargets) {
        permit2 = permit2Address;
        for (uint256 i = 0; i < initialPermit2Targets.length; i++) {
            address t = initialPermit2Targets[i];
            if (t != address(0)) {
                permit2Targets[t] = true;
                emit Permit2TargetUpdated(t, true);
            }
        }
    }

    function setPermit2Target(address target, bool enabled) external onlyOwner {
        if (target == address(0)) revert ZeroAddress();
        permit2Targets[target] = enabled;
        emit Permit2TargetUpdated(target, enabled);
    }

    /**
     * @notice Executes a swap through any allowlisted target (Uniswap Universal Router via Permit2,
     *         KyberSwap, LI.FI, or SwapRouter02), with optional EIP-2612 permit for 1-tx UX.
     */
    function executeSwapV3(SwapV3Params calldata p) external payable nonReentrant returns (uint256 netOut) {
        if (!allowedTargets[p.target]) revert TargetNotAllowed(p.target);
        if (p.partnerFeeBps > MAX_FEE_BPS) revert FeeTooHigh(p.partnerFeeBps);
        if (p.partnerFeeBps > 0 && p.partnerRecipient == address(0)) revert ZeroAddress();
        if (p.tokenIn == address(0) && msg.value == 0) revert ZeroAmount();
        if (p.tokenIn != address(0) && p.amountIn == 0) revert ZeroAmount();

        SettlementResult memory s;
        s.recipient = p.recipient == address(0) ? msg.sender : p.recipient;
        uint256 preOutBalance = p.tokenOut == address(0)
            ? address(this).balance - msg.value
            : IRouterERC20(p.tokenOut).balanceOf(address(this));

        bool usePermit2 = p.tokenIn != address(0) && permit2 != address(0) && permit2Targets[p.target];

        if (p.tokenIn != address(0)) {
            _prepareV3Input(p, usePermit2);
        }

        (bool ok, bytes memory ret) = p.target.call{value: msg.value}(p.swapCalldata);
        if (!ok) revert DownstreamCallFailed(ret);

        if (p.tokenIn != address(0)) {
            _cleanupV3Input(p.tokenIn, p.target, usePermit2);
        }

        s.grossOut = p.tokenOut == address(0)
            ? address(this).balance - preOutBalance
            : IRouterERC20(p.tokenOut).balanceOf(address(this)) - preOutBalance;

        s.protocolFee = (s.grossOut * protocolFeeBps) / 10_000;
        s.partnerFee = p.partnerFeeBps > 0 ? (s.grossOut * p.partnerFeeBps) / 10_000 : 0;
        s.netOut = s.grossOut - s.protocolFee - s.partnerFee;

        if (s.netOut < p.minAmountOut) revert SlippageExceeded(s.netOut, p.minAmountOut);

        _v3Payout(p.tokenOut, treasury, s.protocolFee);
        _v3Payout(p.tokenOut, p.partnerRecipient, s.partnerFee);
        _v3Payout(p.tokenOut, s.recipient, s.netOut);

        _emitSwapV3(p, s);
        return s.netOut;
    }

    function _prepareV3Input(SwapV3Params calldata p, bool usePermit2) private {
        if (p.permit.deadline != 0) {
            // Best-effort permit: if already permitted/approved or front-run, transferFrom below still succeeds.
            try IERC20PermitV3(p.tokenIn).permit(
                msg.sender,
                address(this),
                p.permit.value,
                p.permit.deadline,
                p.permit.v,
                p.permit.r,
                p.permit.s
            ) {} catch {}
        }

        _v3TransferFrom(p.tokenIn, msg.sender, address(this), p.amountIn);
        address spender = usePermit2 ? permit2 : p.target;
        _v3SafeApprove(p.tokenIn, spender, p.amountIn);
        if (usePermit2) {
            if (p.amountIn > type(uint160).max) revert ZeroAmount();
            IPermit2V3(permit2).approve(
                p.tokenIn,
                p.target,
                uint160(p.amountIn),
                uint48(block.timestamp + 60)
            );
        }
    }

    function _cleanupV3Input(address tokenIn, address target, bool usePermit2) private {
        if (usePermit2) {
            IPermit2V3(permit2).approve(tokenIn, target, 0, 0);
            _v3SafeApprove(tokenIn, permit2, 0);
        } else {
            _v3SafeApprove(tokenIn, target, 0);
        }
        uint256 leftover = IRouterERC20(tokenIn).balanceOf(address(this));
        if (leftover > 0) {
            _v3Payout(tokenIn, msg.sender, leftover);
        }
    }

    function _emitSwapV3(SwapV3Params calldata p, SettlementResult memory s) private {
        uint256 effectiveIn = p.tokenIn == address(0) ? msg.value : p.amountIn;
        emit OrdenFiAction(msg.sender, ACTION_SWAP, p.tokenIn, s.recipient, effectiveIn, p.tag);
        emit SwapExecutedV2(
            msg.sender,
            s.recipient,
            p.tokenOut,
            p.tokenIn,
            effectiveIn,
            s.grossOut,
            s.netOut,
            s.protocolFee,
            p.partnerRecipient,
            s.partnerFee,
            p.routeHash
        );
    }

    function _v3TransferFrom(address token, address from, address to, uint256 amount) private {
        (bool ok, bytes memory r) = token.call(
            abi.encodeWithSelector(IRouterERC20.transferFrom.selector, from, to, amount)
        );
        if (!ok || (r.length > 0 && !abi.decode(r, (bool)))) revert TransferFailed();
    }

    function _v3SafeApprove(address token, address spender, uint256 amount) private {
        (bool ok, bytes memory r) = token.call(
            abi.encodeWithSelector(IRouterERC20.approve.selector, spender, amount)
        );
        if (ok && (r.length == 0 || abi.decode(r, (bool)))) return;

        // Fallback for tokens requiring zero-reset before non-zero approval
        (bool ok0, bytes memory r0) = token.call(
            abi.encodeWithSelector(IRouterERC20.approve.selector, spender, 0)
        );
        if (!ok0 || (r0.length > 0 && !abi.decode(r0, (bool)))) revert ApproveFailed();

        if (amount > 0) {
            (bool ok2, bytes memory r2) = token.call(
                abi.encodeWithSelector(IRouterERC20.approve.selector, spender, amount)
            );
            if (!ok2 || (r2.length > 0 && !abi.decode(r2, (bool)))) revert ApproveFailed();
        }
    }

    function _v3Payout(address token, address to, uint256 amount) private {
        if (amount == 0 || to == address(0)) return;
        if (token == address(0)) {
            (bool sent, ) = payable(to).call{value: amount}("");
            if (!sent) revert TransferFailed();
        } else {
            (bool ok, bytes memory ret) = token.call(
                abi.encodeWithSelector(IRouterERC20.transfer.selector, to, amount)
            );
            if (!ok || (ret.length > 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
        }
    }
}

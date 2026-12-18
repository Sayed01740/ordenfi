// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {OrdenFiRouter, IRouterERC20} from "./OrdenFiRouter.sol";

/**
 * @title OrdenFiRouterV2
 * @notice Backward-compatible upgrade of OrdenFiRouter adding:
 *          - Unified `SwapExecutedV2` telemetry (grossOut, netOut, protocolFee, partnerFee, routeHash)
 *            for DefiLlama Volume + Fees + Revenue + Partner SupplySideRevenue tracking.
 *          - Optional Developer API integrator fee sharing (`partnerFeeBps` 0..100 bps).
 *          - Optional protocol fee (`protocolFeeBps` 0..100 bps, default 0 bps) sent to `treasury`.
 *          - Continues emitting `OrdenFiAction` so v1 indexers remain 100% compatible.
 */
contract OrdenFiRouterV2 is OrdenFiRouter {
    string public constant ROUTER_V2_VERSION = "2.0.0";
    uint256 public constant MAX_FEE_BPS = 100; // 1.00% hard cap

    address public treasury;
    uint16 public protocolFeeBps;

    event TreasuryUpdated(address indexed previousTreasury, address indexed newTreasury);
    event ProtocolFeeUpdated(uint16 previousBps, uint16 newBps);
    event SwapExecutedV2(
        address indexed payer,
        address indexed recipient,
        address indexed tokenOut,
        address tokenIn,
        uint256 amountIn,
        uint256 grossOut,
        uint256 netOut,
        uint256 protocolFee,
        address partnerRecipient,
        uint256 partnerFee,
        bytes32 routeHash
    );

    error FeeTooHigh(uint256 bps);

    struct SettlementResult {
        address recipient;
        uint256 grossOut;
        uint256 netOut;
        uint256 protocolFee;
        uint256 partnerFee;
    }

    struct SwapV2Params {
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
    }

    constructor(
        address initialOwner,
        address initialTreasury,
        address[] memory initialTargets
    ) OrdenFiRouter(initialOwner, initialTargets) {
        if (initialTreasury == address(0)) revert ZeroAddress();
        treasury = initialTreasury;
        emit TreasuryUpdated(address(0), initialTreasury);
    }

    function setTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert ZeroAddress();
        address prev = treasury;
        treasury = newTreasury;
        emit TreasuryUpdated(prev, newTreasury);
    }

    function setProtocolFeeBps(uint16 newBps) external onlyOwner {
        if (newBps > MAX_FEE_BPS) revert FeeTooHigh(newBps);
        uint16 prev = protocolFeeBps;
        protocolFeeBps = newBps;
        emit ProtocolFeeUpdated(prev, newBps);
    }

    function executeSwapV2(SwapV2Params calldata p) external payable nonReentrant returns (uint256 netOut) {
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

        if (p.tokenIn != address(0)) {
            _transferInAndApprove(p.tokenIn, p.target, p.amountIn);
        }

        (bool ok, bytes memory ret) = p.target.call{value: msg.value}(p.swapCalldata);
        if (!ok) revert DownstreamCallFailed(ret);

        if (p.tokenIn != address(0)) {
            _resetAndRefundLeftover(p.tokenIn, p.target);
        }

        s.grossOut = p.tokenOut == address(0)
            ? address(this).balance - preOutBalance
            : IRouterERC20(p.tokenOut).balanceOf(address(this)) - preOutBalance;

        s.protocolFee = (s.grossOut * protocolFeeBps) / 10_000;
        s.partnerFee = p.partnerFeeBps > 0 ? (s.grossOut * p.partnerFeeBps) / 10_000 : 0;
        s.netOut = s.grossOut - s.protocolFee - s.partnerFee;

        if (s.netOut < p.minAmountOut) revert SlippageExceeded(s.netOut, p.minAmountOut);

        _payout(p.tokenOut, treasury, s.protocolFee);
        _payout(p.tokenOut, p.partnerRecipient, s.partnerFee);
        _payout(p.tokenOut, s.recipient, s.netOut);

        _emitSwapV2(p, s);
        return s.netOut;
    }

    function _emitSwapV2(SwapV2Params calldata p, SettlementResult memory s) private {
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

    function _transferInAndApprove(address token, address target, uint256 amount) private {
        (bool ok1, bytes memory r1) = token.call(
            abi.encodeWithSelector(IRouterERC20.transferFrom.selector, msg.sender, address(this), amount)
        );
        if (!ok1 || (r1.length > 0 && !abi.decode(r1, (bool)))) revert TransferFailed();

        (bool ok2, bytes memory r2) = token.call(
            abi.encodeWithSelector(IRouterERC20.approve.selector, target, amount)
        );
        if (!ok2 || (r2.length > 0 && !abi.decode(r2, (bool)))) revert ApproveFailed();
    }

    function _resetAndRefundLeftover(address token, address target) private {
        (bool ok, bytes memory r) = token.call(
            abi.encodeWithSelector(IRouterERC20.approve.selector, target, 0)
        );
        if (!ok || (r.length > 0 && !abi.decode(r, (bool)))) revert ApproveFailed();

        uint256 leftover = IRouterERC20(token).balanceOf(address(this));
        if (leftover > 0) {
            _payout(token, msg.sender, leftover);
        }
    }

    function _payout(address token, address to, uint256 amount) private {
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

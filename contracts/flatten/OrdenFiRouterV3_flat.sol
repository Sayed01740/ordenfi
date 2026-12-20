// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// src/OrdenFiRouter.sol

/**
 * @title OrdenFiRouter
 * @notice Non-custodial on-chain attribution & execution router for OrdenFi on Arc Network.
 *         Routes Send, CCTP v2 Bridge, and allowlisted DEX/Aggregator Swaps through a single
 *         verified contract while emitting `OrdenFiAction` events for transparent on-chain
 *         attribution on Arc Explorer.
 *
 * @dev    Security invariants:
 *          1. Non-custodial: never holds user tokens or native USDC between transactions.
 *          2. Strict target allowlist: external calls (`bridgeCCTP`, `executeSwap`) only
 *             execute against owner-allowlisted protocol contracts (e.g., Circle TokenMessenger,
 *             LI.FI router, Uniswap Universal Router).
 *          3. Zero leftover approvals: ERC-20 allowances granted to downstream targets are
 *             reset to 0 immediately after each call.
 *          4. Reentrancy-protected across all external value-moving entrypoints.
 */

interface IRouterERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
}

interface ICCTPTokenMessengerV2 {
    function depositForBurn(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        address burnToken,
        bytes32 destinationCaller,
        uint256 maxFee,
        uint32 minFinalityThreshold
    ) external;

    function depositForBurnWithHook(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        address burnToken,
        bytes32 destinationCaller,
        uint256 maxFee,
        uint32 minFinalityThreshold,
        bytes calldata hookData
    ) external;
}

contract OrdenFiRouter {
    string public constant NAME = "OrdenFiRouter";
    string public constant VERSION = "1.0.0";

    bytes32 public constant ACTION_SEND_NATIVE = keccak256("SEND_NATIVE");
    bytes32 public constant ACTION_SEND_ERC20 = keccak256("SEND_ERC20");
    bytes32 public constant ACTION_BRIDGE_CCTP = keccak256("BRIDGE_CCTP");
    bytes32 public constant ACTION_SWAP = keccak256("SWAP");

    address public owner;
    uint256 private _entered = 1;

    mapping(address => bool) public allowedTargets;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event TargetAllowlistUpdated(address indexed target, bool allowed);
    event OrdenFiAction(
        address indexed user,
        bytes32 indexed actionType,
        address indexed tokenIn,
        address recipient,
        uint256 amountIn,
        string tag
    );

    error Unauthorized();
    error ZeroAddress();
    error ZeroAmount();
    error TargetNotAllowed(address target);
    error TransferFailed();
    error ApproveFailed();
    error DownstreamCallFailed(bytes reason);
    error SlippageExceeded(uint256 received, uint256 minRequired);

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier nonReentrant() {
        require(_entered == 1, "REENTRANCY");
        _entered = 2;
        _;
        _entered = 1;
    }

    constructor(address initialOwner, address[] memory initialTargets) {
        if (initialOwner == address(0)) revert ZeroAddress();
        owner = initialOwner;
        emit OwnershipTransferred(address(0), initialOwner);

        for (uint256 i = 0; i < initialTargets.length; i++) {
            address target = initialTargets[i];
            if (target != address(0)) {
                allowedTargets[target] = true;
                emit TargetAllowlistUpdated(target, true);
            }
        }
    }

    receive() external payable {}

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        address prev = owner;
        owner = newOwner;
        emit OwnershipTransferred(prev, newOwner);
    }

    function setAllowedTarget(address target, bool allowed) external onlyOwner {
        if (target == address(0)) revert ZeroAddress();
        allowedTargets[target] = allowed;
        emit TargetAllowlistUpdated(target, allowed);
    }

    function sendNative(address recipient, string calldata tag) external payable nonReentrant {
        if (recipient == address(0)) revert ZeroAddress();
        if (msg.value == 0) revert ZeroAmount();

        (bool ok, ) = payable(recipient).call{value: msg.value}("");
        if (!ok) revert TransferFailed();

        emit OrdenFiAction(msg.sender, ACTION_SEND_NATIVE, address(0), recipient, msg.value, tag);
    }

    function sendERC20(
        address token,
        address recipient,
        uint256 amount,
        string calldata tag
    ) external nonReentrant {
        if (token == address(0) || recipient == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();

        _safeTransferFrom(token, msg.sender, recipient, amount);

        emit OrdenFiAction(msg.sender, ACTION_SEND_ERC20, token, recipient, amount, tag);
    }

    function bridgeCCTP(
        address tokenMessenger,
        address usdc,
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        bytes32 destinationCaller,
        uint256 maxFee,
        uint32 minFinalityThreshold,
        bytes calldata hookData,
        string calldata tag
    ) external nonReentrant {
        if (!allowedTargets[tokenMessenger]) revert TargetNotAllowed(tokenMessenger);
        if (usdc == address(0) || mintRecipient == bytes32(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();

        _safeTransferFrom(usdc, msg.sender, address(this), amount);
        _forceApprove(usdc, tokenMessenger, amount);

        if (hookData.length > 0) {
            ICCTPTokenMessengerV2(tokenMessenger).depositForBurnWithHook(
                amount,
                destinationDomain,
                mintRecipient,
                usdc,
                destinationCaller,
                maxFee,
                minFinalityThreshold,
                hookData
            );
        } else {
            ICCTPTokenMessengerV2(tokenMessenger).depositForBurn(
                amount,
                destinationDomain,
                mintRecipient,
                usdc,
                destinationCaller,
                maxFee,
                minFinalityThreshold
            );
        }

        _forceApprove(usdc, tokenMessenger, 0);

        address recipientAddr = address(uint160(uint256(mintRecipient)));
        emit OrdenFiAction(msg.sender, ACTION_BRIDGE_CCTP, usdc, recipientAddr, amount, tag);
    }

    struct SwapParams {
        address target;
        address tokenIn;
        uint256 amountIn;
        address tokenOut;
        uint256 minAmountOut;
        bytes swapCalldata;
        string tag;
    }

    function executeSwap(SwapParams calldata p) external payable nonReentrant returns (uint256 amountOut) {
        if (!allowedTargets[p.target]) revert TargetNotAllowed(p.target);
        if (p.tokenIn == address(0) && msg.value == 0) revert ZeroAmount();
        if (p.tokenIn != address(0) && p.amountIn == 0) revert ZeroAmount();

        uint256 preOutBalance = p.tokenOut == address(0)
            ? address(this).balance - msg.value
            : IRouterERC20(p.tokenOut).balanceOf(address(this));

        if (p.tokenIn != address(0)) {
            _safeTransferFrom(p.tokenIn, msg.sender, address(this), p.amountIn);
            _forceApprove(p.tokenIn, p.target, p.amountIn);
        }

        (bool ok, bytes memory ret) = p.target.call{value: msg.value}(p.swapCalldata);
        if (!ok) revert DownstreamCallFailed(ret);

        if (p.tokenIn != address(0)) {
            _forceApprove(p.tokenIn, p.target, 0);
            uint256 leftoverIn = IRouterERC20(p.tokenIn).balanceOf(address(this));
            if (leftoverIn > 0) {
                _safeTransfer(p.tokenIn, msg.sender, leftoverIn);
            }
        }

        amountOut = _settleSwapOutput(p.tokenOut, preOutBalance, p.minAmountOut);

        emit OrdenFiAction(
            msg.sender,
            ACTION_SWAP,
            p.tokenIn,
            msg.sender,
            p.tokenIn == address(0) ? msg.value : p.amountIn,
            p.tag
        );
    }

    function _settleSwapOutput(
        address tokenOut,
        uint256 preOutBalance,
        uint256 minAmountOut
    ) private returns (uint256 amountOut) {
        if (tokenOut == address(0)) {
            uint256 postNative = address(this).balance;
            amountOut = postNative > preOutBalance ? postNative - preOutBalance : 0;
            if (amountOut < minAmountOut) revert SlippageExceeded(amountOut, minAmountOut);
            if (amountOut > 0) {
                (bool sent, ) = payable(msg.sender).call{value: amountOut}("");
                if (!sent) revert TransferFailed();
            }
        } else {
            uint256 postOut = IRouterERC20(tokenOut).balanceOf(address(this));
            amountOut = postOut > preOutBalance ? postOut - preOutBalance : 0;
            if (amountOut < minAmountOut) revert SlippageExceeded(amountOut, minAmountOut);
            if (amountOut > 0) {
                _safeTransfer(tokenOut, msg.sender, amountOut);
            }
        }
    }

    function _safeTransfer(address token, address to, uint256 amount) private {
        (bool ok, bytes memory ret) = token.call(
            abi.encodeWithSelector(IRouterERC20.transfer.selector, to, amount)
        );
        if (!ok || (ret.length > 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }

    function _safeTransferFrom(address token, address from, address to, uint256 amount) private {
        (bool ok, bytes memory ret) = token.call(
            abi.encodeWithSelector(IRouterERC20.transferFrom.selector, from, to, amount)
        );
        if (!ok || (ret.length > 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }

    function _forceApprove(address token, address spender, uint256 amount) private {
        (bool ok, bytes memory ret) = token.call(
            abi.encodeWithSelector(IRouterERC20.approve.selector, spender, amount)
        );
        if (!ok || (ret.length > 0 && !abi.decode(ret, (bool)))) {
            (bool resetOk, bytes memory resetRet) = token.call(
                abi.encodeWithSelector(IRouterERC20.approve.selector, spender, 0)
            );
            if (!resetOk || (resetRet.length > 0 && !abi.decode(resetRet, (bool)))) {
                revert ApproveFailed();
            }
            if (amount > 0) {
                (bool ok2, bytes memory ret2) = token.call(
                    abi.encodeWithSelector(IRouterERC20.approve.selector, spender, amount)
                );
                if (!ok2 || (ret2.length > 0 && !abi.decode(ret2, (bool)))) revert ApproveFailed();
            }
        }
    }
}

// src/OrdenFiRouterV2.sol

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

// src/OrdenFiRouterV3.sol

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

// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {OrdenFiDisperse, IERC20} from "../src/OrdenFiDisperse.sol";
import {OrdenFiEscrow} from "../src/OrdenFiEscrow.sol";
import {OrdenFiRegistry} from "../src/OrdenFiRegistry.sol";
import {OrdenFiRouter} from "../src/OrdenFiRouter.sol";
import {OrdenFiRouterV2} from "../src/OrdenFiRouterV2.sol";
import {MockERC20} from "./OrdenFiDisperse.t.sol";
import {MockToken as MockEscrowToken} from "./OrdenFiEscrow.t.sol";
import {MockToken as MockRouterToken, MockSwapTarget} from "./OrdenFiRouter.t.sol";
import {MockTokenV2, MockTargetV2} from "./OrdenFiRouterV2.t.sol";

contract AllContractsHandler is Test {
    OrdenFiDisperse public immutable disperse;
    MockERC20 public immutable disperseToken;
    OrdenFiEscrow public immutable escrow;
    MockEscrowToken public immutable escrowToken;
    OrdenFiRegistry public immutable registry;
    OrdenFiRouter public immutable routerV1;
    OrdenFiRouterV2 public immutable routerV2;
    MockRouterToken public immutable v1In;
    MockRouterToken public immutable v1Out;
    MockSwapTarget public immutable v1Target;
    MockTokenV2 public immutable v2In;
    MockTokenV2 public immutable v2Out;
    MockTargetV2 public immutable v2Target;

    address public immutable actor = address(0xA11CE);
    address public immutable recipientA = address(0xB0B1);
    address public immutable recipientB = address(0xB0B2);
    address public immutable treasury = address(0xBEEF);

    uint256 public ghostDispersePendingCredits;
    uint256 public ghostEscrowLockedTokens;
    uint256 public ghostRegistryCount;
    uint256 public ghostV1GrossOut;
    uint256 public ghostV2GrossOut;

    uint256[] internal activeTaskIds;
    uint256[] internal activeTaskAmounts;

    constructor(address _registryOwner) {
        disperse = new OrdenFiDisperse();
        disperseToken = new MockERC20();
        escrow = new OrdenFiEscrow(address(0xA4B1), 50, treasury);
        escrowToken = new MockEscrowToken();
        registry = new OrdenFiRegistry("https://ordenfi.xyz/agent.json");
        registry.grantRegistrar(address(this));

        v1In = new MockRouterToken();
        v1Out = new MockRouterToken();
        v1Target = new MockSwapTarget();
        address[] memory v1Targets = new address[](1);
        v1Targets[0] = address(v1Target);
        routerV1 = new OrdenFiRouter(_registryOwner, v1Targets);

        v2In = new MockTokenV2();
        v2Out = new MockTokenV2();
        v2Target = new MockTargetV2();
        address[] memory v2Targets = new address[](1);
        v2Targets[0] = address(v2Target);
        routerV2 = new OrdenFiRouterV2(address(this), treasury, v2Targets);
        routerV2.setProtocolFeeBps(10);
    }

    function actDisperseToken(uint256 a1, uint256 a2) external {
        a1 = bound(a1, 1, 100_000e6);
        a2 = bound(a2, 1, 100_000e6);
        disperseToken.mint(actor, a1 + a2);

        address[] memory to = new address[](2);
        to[0] = recipientA;
        to[1] = recipientB;
        uint256[] memory v = new uint256[](2);
        v[0] = a1;
        v[1] = a2;

        vm.startPrank(actor);
        disperseToken.approve(address(disperse), a1 + a2);
        disperse.disperseToken(IERC20(address(disperseToken)), to, v);
        vm.stopPrank();
    }

    function actDisperseNativeAndOptionalWithdraw(uint96 a1, bool withdrawA) external {
        uint256 v1 = bound(uint256(a1), 1, 1 ether);
        address[] memory to = new address[](1);
        to[0] = recipientA;
        uint256[] memory v = new uint256[](1);
        v[0] = v1;

        vm.deal(actor, v1);
        vm.prank(actor);
        disperse.disperseNative{value: v1}(to, v);
        ghostDispersePendingCredits += v1;

        if (withdrawA) {
            uint256 cred = disperse.nativeCredits(recipientA);
            if (cred > 0) {
                vm.prank(recipientA);
                disperse.withdraw();
                ghostDispersePendingCredits -= cred;
            }
        }
    }

    function actEscrowCreate(uint256 amount) external {
        amount = bound(amount, 1, 100_000e18);
        escrowToken.mint(actor, amount);
        vm.startPrank(actor);
        escrowToken.approve(address(escrow), amount);
        uint256 id = escrow.createTask(recipientA, address(escrowToken), amount, 3600, "inv");
        vm.stopPrank();
        activeTaskIds.push(id);
        activeTaskAmounts.push(amount);
        ghostEscrowLockedTokens += amount;
    }

    function actEscrowRelease(uint256 idxSeed) external {
        if (activeTaskIds.length == 0) return;
        uint256 idx = idxSeed % activeTaskIds.length;
        uint256 taskId = activeTaskIds[idx];
        uint256 amount = activeTaskAmounts[idx];
        activeTaskIds[idx] = activeTaskIds[activeTaskIds.length - 1];
        activeTaskIds.pop();
        activeTaskAmounts[idx] = activeTaskAmounts[activeTaskAmounts.length - 1];
        activeTaskAmounts.pop();

        vm.prank(actor);
        escrow.releasePayment(taskId);
        ghostEscrowLockedTokens -= amount;
    }

    function actRegistryRegister(string calldata label) external {
        if (bytes(label).length == 0 || bytes(label).length > 32) return;
        registry.register(label, "agent", "https://ordenfi.xyz");
        ghostRegistryCount++;
    }

    function actSwapV1(uint256 amountIn, uint256 amountOut) external {
        amountIn = bound(amountIn, 1, 100_000e6);
        amountOut = bound(amountOut, 1, 100_000e6);
        v1In.mint(actor, amountIn);

        bytes memory data = abi.encodeWithSelector(
            MockSwapTarget.swap.selector,
            address(v1In),
            amountIn,
            address(v1Out),
            amountOut
        );

        vm.startPrank(actor);
        v1In.approve(address(routerV1), amountIn);
        routerV1.executeSwap(
            OrdenFiRouter.SwapParams({
                target: address(v1Target),
                tokenIn: address(v1In),
                amountIn: amountIn,
                tokenOut: address(v1Out),
                minAmountOut: amountOut,
                swapCalldata: data,
                tag: "inv:v1"
            })
        );
        vm.stopPrank();
        ghostV1GrossOut += amountOut;
    }

    function actSwapV2(uint256 amountIn, uint256 grossOut) external {
        amountIn = bound(amountIn, 1, 100_000e6);
        grossOut = bound(grossOut, 1, 100_000e6);
        v2In.mint(actor, amountIn);

        bytes memory data = abi.encodeWithSelector(
            MockTargetV2.swap.selector,
            address(v2In),
            amountIn,
            address(v2Out),
            grossOut
        );

        vm.startPrank(actor);
        v2In.approve(address(routerV2), amountIn);
        routerV2.executeSwapV2(
            OrdenFiRouterV2.SwapV2Params({
                target: address(v2Target),
                tokenIn: address(v2In),
                amountIn: amountIn,
                tokenOut: address(v2Out),
                minAmountOut: 0,
                recipient: recipientA,
                partnerRecipient: address(0),
                partnerFeeBps: 0,
                routeHash: keccak256("inv:v2"),
                swapCalldata: data,
                tag: "inv:v2"
            })
        );
        vm.stopPrank();
        ghostV2GrossOut += grossOut;
    }
}

contract OrdenFiAllInvariantsTest is StdInvariant, Test {
    OrdenFiDisperse disperse;
    MockERC20 disperseToken;
    OrdenFiEscrow escrow;
    MockEscrowToken escrowToken;
    OrdenFiRegistry registry;
    OrdenFiRouter routerV1;
    OrdenFiRouterV2 routerV2;
    MockRouterToken v1In;
    MockRouterToken v1Out;
    MockSwapTarget v1Target;
    MockTokenV2 v2In;
    MockTokenV2 v2Out;
    MockTargetV2 v2Target;
    AllContractsHandler handler;

    address treasury = address(0xBEEF);

    function setUp() public {
        handler = new AllContractsHandler(address(this));
        disperse = handler.disperse();
        disperseToken = handler.disperseToken();
        escrow = handler.escrow();
        escrowToken = handler.escrowToken();
        registry = handler.registry();
        routerV1 = handler.routerV1();
        routerV2 = handler.routerV2();
        v1In = handler.v1In();
        v1Out = handler.v1Out();
        v1Target = handler.v1Target();
        v2In = handler.v2In();
        v2Out = handler.v2Out();
        v2Target = handler.v2Target();
        targetContract(address(handler));
    }

    function invariant_disperseSolventAndZeroErc20() public view {
        assertEq(address(disperse).balance, handler.ghostDispersePendingCredits());
        assertEq(disperseToken.balanceOf(address(disperse)), 0);
    }

    function invariant_escrowSolventForActiveTasks() public view {
        assertEq(escrowToken.balanceOf(address(escrow)), handler.ghostEscrowLockedTokens());
    }

    function invariant_registryMonotonicCount() public view {
        assertEq(registry.registrationCount(), handler.ghostRegistryCount());
    }

    function invariant_v1v2RoutersZeroLeftoversAndConservedOutput() public view {
        assertEq(v1In.balanceOf(address(routerV1)), 0);
        assertEq(v1Out.balanceOf(address(routerV1)), 0);
        assertEq(v1In.allowance(address(routerV1), address(v1Target)), 0);

        assertEq(v2In.balanceOf(address(routerV2)), 0);
        assertEq(v2Out.balanceOf(address(routerV2)), 0);
        assertEq(v2In.allowance(address(routerV2), address(v2Target)), 0);

        assertEq(v1Out.balanceOf(handler.actor()), handler.ghostV1GrossOut());
        assertEq(v2Out.balanceOf(handler.recipientA()) + v2Out.balanceOf(treasury), handler.ghostV2GrossOut());
    }
}

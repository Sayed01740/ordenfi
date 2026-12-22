// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {OrdenFiRouterV3} from "../src/OrdenFiRouterV3.sol";
import {
    MockPermitTokenV3,
    MockPermit2V3,
    MockUniversalRouterV3
} from "./OrdenFiRouterV3.t.sol";

contract OrdenFiRouterV3Handler is Test {
    OrdenFiRouterV3 public immutable router;
    MockPermitTokenV3 public immutable usdc;
    MockPermitTokenV3 public immutable xstock;
    MockPermit2V3 public immutable permit2;
    MockUniversalRouterV3 public immutable uniRouterPermit2;
    MockUniversalRouterV3 public immutable uniRouterDirect;

    address public immutable user;
    address public immutable partner;

    uint256 public ghostTotalGrossOut;
    uint256 public ghostSwapCount;

    constructor(
        OrdenFiRouterV3 _router,
        MockPermitTokenV3 _usdc,
        MockPermitTokenV3 _xstock,
        MockPermit2V3 _permit2,
        MockUniversalRouterV3 _uniRouterPermit2,
        MockUniversalRouterV3 _uniRouterDirect,
        address _user,
        address _partner
    ) {
        router = _router;
        usdc = _usdc;
        xstock = _xstock;
        permit2 = _permit2;
        uniRouterPermit2 = _uniRouterPermit2;
        uniRouterDirect = _uniRouterDirect;
        user = _user;
        partner = _partner;
    }

    function swapViaPermit2(uint256 amountIn, uint256 grossOut, uint16 partnerFeeBps) external {
        amountIn = bound(amountIn, 1, 100_000e6);
        grossOut = bound(grossOut, 1, 100_000e18);
        partnerFeeBps = uint16(bound(partnerFeeBps, 0, 50));

        usdc.mint(user, amountIn);
        bytes memory data = abi.encodeWithSelector(
            MockUniversalRouterV3.swapViaPermit2.selector,
            address(usdc),
            address(xstock),
            amountIn,
            grossOut
        );

        OrdenFiRouterV3.SwapV3Params memory p = OrdenFiRouterV3.SwapV3Params({
            target: address(uniRouterPermit2),
            tokenIn: address(usdc),
            amountIn: amountIn,
            tokenOut: address(xstock),
            minAmountOut: 0,
            recipient: user,
            partnerRecipient: partnerFeeBps > 0 ? partner : address(0),
            partnerFeeBps: partnerFeeBps,
            routeHash: keccak256("inv:permit2"),
            swapCalldata: data,
            tag: "ordenfi.xyz:swap:inv:permit2",
            permit: OrdenFiRouterV3.PermitParams({
                value: amountIn,
                deadline: block.timestamp + 300,
                v: 27,
                r: bytes32(uint256(1)),
                s: bytes32(uint256(2))
            })
        });

        vm.prank(user);
        router.executeSwapV3(p);

        ghostTotalGrossOut += grossOut;
        ghostSwapCount++;
    }

    function swapDirect(uint256 amountIn, uint256 grossOut, uint16 partnerFeeBps) external {
        amountIn = bound(amountIn, 1, 100_000e6);
        grossOut = bound(grossOut, 1, 100_000e18);
        partnerFeeBps = uint16(bound(partnerFeeBps, 0, 50));

        usdc.mint(user, amountIn);
        bytes memory data = abi.encodeWithSelector(
            MockUniversalRouterV3.swapDirect.selector,
            address(usdc),
            address(xstock),
            amountIn,
            grossOut
        );

        OrdenFiRouterV3.SwapV3Params memory p = OrdenFiRouterV3.SwapV3Params({
            target: address(uniRouterDirect),
            tokenIn: address(usdc),
            amountIn: amountIn,
            tokenOut: address(xstock),
            minAmountOut: 0,
            recipient: user,
            partnerRecipient: partnerFeeBps > 0 ? partner : address(0),
            partnerFeeBps: partnerFeeBps,
            routeHash: keccak256("inv:direct"),
            swapCalldata: data,
            tag: "ordenfi.xyz:swap:inv:direct",
            permit: OrdenFiRouterV3.PermitParams({
                value: amountIn,
                deadline: block.timestamp + 300,
                v: 27,
                r: bytes32(uint256(1)),
                s: bytes32(uint256(2))
            })
        });

        vm.prank(user);
        router.executeSwapV3(p);

        ghostTotalGrossOut += grossOut;
        ghostSwapCount++;
    }
}

contract OrdenFiRouterV3InvariantTest is StdInvariant, Test {
    OrdenFiRouterV3 router;
    MockPermitTokenV3 usdc;
    MockPermitTokenV3 xstock;
    MockPermit2V3 permit2;
    MockUniversalRouterV3 uniRouterPermit2;
    MockUniversalRouterV3 uniRouterDirect;
    OrdenFiRouterV3Handler handler;

    address owner = address(this);
    address treasury = address(0xBEEF);
    address user = address(0xCAFE);
    address partner = address(0xFEED);

    function setUp() public {
        usdc = new MockPermitTokenV3();
        xstock = new MockPermitTokenV3();
        permit2 = new MockPermit2V3();
        uniRouterPermit2 = new MockUniversalRouterV3(address(permit2));
        uniRouterDirect = new MockUniversalRouterV3(address(permit2));

        address[] memory targets = new address[](2);
        targets[0] = address(uniRouterPermit2);
        targets[1] = address(uniRouterDirect);

        address[] memory p2Targets = new address[](1);
        p2Targets[0] = address(uniRouterPermit2);

        router = new OrdenFiRouterV3(owner, treasury, address(permit2), targets, p2Targets);
        router.setProtocolFeeBps(10);

        handler = new OrdenFiRouterV3Handler(
            router,
            usdc,
            xstock,
            permit2,
            uniRouterPermit2,
            uniRouterDirect,
            user,
            partner
        );

        targetContract(address(handler));
    }

    function invariant_routerHoldsZeroTokens() public view {
        assertEq(usdc.balanceOf(address(router)), 0);
        assertEq(xstock.balanceOf(address(router)), 0);
    }

    function invariant_routerHasZeroAllowances() public view {
        assertEq(usdc.allowance(address(router), address(permit2)), 0);
        assertEq(usdc.allowance(address(router), address(uniRouterPermit2)), 0);
        assertEq(usdc.allowance(address(router), address(uniRouterDirect)), 0);
        assertEq(permit2.allowance(address(router), address(usdc), address(uniRouterPermit2)), 0);
        assertEq(permit2.allowance(address(router), address(usdc), address(uniRouterDirect)), 0);
    }

    function invariant_outputConservation() public view {
        uint256 totalDistributed =
            xstock.balanceOf(user) + xstock.balanceOf(treasury) + xstock.balanceOf(partner);
        assertEq(totalDistributed, handler.ghostTotalGrossOut());
    }

    function invariant_noStrandedEth() public view {
        assertEq(address(router).balance, 0);
    }
}

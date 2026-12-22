// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {OrdenFiRouterV3} from "../src/OrdenFiRouterV3.sol";

contract MockPermitTokenV3 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public permitCount;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "bal");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(balanceOf[from] >= amount, "bal");
        require(allowance[from][msg.sender] >= amount, "allow");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8,
        bytes32,
        bytes32
    ) external {
        require(block.timestamp <= deadline, "expired");
        permitCount++;
        allowance[owner][spender] = value;
    }
}

contract MockPermit2V3 {
    mapping(address => mapping(address => mapping(address => uint160))) public allowance;

    function approve(address token, address spender, uint160 amount, uint48) external {
        allowance[msg.sender][token][spender] = amount;
    }

    function transferFrom(address from, address to, uint160 amount, address token) external {
        require(allowance[from][token][msg.sender] >= amount, "permit2 allow");
        allowance[from][token][msg.sender] -= amount;
        require(MockPermitTokenV3(token).transferFrom(from, to, amount), "erc20 tf");
    }
}

contract MockUniversalRouterV3 {
    MockPermit2V3 public immutable permit2;

    constructor(address _permit2) {
        permit2 = MockPermit2V3(_permit2);
    }

    function swapViaPermit2(address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOut) external {
        permit2.transferFrom(msg.sender, address(this), uint160(amountIn), tokenIn);
        MockPermitTokenV3(tokenOut).mint(msg.sender, amountOut);
    }

    function swapDirect(address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOut) external {
        require(MockPermitTokenV3(tokenIn).transferFrom(msg.sender, address(this), amountIn), "tf");
        MockPermitTokenV3(tokenOut).mint(msg.sender, amountOut);
    }
}

contract OrdenFiRouterV3Test is Test {
    OrdenFiRouterV3 router;
    MockPermitTokenV3 usdc;
    MockPermitTokenV3 xstock;
    MockPermit2V3 permit2;
    MockUniversalRouterV3 uniRouter;

    address owner = address(this);
    address treasury = address(0xBEEF);
    address user = address(0xCAFE);

    function setUp() public {
        usdc = new MockPermitTokenV3();
        xstock = new MockPermitTokenV3();
        permit2 = new MockPermit2V3();
        uniRouter = new MockUniversalRouterV3(address(permit2));

        address[] memory targets = new address[](1);
        targets[0] = address(uniRouter);

        address[] memory p2Targets = new address[](1);
        p2Targets[0] = address(uniRouter);

        router = new OrdenFiRouterV3(owner, treasury, address(permit2), targets, p2Targets);
        usdc.mint(user, 1_000e6);
    }

    function testExecuteSwapV3WithEip2612PermitAndPermit2() public {
        bytes memory data = abi.encodeWithSelector(
            MockUniversalRouterV3.swapViaPermit2.selector,
            address(usdc),
            address(xstock),
            100e6,
            5e17
        );

        OrdenFiRouterV3.SwapV3Params memory p = OrdenFiRouterV3.SwapV3Params({
            target: address(uniRouter),
            tokenIn: address(usdc),
            amountIn: 100e6,
            tokenOut: address(xstock),
            minAmountOut: 5e17,
            recipient: user,
            partnerRecipient: address(0),
            partnerFeeBps: 0,
            routeHash: keccak256("uniswap:xstock"),
            swapCalldata: data,
            tag: "ordenfi.xyz:swap:uniswap:v3",
            permit: OrdenFiRouterV3.PermitParams({
                value: 100e6,
                deadline: block.timestamp + 300,
                v: 27,
                r: bytes32(uint256(1)),
                s: bytes32(uint256(2))
            })
        });

        vm.prank(user);
        uint256 netOut = router.executeSwapV3(p);

        assertEq(netOut, 5e17);
        assertEq(xstock.balanceOf(user), 5e17);
        assertEq(usdc.balanceOf(user), 900e6);
        assertEq(usdc.permitCount(), 1);
        // Allowances reset cleanly after swap
        assertEq(usdc.allowance(address(router), address(permit2)), 0);
        assertEq(permit2.allowance(address(router), address(usdc), address(uniRouter)), 0);
    }

    function testExecuteSwapV3DirectTargetAndFeeSplit() public {
        router.setPermit2Target(address(uniRouter), false);
        router.setProtocolFeeBps(10); // 0.10%

        vm.prank(user);
        usdc.approve(address(router), 100e6);

        bytes memory data = abi.encodeWithSelector(
            MockUniversalRouterV3.swapDirect.selector,
            address(usdc),
            address(xstock),
            100e6,
            1000e18
        );

        OrdenFiRouterV3.SwapV3Params memory p = OrdenFiRouterV3.SwapV3Params({
            target: address(uniRouter),
            tokenIn: address(usdc),
            amountIn: 100e6,
            tokenOut: address(xstock),
            minAmountOut: 999e18,
            recipient: user,
            partnerRecipient: address(0),
            partnerFeeBps: 0,
            routeHash: keccak256("kyberswap:xstock"),
            swapCalldata: data,
            tag: "ordenfi.xyz:swap:kyberswap:v3",
            permit: OrdenFiRouterV3.PermitParams(0, 0, 0, bytes32(0), bytes32(0))
        });

        vm.prank(user);
        uint256 netOut = router.executeSwapV3(p);

        assertEq(netOut, 999e18);
        assertEq(xstock.balanceOf(user), 999e18);
        assertEq(xstock.balanceOf(treasury), 1e18);
        assertEq(usdc.allowance(address(router), address(uniRouter)), 0);
    }

    function testFuzz_ExecuteSwapV3_FeeSplitAndZeroAllowances(
        uint256 amountIn,
        uint256 grossOut,
        uint16 protocolBps,
        uint16 partnerBps,
        bool usePermit2
    ) public {
        amountIn = bound(amountIn, 1, 1_000_000e6);
        grossOut = bound(grossOut, 1, 1_000_000e18);
        protocolBps = uint16(bound(protocolBps, 0, 50));
        partnerBps = uint16(bound(partnerBps, 0, 50));

        address partner = address(0xFEED);
        router.setPermit2Target(address(uniRouter), usePermit2);
        router.setProtocolFeeBps(protocolBps);

        usdc.mint(user, amountIn);

        uint256 expectedProtocolFee = (grossOut * protocolBps) / 10_000;
        uint256 expectedPartnerFee = partnerBps > 0 ? (grossOut * partnerBps) / 10_000 : 0;
        uint256 expectedNetOut = grossOut - expectedProtocolFee - expectedPartnerFee;

        bytes memory data = usePermit2
            ? abi.encodeWithSelector(
                MockUniversalRouterV3.swapViaPermit2.selector,
                address(usdc),
                address(xstock),
                amountIn,
                grossOut
            )
            : abi.encodeWithSelector(
                MockUniversalRouterV3.swapDirect.selector,
                address(usdc),
                address(xstock),
                amountIn,
                grossOut
            );

        OrdenFiRouterV3.SwapV3Params memory p = OrdenFiRouterV3.SwapV3Params({
            target: address(uniRouter),
            tokenIn: address(usdc),
            amountIn: amountIn,
            tokenOut: address(xstock),
            minAmountOut: expectedNetOut,
            recipient: user,
            partnerRecipient: partnerBps > 0 ? partner : address(0),
            partnerFeeBps: partnerBps,
            routeHash: keccak256("fuzz:v3"),
            swapCalldata: data,
            tag: "ordenfi.xyz:swap:fuzz:v3",
            permit: OrdenFiRouterV3.PermitParams({
                value: amountIn,
                deadline: block.timestamp + 300,
                v: 27,
                r: bytes32(uint256(1)),
                s: bytes32(uint256(2))
            })
        });

        vm.prank(user);
        uint256 netOut = router.executeSwapV3(p);

        assertEq(netOut, expectedNetOut);
        assertEq(xstock.balanceOf(user) + xstock.balanceOf(treasury) + xstock.balanceOf(partner), grossOut);
        assertEq(usdc.balanceOf(address(router)), 0);
        assertEq(xstock.balanceOf(address(router)), 0);
        assertEq(usdc.allowance(address(router), address(permit2)), 0);
        assertEq(usdc.allowance(address(router), address(uniRouter)), 0);
        assertEq(permit2.allowance(address(router), address(usdc), address(uniRouter)), 0);
    }

    function testFuzz_ExecuteSwapV3_RevertsOnSlippage(uint256 grossOut, uint256 extra) public {
        grossOut = bound(grossOut, 1, 1_000_000e18);
        extra = bound(extra, 1, 1_000_000e18);
        uint256 amountIn = 50e6;

        bytes memory data = abi.encodeWithSelector(
            MockUniversalRouterV3.swapViaPermit2.selector,
            address(usdc),
            address(xstock),
            amountIn,
            grossOut
        );

        OrdenFiRouterV3.SwapV3Params memory p = OrdenFiRouterV3.SwapV3Params({
            target: address(uniRouter),
            tokenIn: address(usdc),
            amountIn: amountIn,
            tokenOut: address(xstock),
            minAmountOut: grossOut + extra,
            recipient: user,
            partnerRecipient: address(0),
            partnerFeeBps: 0,
            routeHash: keccak256("fuzz:slippage"),
            swapCalldata: data,
            tag: "ordenfi.xyz:swap:fuzz:slippage",
            permit: OrdenFiRouterV3.PermitParams({
                value: amountIn,
                deadline: block.timestamp + 300,
                v: 27,
                r: bytes32(uint256(1)),
                s: bytes32(uint256(2))
            })
        });

        vm.prank(user);
        vm.expectRevert();
        router.executeSwapV3(p);
    }

    function testFuzz_ExecuteSwapV3_RevertsNonAllowlistedTarget(address badTarget) public {
        vm.assume(badTarget != address(uniRouter));

        OrdenFiRouterV3.SwapV3Params memory p = OrdenFiRouterV3.SwapV3Params({
            target: badTarget,
            tokenIn: address(usdc),
            amountIn: 10e6,
            tokenOut: address(xstock),
            minAmountOut: 1,
            recipient: user,
            partnerRecipient: address(0),
            partnerFeeBps: 0,
            routeHash: keccak256("fuzz:badtarget"),
            swapCalldata: hex"",
            tag: "ordenfi.xyz:swap:fuzz:badtarget",
            permit: OrdenFiRouterV3.PermitParams(0, 0, 0, bytes32(0), bytes32(0))
        });

        vm.prank(user);
        vm.expectRevert();
        router.executeSwapV3(p);
    }
}

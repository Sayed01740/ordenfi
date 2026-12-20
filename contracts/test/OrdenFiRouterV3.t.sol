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
}

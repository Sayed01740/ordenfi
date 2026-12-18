// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {OrdenFiRouterV2} from "../src/OrdenFiRouterV2.sol";

contract MockTokenV2 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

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
}

contract MockTargetV2 {
    function swap(address tokenIn, uint256 amountIn, address tokenOut, uint256 amountOut) external {
        MockTokenV2(tokenIn).transferFrom(msg.sender, address(this), amountIn);
        MockTokenV2(tokenOut).mint(msg.sender, amountOut);
    }
}

contract OrdenFiRouterV2Test is Test {
    OrdenFiRouterV2 router;
    MockTokenV2 eurc;
    MockTokenV2 usdc;
    MockTargetV2 target;

    address owner = address(0x1111);
    address treasury = address(0x2222);
    address user = address(0x3333);
    address partner = address(0x4444);

    function setUp() public {
        eurc = new MockTokenV2();
        usdc = new MockTokenV2();
        target = new MockTargetV2();

        address[] memory targets = new address[](1);
        targets[0] = address(target);
        router = new OrdenFiRouterV2(owner, treasury, targets);

        eurc.mint(user, 1000e6);
    }

    function testExecuteSwapV2WithPartnerFee() public {
        vm.prank(owner);
        router.setProtocolFeeBps(10); // 0.10%

        vm.startPrank(user);
        eurc.approve(address(router), 100e6);
        bytes memory data = abi.encodeWithSelector(
            MockTargetV2.swap.selector,
            address(eurc),
            100e6,
            address(usdc),
            108e6
        );
        uint256 netOut = router.executeSwapV2(
            OrdenFiRouterV2.SwapV2Params({
                target: address(target),
                tokenIn: address(eurc),
                amountIn: 100e6,
                tokenOut: address(usdc),
                minAmountOut: 100e6,
                recipient: user,
                partnerRecipient: partner,
                partnerFeeBps: 50, // 0.50%
                routeHash: keccak256("uniswap-v3"),
                swapCalldata: data,
                tag: "swap:eurc-usdc"
            })
        );
        vm.stopPrank();

        // grossOut = 108e6; pFee = 0.10% (108000); partnerFee = 0.50% (540000)
        assertEq(usdc.balanceOf(treasury), 108_000);
        assertEq(usdc.balanceOf(partner), 540_000);
        assertEq(netOut, 108e6 - 108_000 - 540_000);
        assertEq(usdc.balanceOf(user), netOut);
    }
}

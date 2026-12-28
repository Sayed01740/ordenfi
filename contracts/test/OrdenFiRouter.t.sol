// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {OrdenFiRouter} from "../src/OrdenFiRouter.sol";

contract MockToken {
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
        require(balanceOf[msg.sender] >= amount, "BAL");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        require(balanceOf[from] >= amount, "BAL");
        require(allowance[from][msg.sender] >= amount, "ALLOW");
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract MockCCTPMessenger {
    uint256 public lastAmount;
    uint32 public lastDomain;
    bytes32 public lastRecipient;
    bool public lastUsedHook;

    function depositForBurn(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        address burnToken,
        bytes32,
        uint256,
        uint32
    ) external {
        MockToken(burnToken).transferFrom(msg.sender, address(this), amount);
        lastAmount = amount;
        lastDomain = destinationDomain;
        lastRecipient = mintRecipient;
        lastUsedHook = false;
    }

    function depositForBurnWithHook(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        address burnToken,
        bytes32,
        uint256,
        uint32,
        bytes calldata
    ) external {
        MockToken(burnToken).transferFrom(msg.sender, address(this), amount);
        lastAmount = amount;
        lastDomain = destinationDomain;
        lastRecipient = mintRecipient;
        lastUsedHook = true;
    }
}

contract MockSwapTarget {
    function swap(address tokenIn, uint256 amountIn, address tokenOut, uint256 amountOut) external {
        MockToken(tokenIn).transferFrom(msg.sender, address(this), amountIn);
        MockToken(tokenOut).mint(msg.sender, amountOut);
    }
}

contract OrdenFiRouterTest is Test {
    OrdenFiRouter public router;
    MockToken public usdc;
    MockToken public eurc;
    MockCCTPMessenger public messenger;
    MockSwapTarget public swapTarget;

    address public owner = address(0xA11CE);
    address public user = address(0xBEEF);
    address public recipient = address(0xCAFE);

    function setUp() public {
        usdc = new MockToken();
        eurc = new MockToken();
        messenger = new MockCCTPMessenger();
        swapTarget = new MockSwapTarget();

        address[] memory targets = new address[](2);
        targets[0] = address(messenger);
        targets[1] = address(swapTarget);

        router = new OrdenFiRouter(owner, targets);
        vm.deal(user, 100 ether);
        eurc.mint(user, 1_000_000e6);
        usdc.mint(user, 1_000_000e6);
    }

    function test_sendNative_transfersAndEmitsEvent() public {
        uint256 beforeBal = recipient.balance;
        vm.prank(user);
        router.sendNative{value: 1 ether}(recipient, "ordenfi.xyz:send");
        assertEq(recipient.balance, beforeBal + 1 ether);
        assertEq(address(router).balance, 0);
    }

    function test_sendERC20_transfersDirectly() public {
        vm.startPrank(user);
        eurc.approve(address(router), 50e6);
        router.sendERC20(address(eurc), recipient, 50e6, "ordenfi.xyz:send");
        vm.stopPrank();

        assertEq(eurc.balanceOf(recipient), 50e6);
        assertEq(eurc.balanceOf(address(router)), 0);
    }

    function test_bridgeCCTP_directAndHook_resetsAllowance() public {
        bytes32 mintRec = bytes32(uint256(uint160(recipient)));

        vm.startPrank(user);
        usdc.approve(address(router), 20e6);
        router.bridgeCCTP(
            address(messenger),
            address(usdc),
            10e6,
            6,
            mintRec,
            bytes32(0),
            0,
            1000,
            "",
            "ordenfi.xyz:bridge-direct"
        );
        assertEq(messenger.lastUsedHook(), false);
        assertEq(messenger.lastAmount(), 10e6);
        assertEq(usdc.allowance(address(router), address(messenger)), 0);

        router.bridgeCCTP(
            address(messenger),
            address(usdc),
            10e6,
            6,
            mintRec,
            bytes32(0),
            1000,
            1000,
            hex"636374702d666f7277617264",
            "ordenfi.xyz:bridge-hook"
        );
        assertEq(messenger.lastUsedHook(), true);
        assertEq(usdc.allowance(address(router), address(messenger)), 0);
        vm.stopPrank();
    }

    function test_bridgeCCTP_rejectsNonAllowlistedTarget() public {
        bytes32 mintRec = bytes32(uint256(uint160(recipient)));
        vm.prank(user);
        vm.expectRevert(abi.encodeWithSelector(OrdenFiRouter.TargetNotAllowed.selector, address(0xDEAD)));
        router.bridgeCCTP(
            address(0xDEAD),
            address(usdc),
            10e6,
            6,
            mintRec,
            bytes32(0),
            0,
            1000,
            "",
            "bad"
        );
    }

    function test_executeSwap_forwardsAndReturnsOutputAndResetsAllowance() public {
        bytes memory data = abi.encodeWithSelector(
            MockSwapTarget.swap.selector,
            address(eurc),
            100e6,
            address(usdc),
            108e6
        );

        vm.startPrank(user);
        eurc.approve(address(router), 100e6);
        uint256 out = router.executeSwap(
            OrdenFiRouter.SwapParams({
                target: address(swapTarget),
                tokenIn: address(eurc),
                amountIn: 100e6,
                tokenOut: address(usdc),
                minAmountOut: 105e6,
                swapCalldata: data,
                tag: "ordenfi.xyz:swap"
            })
        );
        vm.stopPrank();

        assertEq(out, 108e6);
        assertEq(usdc.balanceOf(user), 1_000_000e6 + 108e6);
        assertEq(eurc.allowance(address(router), address(swapTarget)), 0);
        assertEq(eurc.balanceOf(address(router)), 0);
        assertEq(usdc.balanceOf(address(router)), 0);
    }

    function test_executeSwap_revertsOnSlippage() public {
        bytes memory data = abi.encodeWithSelector(
            MockSwapTarget.swap.selector,
            address(eurc),
            100e6,
            address(usdc),
            100e6
        );

        vm.startPrank(user);
        eurc.approve(address(router), 100e6);
        vm.expectRevert(abi.encodeWithSelector(OrdenFiRouter.SlippageExceeded.selector, 100e6, 105e6));
        router.executeSwap(
            OrdenFiRouter.SwapParams({
                target: address(swapTarget),
                tokenIn: address(eurc),
                amountIn: 100e6,
                tokenOut: address(usdc),
                minAmountOut: 105e6,
                swapCalldata: data,
                tag: "ordenfi.xyz:swap"
            })
        );
        vm.stopPrank();
    }

    function test_onlyOwnerCanUpdateAllowlist() public {
        vm.prank(user);
        vm.expectRevert(OrdenFiRouter.Unauthorized.selector);
        router.setAllowedTarget(address(0x1234), true);

        vm.prank(owner);
        router.setAllowedTarget(address(0x1234), true);
        assertTrue(router.allowedTargets(address(0x1234)));
    }

    function testFuzz_executeSwap_clearsAllowanceAndConservesOutput(uint256 amountIn, uint256 amountOut) public {
        amountIn = bound(amountIn, 1, 1_000_000e6);
        amountOut = bound(amountOut, 1, 1_000_000e6);
        eurc.mint(user, amountIn);

        bytes memory data = abi.encodeWithSelector(
            MockSwapTarget.swap.selector,
            address(eurc),
            amountIn,
            address(usdc),
            amountOut
        );

        uint256 usdcBefore = usdc.balanceOf(user);
        vm.startPrank(user);
        eurc.approve(address(router), amountIn);
        uint256 received = router.executeSwap(
            OrdenFiRouter.SwapParams({
                target: address(swapTarget),
                tokenIn: address(eurc),
                amountIn: amountIn,
                tokenOut: address(usdc),
                minAmountOut: amountOut,
                swapCalldata: data,
                tag: "ordenfi.xyz:swap:fuzz"
            })
        );
        vm.stopPrank();

        assertEq(received, amountOut);
        assertEq(usdc.balanceOf(user) - usdcBefore, amountOut);
        assertEq(eurc.allowance(address(router), address(swapTarget)), 0);
        assertEq(eurc.balanceOf(address(router)), 0);
        assertEq(usdc.balanceOf(address(router)), 0);
    }

    function testFuzz_sendNative_conservesBalance(uint96 amount, address to) public {
        vm.assume(to != address(0) && to.code.length == 0);
        vm.assume(uint160(to) > 0x100);
        // Sending to yourself leaves the balance unchanged, so it is not a transfer to check here.
        vm.assume(to != user);
        uint256 val = bound(uint256(amount), 1, 10 ether);
        vm.deal(user, val);

        uint256 toBefore = to.balance;
        vm.prank(user);
        router.sendNative{value: val}(payable(to), "ordenfi.xyz:send:fuzz");

        assertEq(to.balance - toBefore, val);
        assertEq(address(router).balance, 0);
    }
}

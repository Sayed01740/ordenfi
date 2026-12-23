// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

interface IOrdenFiRouterV3Live {
    function ROUTER_V3_VERSION() external view returns (string memory);
    function owner() external view returns (address);
    function treasury() external view returns (address);
    function permit2() external view returns (address);
    function protocolFeeBps() external view returns (uint16);
    function allowedTargets(address target) external view returns (bool);
    function permit2Targets(address target) external view returns (bool);
}

interface IERC20PermitLive {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function name() external view returns (string memory);
}

/**
 * @notice Arc Mainnet fork verification tests against live deployed contracts.
 *         Skipped unless RUN_ARC_FORK=true is set with --fork-url https://rpc.mainnet.arc.io
 *         so offline/CI unit+fuzz suites remain fast and deterministic.
 */
contract OrdenFiRouterV3ForkTest is Test {
    address constant LIVE_ROUTER_V3 = 0xA207bB7C8550311a5d255EB6F78207935f2e7523;
    address constant LIVE_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;
    address constant LIVE_USDC = 0x3600000000000000000000000000000000000000;
    address constant LIVE_EURC = 0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1;
    address constant KYBER_META_AGG_V2 = 0x6131B5fae19EA4f9D964eAc0408E4408b66337b5;

    function testFork_OrdenFiRouterV3LiveState() public view {
        if (!vm.envOr("RUN_ARC_FORK", false)) return;

        IOrdenFiRouterV3Live router = IOrdenFiRouterV3Live(LIVE_ROUTER_V3);
        assertEq(router.ROUTER_V3_VERSION(), "3.0.0");
        assertEq(router.permit2(), LIVE_PERMIT2);
        assertTrue(router.owner() != address(0));
        assertTrue(router.treasury() != address(0));
        assertTrue(router.allowedTargets(KYBER_META_AGG_V2));

        // Verify EIP-2612 DOMAIN_SEPARATOR exists on Arc Mainnet USDC and EURC
        assertTrue(IERC20PermitLive(LIVE_USDC).DOMAIN_SEPARATOR() != bytes32(0));
        assertTrue(IERC20PermitLive(LIVE_EURC).DOMAIN_SEPARATOR() != bytes32(0));
    }
}

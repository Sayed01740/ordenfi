// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {OrdenFiRouterV3} from "../src/OrdenFiRouterV3.sol";

contract DeployOrdenFiRouterV3 is Script {
    // Arc Mainnet (5042)
    address constant MAINNET_CCTP_MESSENGER = 0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d;
    address constant MAINNET_UNIVERSAL_ROUTER = 0x8702463e73f74d0b6765aBceb314Ef07aCb92650;
    address constant MAINNET_LIFI_FLY = 0xA4072583658Fae592A3506A42431cb6316a8d40b;
    address constant MAINNET_KYBERSWAP_ROUTER = 0x6131B5fae19EA4f9D964eAc0408E4408b66337b5;
    address constant CANONICAL_PERMIT2 = 0x000000000022D473030F116dDEE9F6B43aC78BA3;

    // Arc Testnet (5042002)
    address constant TESTNET_CCTP_MESSENGER = 0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address treasury = vm.envOr("ORDENFI_TREASURY", deployer);

        address[] memory targets;
        address[] memory permit2Targets;
        if (block.chainid == 5042) {
            targets = new address[](4);
            targets[0] = MAINNET_CCTP_MESSENGER;
            targets[1] = MAINNET_UNIVERSAL_ROUTER;
            targets[2] = MAINNET_LIFI_FLY;
            targets[3] = MAINNET_KYBERSWAP_ROUTER;

            permit2Targets = new address[](1);
            permit2Targets[0] = MAINNET_UNIVERSAL_ROUTER;
        } else {
            targets = new address[](1);
            targets[0] = TESTNET_CCTP_MESSENGER;
            permit2Targets = new address[](0);
        }

        vm.startBroadcast(pk);
        OrdenFiRouterV3 router = new OrdenFiRouterV3(
            deployer,
            treasury,
            CANONICAL_PERMIT2,
            targets,
            permit2Targets
        );
        vm.stopBroadcast();

        console.log("OrdenFiRouterV3 deployed at:", address(router));
        console.log("Chain ID:", block.chainid);
        console.log("Owner:", deployer);
        console.log("Treasury:", treasury);
        console.log("Permit2:", CANONICAL_PERMIT2);
    }
}

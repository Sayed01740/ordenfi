// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {OrdenFiRouterV2} from "../src/OrdenFiRouterV2.sol";

contract DeployOrdenFiRouterV2 is Script {
    // Arc Mainnet (5042)
    address constant MAINNET_CCTP_MESSENGER = 0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d;
    address constant MAINNET_UNIVERSAL_ROUTER = 0x8702463e73f74d0b6765aBceb314Ef07aCb92650;
    address constant MAINNET_LIFI_FLY = 0xA4072583658Fae592A3506A42431cb6316a8d40b;

    // Arc Testnet (5042002)
    address constant TESTNET_CCTP_MESSENGER = 0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address treasury = vm.envOr("ORDENFI_TREASURY", deployer);

        address[] memory targets;
        if (block.chainid == 5042) {
            targets = new address[](3);
            targets[0] = MAINNET_CCTP_MESSENGER;
            targets[1] = MAINNET_UNIVERSAL_ROUTER;
            targets[2] = MAINNET_LIFI_FLY;
        } else if (block.chainid == 8453 || block.chainid == 42161 || block.chainid == 10 || block.chainid == 137) {
            targets = new address[](1);
            targets[0] = MAINNET_CCTP_MESSENGER;
        } else {
            targets = new address[](1);
            targets[0] = TESTNET_CCTP_MESSENGER;
        }

        vm.startBroadcast(pk);
        OrdenFiRouterV2 router = new OrdenFiRouterV2(deployer, treasury, targets);
        vm.stopBroadcast();

        console.log("OrdenFiRouterV2 deployed at:", address(router));
        console.log("Chain ID:", block.chainid);
        console.log("Owner:", deployer);
        console.log("Treasury:", treasury);
    }
}

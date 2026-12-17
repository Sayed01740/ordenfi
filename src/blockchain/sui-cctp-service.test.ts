import { describe, expect, it } from "vitest";
import {
  buildSuiReceiveV2Transaction,
  isSuiAddress,
  normalizeSuiAddress,
  SUI_CCTP_V2_MAINNET,
} from "./sui-cctp-service";

describe("sui-cctp-service", () => {
  it("validates and normalizes 32-byte Sui addresses", () => {
    const valid = "0xDBA34672E30CB065B1F93E3AB55318768FD6FEF66C15942C9F7CB846E2F900E7";
    expect(isSuiAddress(valid)).toBe(true);
    expect(normalizeSuiAddress(valid)).toBe(valid.toLowerCase());

    // 20-byte EVM address must be rejected for Sui
    expect(isSuiAddress("0xB00f41172c23d31571a3bE850AA0e81e58Ab8828")).toBe(false);
    expect(() => normalizeSuiAddress("0xB00f41172c23d31571a3bE850AA0e81e58Ab8828")).toThrow(
      /Invalid Sui address/,
    );
  });

  it("builds a valid 4-call Sui Move CCTP V2 receive_message PTB", () => {
    const tx = buildSuiReceiveV2Transaction({
      isMainnet: true,
      messageHex: "0x01020304",
      attestationHex: "0x05060708",
    });
    const data = tx.getData();
    expect(data.commands.length).toBe(4);
    expect(JSON.stringify(data.commands[0])).toContain(SUI_CCTP_V2_MAINNET.mtV2PackageId);
    expect(JSON.stringify(data.commands[1])).toContain(SUI_CCTP_V2_MAINNET.tmmV2PackageId);
    expect(JSON.stringify(data.commands[2])).toContain(SUI_CCTP_V2_MAINNET.handlerPackageId);
    expect(JSON.stringify(data.commands[3])).toContain("complete_mint");
  });
});

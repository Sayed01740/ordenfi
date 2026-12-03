import { beforeEach, describe, expect, it } from "vitest";
import {
  clearMonitoredEventsForTest,
  getRecentMonitoredContractEvents,
  recordMonitoredContractEvent,
} from "@/lib/circle-scp-monitor";

describe("Circle Smart Contract Platform webhook monitor", () => {
  beforeEach(() => {
    clearMonitoredEventsForTest();
  });

  it("records and returns monitored contract events", () => {
    const recorded = recordMonitoredContractEvent(
      {
        notificationType: "contracts.eventLog",
        timestamp: "2026-12-03T12:00:00.000Z",
        notification: {
          blockchain: "ARC",
          contractAddress: "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d",
          txHash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          eventName: "DepositForBurn(uint256,address,uint256,address,bytes32,uint32,bytes32,bytes32)",
          topics: ["0x01"],
          data: "0x02",
        },
      },
      true,
    );

    expect(recorded).not.toBeNull();
    expect(recorded?.blockchain).toBe("ARC");
    expect(recorded?.signatureVerified).toBe(true);
    const list = getRecentMonitoredContractEvents(10);
    expect(list).toHaveLength(1);
    expect(list[0].txHash).toBe("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  });

  it("ignores malformed webhook notifications without txHash or contractAddress", () => {
    const recorded = recordMonitoredContractEvent({ notification: { blockchain: "ARC" } }, false);
    expect(recorded).toBeNull();
    expect(getRecentMonitoredContractEvents()).toHaveLength(0);
  });
});

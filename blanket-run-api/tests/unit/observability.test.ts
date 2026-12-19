import type { Context, DynamoDBStreamEvent } from "aws-lambda";
import { describe, expect, it, vi } from "vitest";
import { handler as streamHandler } from "../../src/handlers/notifications/streamProcessor";
import { getRequestId, logEvent } from "../../src/utils/logger";

describe("Observability & DynamoDB Stream Notifications", () => {
  it("extracts requestId from API Gateway event or Lambda context", () => {
    expect(
      getRequestId({ requestContext: { requestId: "req-123" } } as never)
    ).toBe("req-123");
    expect(getRequestId(undefined, { awsRequestId: "ctx-456" })).toBe(
      "ctx-456"
    );
    expect(getRequestId()).toBe("local");
  });

  it("emits structured JSON logs with timestamp and level", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    logEvent("INFO", {
      operation: "claimBundle",
      requestId: "req-1",
      bundleId: "B001",
      claimId: "C001",
    });

    expect(spy).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(spy.mock.calls[0][0] as string);
    expect(parsed.level).toBe("INFO");
    expect(parsed.operation).toBe("claimBundle");
    expect(parsed.bundleId).toBe("B001");
    expect(parsed.claimId).toBe("C001");
    expect(typeof parsed.timestamp).toBe("string");
    spy.mockRestore();
  });

  it("processes CLAIM status transitions and SHELTER_NEED updates from DynamoDB Streams", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    const event: DynamoDBStreamEvent = {
      Records: [
        {
          eventID: "evt-1",
          eventName: "MODIFY",
          dynamodb: {
            OldImage: {
              entityType: { S: "CLAIM" },
              claimId: { S: "C001" },
              bundleId: { S: "B001" },
              shelterId: { S: "SH_SEED_001" },
              status: { S: "CLAIMED" },
            },
            NewImage: {
              entityType: { S: "CLAIM" },
              claimId: { S: "C001" },
              bundleId: { S: "B001" },
              shelterId: { S: "SH_SEED_001" },
              status: { S: "DELIVERED" },
            },
          },
        },
        {
          eventID: "evt-2",
          eventName: "MODIFY",
          dynamodb: {
            NewImage: {
              entityType: { S: "SHELTER_NEED" },
              shelterId: { S: "SH_SEED_001" },
              category: { S: "BLANKET" },
              requiredQty: { N: "50" },
              reservedQty: { N: "0" },
              deliveredQty: { N: "5" },
            },
          },
        },
      ],
    };

    await streamHandler(event, { awsRequestId: "stream-req-1" } as Context, () => {});

    expect(spy).toHaveBeenCalledTimes(3);
    const claimLog = JSON.parse(spy.mock.calls[0][0] as string);
    expect(claimLog.operation).toBe("streamNotification");
    expect(claimLog.notificationId).toBe("evt-1");
    expect(claimLog.previousStatus).toBe("CLAIMED");
    expect(claimLog.status).toBe("DELIVERED");

    const needLog = JSON.parse(spy.mock.calls[1][0] as string);
    expect(needLog.entityType).toBe("SHELTER_NEED");
    expect(needLog.deliveredQty).toBe(5);

    const summaryLog = JSON.parse(spy.mock.calls[2][0] as string);
    expect(summaryLog.processed).toBe(2);
    expect(summaryLog.notified).toBe(2);
    spy.mockRestore();
  });
});

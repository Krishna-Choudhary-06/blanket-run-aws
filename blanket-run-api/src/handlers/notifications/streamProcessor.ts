import type { Context, DynamoDBStreamHandler } from "aws-lambda";
import { getRequestId, logEvent } from "../../utils/logger";

export interface StreamNotificationSummary {
  processed: number;
  notified: number;
}

export const handler: DynamoDBStreamHandler = async (
  event,
  context?: Context
): Promise<void> => {
  const requestId = getRequestId(undefined, context);
  let processed = 0;
  let notified = 0;

  for (const record of event.Records) {
    processed += 1;
    const newImage = record.dynamodb?.NewImage;
    const oldImage = record.dynamodb?.OldImage;
    if (!newImage) {
      continue;
    }

    const entityType = newImage.entityType?.S;
    const eventId = record.eventID ?? "unknown";

    if (entityType === "CLAIM") {
      const claimId = newImage.claimId?.S;
      const bundleId = newImage.bundleId?.S;
      const shelterId = newImage.shelterId?.S;
      const newStatus = newImage.status?.S;
      const oldStatus = oldImage?.status?.S;

      if (record.eventName === "INSERT" || newStatus !== oldStatus) {
        notified += 1;
        logEvent("INFO", {
          operation: "streamNotification",
          requestId,
          notificationId: eventId,
          entityType: "CLAIM",
          claimId,
          bundleId,
          shelterId,
          previousStatus: oldStatus ?? null,
          status: newStatus,
        });
      }
    } else if (entityType === "SHELTER_NEED") {
      const shelterId = newImage.shelterId?.S;
      const category = newImage.category?.S;
      const requiredQty = Number(newImage.requiredQty?.N ?? 0);
      const reservedQty = Number(newImage.reservedQty?.N ?? 0);
      const deliveredQty = Number(newImage.deliveredQty?.N ?? 0);

      if (record.eventName === "INSERT" || record.eventName === "MODIFY") {
        notified += 1;
        logEvent("INFO", {
          operation: "streamNotification",
          requestId,
          notificationId: eventId,
          entityType: "SHELTER_NEED",
          shelterId,
          category,
          requiredQty,
          reservedQty,
          deliveredQty,
        });
      }
    }
  }

  logEvent("INFO", {
    operation: "streamNotificationSummary",
    requestId,
    processed,
    notified,
  });
};

import type { Context } from "aws-lambda";
import {
  type ExpireClaimsSummary,
  expireOverdueClaims,
} from "../../repositories/claimRepository";
import { getRequestId, logEvent } from "../../utils/logger";

export const handler = async (
  _event?: unknown,
  context?: Partial<Context>
): Promise<ExpireClaimsSummary> => {
  const requestId = getRequestId(undefined, context);
  const summary = await expireOverdueClaims();
  logEvent("INFO", {
    operation: "expireOverdueClaims",
    requestId,
    ...summary,
  });
  return summary;
};

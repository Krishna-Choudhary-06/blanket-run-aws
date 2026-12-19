import type { APIGatewayProxyHandler } from "aws-lambda";
import { claimBundleAtomically } from "../../repositories/claimRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import { getRequestId, logEvent } from "../../utils/logger";
import {
  authErrorResponse,
  badRequest,
  conflict,
  created,
  notFound,
  ok,
  serverError,
} from "../../utils/response";
import {
  claimBundleBodySchema,
  claimBundleSchema,
  getHeaderIgnoreCase,
  parseJsonBody,
} from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event, context) => {
  const requestId = getRequestId(event, context);
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["VOLUNTEER"]);

    const parsedBody = parseJsonBody(event.body, claimBundleBodySchema);
    if (!parsedBody.success) {
      return badRequest(parsedBody.message, parsedBody.details);
    }

    const rawInput = {
      bundleId: event.pathParameters?.bundleId ?? "",
      shelterId: parsedBody.data.shelterId,
      idempotencyKey:
        getHeaderIgnoreCase(event.headers, "Idempotency-Key") ?? "",
      volunteerId: auth.userId,
    };

    const validated = claimBundleSchema.safeParse(rawInput);
    if (!validated.success) {
      return badRequest(
        "Validation failed",
        validated.error.flatten().fieldErrors
      );
    }

    const result = await claimBundleAtomically(validated.data);

    switch (result.outcome) {
      case "CREATED":
        logEvent("INFO", {
          operation: "claimBundle",
          requestId,
          userId: auth.userId,
          bundleId: validated.data.bundleId,
          shelterId: validated.data.shelterId,
          claimId: result.data.claimId,
          outcome: "CREATED",
        });
        return created(result.data);
      case "IDEMPOTENT_REPLAY":
        logEvent("INFO", {
          operation: "claimBundle",
          requestId,
          userId: auth.userId,
          bundleId: validated.data.bundleId,
          shelterId: validated.data.shelterId,
          claimId: result.data.claimId,
          outcome: "IDEMPOTENT_REPLAY",
        });
        return ok(result.data);
      case "NOT_FOUND":
        logEvent("WARN", {
          operation: "claimBundle",
          requestId,
          userId: auth.userId,
          bundleId: validated.data.bundleId,
          shelterId: validated.data.shelterId,
          outcome: "NOT_FOUND",
        });
        return notFound(result.message);
      case "CONFLICT":
        logEvent("WARN", {
          operation: "claimBundle",
          requestId,
          userId: auth.userId,
          bundleId: validated.data.bundleId,
          shelterId: validated.data.shelterId,
          outcome: "CONFLICT",
          message: result.message,
        });
        return conflict(result.message);
    }
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    logEvent("ERROR", {
      operation: "claimBundle",
      requestId,
      bundleId: event.pathParameters?.bundleId,
      error: error instanceof Error ? error.message : String(error),
    });
    return serverError("Failed to claim donation bundle");
  }
};

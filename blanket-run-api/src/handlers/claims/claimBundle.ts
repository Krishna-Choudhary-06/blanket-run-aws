import type { APIGatewayProxyHandler } from "aws-lambda";
import { claimBundleAtomically } from "../../repositories/claimRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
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

export const handler: APIGatewayProxyHandler = async (event) => {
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
        return created(result.data);
      case "IDEMPOTENT_REPLAY":
        return ok(result.data);
      case "NOT_FOUND":
        return notFound(result.message);
      case "CONFLICT":
        return conflict(result.message);
    }
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    console.error("Error claiming donation bundle:", error);
    return serverError("Failed to claim donation bundle");
  }
};

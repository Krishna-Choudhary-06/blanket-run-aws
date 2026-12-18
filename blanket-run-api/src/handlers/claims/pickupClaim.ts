import type { APIGatewayProxyHandler } from "aws-lambda";
import { pickupClaim } from "../../repositories/claimRepository";
import {
  badRequest,
  conflict,
  notFound,
  ok,
  serverError,
} from "../../utils/response";
import {
  claimIdParamSchema,
  getHeaderIgnoreCase,
  volunteerIdHeaderSchema,
} from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const claimIdResult = claimIdParamSchema.safeParse(
      event.pathParameters?.claimId ?? ""
    );
    if (!claimIdResult.success) {
      return badRequest(
        "Validation failed",
        claimIdResult.error.flatten().formErrors
      );
    }

    const volunteerIdResult = volunteerIdHeaderSchema.safeParse(
      getHeaderIgnoreCase(event.headers, "x-volunteer-id") ?? ""
    );
    if (!volunteerIdResult.success) {
      return badRequest(
        "Validation failed",
        volunteerIdResult.error.flatten().formErrors
      );
    }

    const result = await pickupClaim(
      claimIdResult.data,
      volunteerIdResult.data
    );

    switch (result.outcome) {
      case "UPDATED":
        return ok(result.data);
      case "NOT_FOUND":
        return notFound(result.message);
      case "CONFLICT":
        return conflict(result.message);
    }
  } catch (error) {
    console.error("Error confirming claim pickup:", error);
    return serverError("Failed to confirm claim pickup");
  }
};

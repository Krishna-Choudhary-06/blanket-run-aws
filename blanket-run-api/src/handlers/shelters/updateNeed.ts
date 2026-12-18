import type { APIGatewayProxyHandler } from "aws-lambda";
import { updateShelterNeed } from "../../repositories/shelterRepository";
import {
  badRequest,
  conflict,
  notFound,
  ok,
  serverError,
} from "../../utils/response";
import {
  parseJsonBody,
  shelterIdParamSchema,
  updateShelterNeedBodySchema,
} from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const shelterIdResult = shelterIdParamSchema.safeParse(
      event.pathParameters?.shelterId ?? ""
    );
    if (!shelterIdResult.success) {
      return badRequest(
        "Validation failed",
        shelterIdResult.error.flatten().formErrors
      );
    }

    const parsedBody = parseJsonBody(event.body, updateShelterNeedBodySchema);
    if (!parsedBody.success) {
      return badRequest(parsedBody.message, parsedBody.details);
    }

    const result = await updateShelterNeed(
      shelterIdResult.data,
      parsedBody.data.category,
      parsedBody.data.requiredQty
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
    console.error("Error updating shelter need:", error);
    return serverError("Failed to update shelter need");
  }
};

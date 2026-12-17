import type { APIGatewayProxyHandler } from "aws-lambda";
import { createPoint } from "../../repositories/pointRepository";
import {
  badRequest,
  conflict,
  created,
  serverError,
} from "../../utils/response";
import { createPointSchema, parseJsonBody } from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const parsed = parseJsonBody(event.body, createPointSchema);
    if (!parsed.success) {
      return badRequest(parsed.message, parsed.details);
    }

    const point = await createPoint(parsed.data);
    return created(point);
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "ConditionalCheckFailedException"
    ) {
      return conflict("Collection point already exists");
    }
    console.error("Error creating collection point:", error);
    return serverError("Failed to create collection point");
  }
};

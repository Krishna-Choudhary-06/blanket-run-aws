import type { APIGatewayProxyHandler } from "aws-lambda";
import { listPoints } from "../../repositories/pointRepository";
import { ok, serverError } from "../../utils/response";

export const handler: APIGatewayProxyHandler = async () => {
  try {
    const points = await listPoints();
    return ok({
      items: points,
      count: points.length,
    });
  } catch (error) {
    console.error("Error listing collection points:", error);
    return serverError("Failed to list collection points");
  }
};

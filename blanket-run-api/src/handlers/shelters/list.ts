import type { APIGatewayProxyHandler } from "aws-lambda";
import { listSheltersWithNeeds } from "../../repositories/shelterRepository";
import { ok, serverError } from "../../utils/response";

export const handler: APIGatewayProxyHandler = async () => {
  try {
    const shelters = await listSheltersWithNeeds();
    return ok({
      items: shelters,
      count: shelters.length,
    });
  } catch (error) {
    console.error("Error listing shelters:", error);
    return serverError("Failed to list shelters");
  }
};

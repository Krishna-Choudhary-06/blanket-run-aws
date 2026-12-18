import type { APIGatewayProxyHandler } from "aws-lambda";
import { listVolunteerClaims } from "../../repositories/claimRepository";
import { badRequest, ok, serverError } from "../../utils/response";
import {
  getHeaderIgnoreCase,
  volunteerIdHeaderSchema,
} from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const volunteerId =
      getHeaderIgnoreCase(event.headers, "x-volunteer-id") ?? "";
    const validated = volunteerIdHeaderSchema.safeParse(volunteerId);

    if (!validated.success) {
      return badRequest(
        "Validation failed",
        validated.error.flatten().formErrors
      );
    }

    const claims = await listVolunteerClaims(validated.data);
    return ok(claims);
  } catch (error) {
    console.error("Error listing volunteer claims:", error);
    return serverError("Failed to list volunteer claims");
  }
};

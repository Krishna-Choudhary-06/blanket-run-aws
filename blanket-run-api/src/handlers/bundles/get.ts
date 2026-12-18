import type { APIGatewayProxyHandler } from "aws-lambda";
import { getBundleById } from "../../repositories/bundleRepository";
import { getAuthContext, requireRole } from "../../utils/auth";
import {
  authErrorResponse,
  badRequest,
  notFound,
  ok,
  serverError,
} from "../../utils/response";
import { bundleIdParamSchema } from "../../validators/schemas";

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    const auth = getAuthContext(event);
    requireRole(auth, ["ADMIN", "VOLUNTEER", "SHELTER_MANAGER"]);

    const rawBundleId = event.pathParameters?.bundleId ?? "";
    const parsed = bundleIdParamSchema.safeParse(rawBundleId);

    if (!parsed.success) {
      return badRequest("bundleId path parameter is required");
    }

    const bundle = await getBundleById(parsed.data);
    if (!bundle) {
      return notFound(`Donation bundle '${parsed.data}' not found`);
    }

    return ok(bundle);
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) {
      return authRes;
    }
    console.error("Error fetching donation bundle:", error);
    return serverError("Failed to fetch donation bundle");
  }
};

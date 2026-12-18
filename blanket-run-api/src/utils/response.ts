import type { APIGatewayProxyResult } from "aws-lambda";
import { ForbiddenError, UnauthorizedError } from "./auth";

const CORS_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "Content-Type,Authorization,Idempotency-Key",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
};

function buildResponse(
  statusCode: number,
  payload: unknown
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(payload),
  };
}

export function ok<T>(data: T): APIGatewayProxyResult {
  return buildResponse(200, {
    success: true,
    data,
  });
}

export function created<T>(data: T): APIGatewayProxyResult {
  return buildResponse(201, {
    success: true,
    data,
  });
}

export function badRequest(
  message: string,
  details?: unknown
): APIGatewayProxyResult {
  return buildResponse(400, {
    success: false,
    error: {
      code: "BAD_REQUEST",
      message,
      ...(details !== undefined ? { details } : {}),
    },
  });
}

export function notFound(message: string): APIGatewayProxyResult {
  return buildResponse(404, {
    success: false,
    error: {
      code: "NOT_FOUND",
      message,
    },
  });
}

export function conflict(message: string): APIGatewayProxyResult {
  return buildResponse(409, {
    success: false,
    error: {
      code: "CONFLICT",
      message,
    },
  });
}

export function unauthorized(
  message = "Authentication required"
): APIGatewayProxyResult {
  return buildResponse(401, {
    success: false,
    error: {
      code: "UNAUTHORIZED",
      message,
    },
  });
}

export function forbidden(
  message = "Insufficient permissions"
): APIGatewayProxyResult {
  return buildResponse(403, {
    success: false,
    error: {
      code: "FORBIDDEN",
      message,
    },
  });
}

export function authErrorResponse(error: unknown): APIGatewayProxyResult | null {
  if (error instanceof UnauthorizedError) {
    return unauthorized(error.message);
  }
  if (error instanceof ForbiddenError) {
    return forbidden(error.message);
  }
  return null;
}

export function serverError(
  message = "Internal server error"
): APIGatewayProxyResult {
  return buildResponse(500, {
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message,
    },
  });
}

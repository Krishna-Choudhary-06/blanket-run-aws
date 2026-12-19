import type { APIGatewayProxyEvent, Context } from "aws-lambda";

export type LogLevel = "INFO" | "WARN" | "ERROR";

export interface LogFields {
  operation: string;
  requestId?: string;
  userId?: string;
  pointId?: string;
  bundleId?: string;
  claimId?: string;
  shelterId?: string;
  outcome?: string;
  [key: string]: unknown;
}

export function getRequestId(
  event?: Partial<APIGatewayProxyEvent>,
  context?: Partial<Context>
): string {
  return (
    event?.requestContext?.requestId ||
    context?.awsRequestId ||
    "local"
  );
}

export function logEvent(level: LogLevel, fields: LogFields): void {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    ...fields,
  };
  const line = JSON.stringify(payload);
  if (level === "ERROR") {
    console.error(line);
  } else if (level === "WARN") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

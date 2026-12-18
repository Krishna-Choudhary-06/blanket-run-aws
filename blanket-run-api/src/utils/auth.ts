export const USER_ROLES = ["ADMIN", "VOLUNTEER", "SHELTER_MANAGER"] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface AuthContext {
  userId: string;
  email?: string;
  roles: UserRole[];
}

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Insufficient permissions") {
    super(message);
    this.name = "ForbiddenError";
  }
}

function isUserRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}

function parseCognitoGroups(rawGroups: unknown): UserRole[] {
  if (!rawGroups) {
    return [];
  }

  let tokens: string[];
  if (Array.isArray(rawGroups)) {
    tokens = rawGroups.map((item) => String(item).trim());
  } else if (typeof rawGroups === "string") {
    const cleaned = rawGroups.trim().replace(/^\[|\]$/g, "");
    tokens = cleaned
      .split(/[\s,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  } else {
    return [];
  }

  return tokens.filter(isUserRole);
}

interface JwtAuthorizerEvent {
  requestContext?: {
    authorizer?: {
      jwt?: {
        claims?: Record<string, unknown>;
      };
    };
  };
}

export function getAuthContext(event: unknown): AuthContext {
  const claims = (event as JwtAuthorizerEvent | null | undefined)
    ?.requestContext?.authorizer?.jwt?.claims;

  if (!claims || typeof claims.sub !== "string" || !claims.sub.trim()) {
    throw new UnauthorizedError("Missing or invalid JWT claims");
  }

  const email =
    typeof claims.email === "string" && claims.email.trim()
      ? claims.email.trim()
      : undefined;

  const roles = parseCognitoGroups(claims["cognito:groups"]);

  return {
    userId: claims.sub.trim(),
    ...(email ? { email } : {}),
    roles,
  };
}

export function requireRole(
  auth: AuthContext,
  allowedRoles: readonly UserRole[]
): void {
  const hasRole = auth.roles.some((role) => allowedRoles.includes(role));
  if (!hasRole) {
    throw new ForbiddenError(
      `Access denied: requires one of [${allowedRoles.join(", ")}]`
    );
  }
}

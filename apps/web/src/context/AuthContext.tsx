"use client";

import {
  createCognitoAuth,
  decodeJWT,
  type CognitoAuth,
} from "amazon-cognito-identity-js";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { setUnauthorizedHandler } from "@/src/lib/api";

export type UserRole = "ADMIN" | "VOLUNTEER" | "SHELTER_MANAGER";

export interface AuthUser {
  userId: string;
  email: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  email: string | null;
  roles: UserRole[];
  idToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<UserRole[]>;
  signup: (email: string, password: string) => Promise<void>;
  confirmSignup: (email: string, code: string) => Promise<void>;
  resendSignupCode: (email: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

let cognitoClient: CognitoAuth | null = null;

function getCognitoClient(): CognitoAuth | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (cognitoClient) {
    return cognitoClient;
  }

  const userPoolId = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID?.trim();
  const clientId = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID?.trim();
  const region = process.env.NEXT_PUBLIC_AWS_REGION?.trim();
  if (!userPoolId || !clientId) {
    return null;
  }

  const isLocalhost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "[::1]";

  cognitoClient = createCognitoAuth({
    userPoolId,
    clientId,
    ...(region ? { region } : {}),
    ...(isLocalhost ? { endpoint: `${window.location.origin}/api/cognito` } : {}),
  });
  return cognitoClient;
}

function extractRoles(payload: Record<string, unknown>): UserRole[] {
  const raw = payload["cognito:groups"];
  const valid: UserRole[] = ["ADMIN", "VOLUNTEER", "SHELTER_MANAGER"];
  if (Array.isArray(raw)) {
    return raw
      .map((item) => String(item).trim())
      .filter((r): r is UserRole => valid.includes(r as UserRole));
  }
  if (typeof raw === "string") {
    return raw
      .replace(/^\[|\]$/g, "")
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((r): r is UserRole => valid.includes(r as UserRole));
  }
  return [];
}

export function getDashboardPathForRoles(roles: UserRole[]): string {
  if (roles.includes("ADMIN")) return "/admin";
  if (roles.includes("VOLUNTEER")) return "/volunteer";
  if (roles.includes("SHELTER_MANAGER")) return "/shelter";
  return "/login";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [roles, setRoles] = useState<UserRole[]>([]);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const syncSession = useCallback(
    async (client: CognitoAuth): Promise<UserRole[]> => {
      const session = await client.fetchAuthSession();
      const rawToken = session.tokens?.idToken?.toString() ?? null;
      if (!rawToken) {
        setIdToken(null);
        setRoles([]);
        setUser(null);
        return [];
      }

      const decoded = decodeJWT(rawToken);
      const payload = decoded.payload as Record<string, unknown>;
      const extractedRoles = extractRoles(payload);

      setIdToken(rawToken);
      setRoles(extractedRoles);
      setUser({
        userId: String(payload.sub ?? ""),
        email: String(payload.email ?? ""),
      });
      return extractedRoles;
    },
    []
  );

  const logout = useCallback(() => {
    const client = getCognitoClient();
    void client?.signOut();
    setUser(null);
    setRoles([]);
    setIdToken(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
      router.replace("/login");
    });
    return () => setUnauthorizedHandler(null);
  }, [logout, router]);

  useEffect(() => {
    const client = getCognitoClient();
    if (!client) {
      setIsLoading(false);
      return;
    }

    syncSession(client)
      .catch(() => {
        setIdToken(null);
        setRoles([]);
        setUser(null);
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [syncSession]);

  const login = useCallback(
    async (email: string, password: string): Promise<UserRole[]> => {
      const client = getCognitoClient();
      if (!client) {
        throw new Error(
          "Cognito environment variables are not configured in apps/web/.env.local"
        );
      }

      const result = await client.signIn({
        username: email.trim(),
        password,
      });

      if (!result.isSignedIn) {
        throw new Error(
          `Sign-in requires additional step: ${result.nextStep.signInStep}`
        );
      }

      return syncSession(client);
    },
    [syncSession]
  );

  const signup = useCallback(async (email: string, password: string) => {
    const client = getCognitoClient();
    if (!client) {
      throw new Error(
        "Cognito environment variables are not configured in apps/web/.env.local"
      );
    }

    await client.signUp({
      username: email.trim(),
      password,
      options: {
        userAttributes: {
          email: email.trim(),
        },
      },
    });
  }, []);

  const confirmSignup = useCallback(async (email: string, code: string) => {
    const client = getCognitoClient();
    if (!client) {
      throw new Error(
        "Cognito environment variables are not configured in apps/web/.env.local"
      );
    }

    await client.confirmSignUp({
      username: email.trim(),
      confirmationCode: code.trim(),
    });
  }, []);

  const resendSignupCode = useCallback(async (email: string) => {
    const client = getCognitoClient();
    if (!client) {
      throw new Error(
        "Cognito environment variables are not configured in apps/web/.env.local"
      );
    }

    await client.resendSignUpCode({
      username: email.trim(),
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      email: user?.email ?? null,
      roles,
      idToken,
      isAuthenticated: Boolean(idToken && user),
      isLoading,
      login,
      signup,
      confirmSignup,
      resendSignupCode,
      logout,
    }),
    [
      user,
      roles,
      idToken,
      isLoading,
      login,
      signup,
      confirmSignup,
      resendSignupCode,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}

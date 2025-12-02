// src/lib/auth/server.ts
import { cookies } from "next/headers";
import type { DecodedIdToken } from "firebase-admin/auth";
import { getAdminAuth } from "@/lib/firebase-admin";
import { SESSION_COOKIE_NAME } from "./constants";

// Represents the authenticated user session.
export type SessionUser = DecodedIdToken & { admin?: boolean };

// Verifies the session cookie and returns the decoded token if valid.
export const verifySessionCookie = async (
  sessionCookie: string
): Promise<SessionUser | null> => {
  try {
    return await getAdminAuth().verifySessionCookie(sessionCookie, true);
  } catch {
    return null;
  }
};

// Retrieves the session cookie from the request.
export const getSessionCookie = async (): Promise<string | undefined> => {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value;
};

export const getCurrentUser = async (): Promise<SessionUser | null> => {
  const cookie = await getSessionCookie();
  if (!cookie) return null;
  return await verifySessionCookie(cookie);
};

export const requireAdminUser = async (): Promise<SessionUser> => {
  const user = await getCurrentUser();
  if (!user || user.admin !== true) {
    throw new Error("Unauthorized");
  }
  return user;
};

const getBearerToken = (request?: Request): string | null => {
  if (!request) return null;
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : null;
};

// Ensures that the request is made by an authenticated user.
export const requireAuthenticatedUser = async (
  request?: Request
): Promise<SessionUser> => {
  // First, try to get the token from the Authorization header.
  const auth = getAdminAuth();
  const bearer = getBearerToken(request);
  if (bearer) {
    try {
      return await auth.verifyIdToken(bearer, true);
    } catch {
      // Fallback to cookie verification
    }
  }
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Unauthorized");
  }
  return user;
};

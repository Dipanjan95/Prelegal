/** A request that failed, with a message for the user. */
export class ApiError extends Error {
  constructor(
    /** The HTTP status, or 0 if there was no answer. */
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const UNREACHABLE = "Prelegal can’t be reached. Check your connection and try again.";

let notifySignedOut = () => {};

/** Calls the listener when a request fails because the user is no longer signed in. */
export function onSignedOut(listener: () => void) {
  notifySignedOut = listener;
}

let pageOwner = "";

/**
 * Says whose page this is. The browser has one session for all its tabs, so someone
 * else can have signed in from another tab. The backend then refuses the requests.
 */
export function setPageOwner(email: string) {
  pageOwner = email;
}

/** Sends a request to the backend, and returns its answer. */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body !== undefined && { "Content-Type": "application/json" }),
      // Headers can't have all the characters that an email can.
      ...(pageOwner && { "X-Prelegal-User": encodeURIComponent(pageOwner) }),
    },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (response?.status === 204) return undefined as T;

  const answer = await response?.json().catch(() => undefined);
  if (response?.ok && answer !== undefined) return answer;
  // A 401 for the sign-in form itself only means that the password was wrong.
  if (response?.status === 401 && !path.startsWith("/auth/")) notifySignedOut();
  const message = typeof answer?.detail === "string" ? answer.detail : UNREACHABLE;
  throw new ApiError(response?.status ?? 0, message);
}

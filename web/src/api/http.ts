// One place that knows how to talk to the API: base URL, JSON, the token, errors.
export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:3000";
const BASE_URL = API_URL;

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

// The auth store sets these. http.ts does not import the store, so it stays easy to test.
let token: string | null = null;
let onUnauthorized: () => void = () => {};

export function setAuthToken(value: string | null) {
  token = value;
}
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

// Nest errors look like { statusCode, message: string | string[], error }
async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (Array.isArray(body.message)) return body.message.join(" ");
    if (typeof body.message === "string") return body.message;
  } catch {
    // not JSON
  }
  return `Request failed: ${res.status} ${res.statusText}`;
}

// Full URL of something the API serves, e.g. an uploaded picture
export function apiUrl(path: string): string {
  return BASE_URL + path;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE_URL + path, {
      ...init,
      headers: {
        // JSON bodies only. For a FormData body (a file upload) the browser
        // sets "multipart/form-data; boundary=..." itself: never set it by hand.
        ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}),
        // Send the token with every request once logged in
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    // fetch only rejects when there is no response at all
    throw new ApiError(0, "Cannot reach the server. Is it running?");
  }
  // A 401 on a request that carried a token means the token expired: log out
  if (res.status === 401 && token) onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// Same-origin account API. Session credentials remain in the server cookie.
export class AuthError extends Error {
  constructor(status, code) {
    super(code);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
  }
}
export function createAuthClient(fetcher = globalThis.fetch.bind(globalThis)) {
  async function request(path, method = "GET", body) {
    const headers = { Accept: "application/json" };
    const options = { method, headers, credentials: "same-origin", cache: "no-store" };
    if (method !== "GET") {
      headers["Content-Type"] = "application/json";
      headers["X-ZB-Request"] = "1";
      options.body = JSON.stringify(body ?? {});
    }
    const response = await fetcher(path, options);
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new AuthError(response.status, data?.error || "request_failed");
    if (!data || typeof data !== "object") throw new AuthError(response.status, "invalid_response");
    return data;
  }
  async function userRequest(path, method, body) {
    const { user } = await request(path, method, body);
    if (!user || typeof user.id !== "string" || typeof user.username !== "string")
      throw new AuthError(200, "invalid_user");
    return user;
  }
  return {
    async me() {
      try { return await userRequest("/api/auth/me"); }
      catch (error) { if (error instanceof AuthError && error.status === 401) return null; throw error; }
    },
    login: (username, password) => userRequest("/api/auth/login", "POST", { username, password }),
    register: (username, email, password) => userRequest("/api/auth/register", "POST", { username, email, password }),
    updateProfile: displayName => userRequest("/api/auth/profile", "PATCH", { displayName }),
    changePassword: (currentPassword, newPassword) => userRequest("/api/auth/password", "POST", { currentPassword, newPassword }),
    logout: () => request("/api/auth/logout", "POST", {}),
    publicProfile: username => userRequest("/api/profile/" + encodeURIComponent(username))
  };
}
export const isDemoMode = (search = globalThis.location.search) =>
  new URLSearchParams(search).get("demo") === "1";

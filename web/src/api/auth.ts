import { request } from "./http";
import type { Credentials, RegisterInput, User } from "../types";

export const authApi = {
  login: (c: Credentials) =>
    request<{ accessToken: string; user: User }>("/auth/login", { method: "POST", body: JSON.stringify(c) }),
  register: (input: RegisterInput) =>
    request<User>("/auth/register", { method: "POST", body: JSON.stringify(input) }),
  me: () => request<User>("/auth/me"),
};

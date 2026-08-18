export interface AuthUser {
  id: string;
  email: string;
  messages: number;
  subscriptionType: "Free" | "Basic" | "Pro" | "Enterprise";
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export async function login(
  email: string,
  password: string,
): Promise<LoginResponse> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    const message =
      body && typeof body === "object" && "message" in body
        ? Array.isArray(body.message)
          ? body.message.join(", ")
          : String(body.message)
        : null;
    throw new Error(message ?? "Login failed");
  }

  return res.json() as Promise<LoginResponse>;
}

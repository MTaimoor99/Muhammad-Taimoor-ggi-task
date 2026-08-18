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

export interface ChatMessage {
  id: string;
  question: string;
  answer: string;
  tokens: number;
  createdAt: string;
}

export interface ChatHistoryResponse {
  remainingMessages: number;
  messages: ChatMessage[];
}

export interface AskQuestionResponse extends ChatMessage {
  remainingMessages: number;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
  }
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

function extractMessage(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("message" in body)) {
    return null;
  }
  const message = (body as { message: unknown }).message;
  return Array.isArray(message) ? message.join(", ") : String(message);
}

function extractCode(body: unknown): string | undefined {
  if (!body || typeof body !== "object" || !("code" in body)) {
    return undefined;
  }
  return String((body as { code: unknown }).code);
}

async function parseResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    throw new ApiError(
      extractMessage(body) ?? "Request failed",
      res.status,
      extractCode(body),
    );
  }
  return res.json() as Promise<T>;
}

export async function login(
  email: string,
  password: string,
): Promise<LoginResponse> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return parseResponse<LoginResponse>(res);
}

export async function getChatHistory(
  token: string,
): Promise<ChatHistoryResponse> {
  const res = await fetch(`${API_URL}/chat`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseResponse<ChatHistoryResponse>(res);
}

export async function askQuestion(
  token: string,
  question: string,
): Promise<AskQuestionResponse> {
  const res = await fetch(`${API_URL}/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ question }),
  });
  return parseResponse<AskQuestionResponse>(res);
}

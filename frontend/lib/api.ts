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
  bundleId: string | null;
}

export type BundleTier = "Basic" | "Pro" | "Enterprise";
export type BillingCycle = "Monthly" | "Yearly";

export interface BundleUsage {
  id: string;
  tier: BundleTier;
  remainingMessages: number | null;
}

export interface ChatHistoryResponse {
  /** Null once any paid bundle is active — free quota is hidden, not just unused. */
  remainingFreeMessages: number | null;
  activeBundles: SubscriptionBundle[];
  messages: ChatMessage[];
}

export interface AskQuestionResponse extends ChatMessage {
  remainingFreeMessages: number | null;
  bundleUsed: BundleUsage | null;
}

export interface TierCatalogEntry {
  maxMessages: number;
  monthlyPrice: number;
  yearlyPrice: number;
}

export type SubscriptionCatalog = Record<BundleTier, TierCatalogEntry>;

export interface SubscriptionBundle {
  id: string;
  tier: BundleTier;
  billingCycle: BillingCycle;
  maxMessages: number;
  usedMessages: number;
  remainingMessages: number | null;
  price: number;
  startDate: string;
  endDate: string;
  renewalDate: string;
  autoRenew: boolean;
  isActive: boolean;
  cancelledAt: string | null;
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

function authorizedFetch(
  path: string,
  token: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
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
  const res = await authorizedFetch("/chat", token);
  return parseResponse<ChatHistoryResponse>(res);
}

export async function askQuestion(
  token: string,
  question: string,
): Promise<AskQuestionResponse> {
  const res = await authorizedFetch("/chat", token, {
    method: "POST",
    body: JSON.stringify({ question }),
  });
  return parseResponse<AskQuestionResponse>(res);
}

export async function getSubscriptionCatalog(
  token: string,
): Promise<SubscriptionCatalog> {
  const res = await authorizedFetch("/subscriptions/catalog", token);
  return parseResponse<SubscriptionCatalog>(res);
}

export async function getSubscriptions(
  token: string,
): Promise<SubscriptionBundle[]> {
  const res = await authorizedFetch("/subscriptions", token);
  return parseResponse<SubscriptionBundle[]>(res);
}

export async function createSubscription(
  token: string,
  tier: BundleTier,
  billingCycle: BillingCycle,
  autoRenew: boolean,
): Promise<SubscriptionBundle> {
  const res = await authorizedFetch("/subscriptions", token, {
    method: "POST",
    body: JSON.stringify({ tier, billingCycle, autoRenew }),
  });
  return parseResponse<SubscriptionBundle>(res);
}

export async function setAutoRenew(
  token: string,
  bundleId: string,
  autoRenew: boolean,
): Promise<SubscriptionBundle> {
  const res = await authorizedFetch(
    `/subscriptions/${bundleId}/auto-renew`,
    token,
    { method: "PATCH", body: JSON.stringify({ autoRenew }) },
  );
  return parseResponse<SubscriptionBundle>(res);
}

export async function cancelSubscription(
  token: string,
  bundleId: string,
): Promise<SubscriptionBundle> {
  const res = await authorizedFetch(`/subscriptions/${bundleId}/cancel`, token, {
    method: "POST",
  });
  return parseResponse<SubscriptionBundle>(res);
}

const defaultApiUrl = import.meta.env.DEV ? 'http://localhost:30087' : 'https://relay.doublesubs.com';

export const apiUrl = (import.meta.env.VITE_RELAY_API_URL || defaultApiUrl).replace(/\/$/, '');

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function mediaUrl(id: string, revision?: string | null) {
  return `${apiUrl}/media/${encodeURIComponent(id)}?v=${encodeURIComponent(revision ?? id)}`;
}

export async function request<T>(path: string, token: string, method = 'GET', body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const url = `${apiUrl}/studio/${path}`;
  const response = await fetch(url, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && !form ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch((error: unknown) => {
    if (!(error instanceof SyntaxError)) throw error;
    throw new ApiError(response.status, `Expected JSON from ${url} (HTTP ${response.status}). Check the Relay API address.`);
  });
  if (!response.ok) throw new ApiError(response.status, data?.message ?? 'Relay Studio request failed');
  return data as T;
}

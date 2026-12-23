import type { ApiError, TimelineResponse } from "fedivan-shared";

async function request<T = void>(method: string, path: string, body?: object): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body && { "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const failure: Partial<ApiError> = await response.json().catch(() => ({}));
    throw new Error(failure.error ?? "The Fedivan API is not responding. Is the backend running?");
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const getTimeline = () => request<TimelineResponse>("GET", "/timeline");

export const connectBluesky = (identifier: string, appPassword: string) =>
  request("POST", "/auth/bluesky", { identifier, appPassword });
export const disconnectBluesky = () => request("DELETE", "/auth/bluesky");

export const startMastodonOAuth = (instanceUrl: string) =>
  request<{ authorizeUrl: string }>("POST", "/auth/mastodon/start", { instanceUrl });
export const disconnectMastodon = () => request("DELETE", "/auth/mastodon");

export const saveXList = (listUrl: string) => request("PUT", "/auth/x", { listUrl });
export const removeXList = () => request("DELETE", "/auth/x");

import type { ApiError, PlatformStatuses, TimelineResponse } from "fedivan-shared";

async function request<T = unknown>(method: string, path: string, body?: object): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body && { "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const failure: Partial<ApiError> = await response.json().catch(() => ({}));
    throw new Error(failure.error ?? "The Fedivan API is not responding. Is the backend running?");
  }
  return response.json();
}

export const getTimeline = () => request<TimelineResponse>("GET", "/timeline");
export const fetchStatus = () => request<PlatformStatuses>("GET", "/status");

export const connectBluesky = (identifier: string, appPassword: string) =>
  request("POST", "/auth/bluesky", { identifier, appPassword });
export const disconnectBluesky = () => request("DELETE", "/auth/bluesky");

export const startMastodonOAuth = (instanceUrl: string) =>
  request<{ authorizeUrl: string }>("POST", "/auth/mastodon/start", { instanceUrl });
export const disconnectMastodon = () => request("DELETE", "/auth/mastodon");

export const configureXList = (listUrl: string) => request("POST", "/auth/x", { listUrl });
export const disconnectX = () => request("DELETE", "/auth/x");

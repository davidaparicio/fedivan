const TIMEOUT_MS = 15_000;

/** An error whose message is safe and useful to show in the UI. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A platform answered with an error status. */
export class UpstreamError extends Error {
  constructor(
    readonly status: number,
    /** Machine-readable `error` field of the response, if there was one. */
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

interface RequestOptions {
  method?: "GET" | "POST";
  token?: string;
  body?: object;
}

/** Calls a platform API and returns its JSON body (undefined if it is empty). */
export async function requestJson<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { host } = new URL(url);
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.body) headers["content-type"] = "application/json";

  let status: number;
  let text: string;
  try {
    const response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body && JSON.stringify(options.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    const timedOut = (error as Error).name === "TimeoutError";
    throw new HttpError(502, timedOut ? `${host} took too long to answer` : `Could not reach ${host}`);
  }

  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    if (status < 400) throw new HttpError(502, `${host} did not answer with JSON`);
  }

  if (status >= 400) {
    const { error } = (data ?? {}) as { error?: unknown };
    throw new UpstreamError(
      status,
      typeof error === "string" ? error : undefined,
      status === 429 ? `${host} is rate limiting requests, try again later` : `${host} answered with HTTP ${status}`,
    );
  }
  return data as T;
}

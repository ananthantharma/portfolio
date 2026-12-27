/** The server answered, and it was a no. */
export class Refused extends Error {
  constructor(
    readonly status: number,
    message?: unknown,
  ) {
    super(typeof message === 'string' && message ? message : `The server didn’t manage that (${status}). Try again.`);
  }
}

interface Options {
  /** Gives up after this many milliseconds */
  patience?: number;
  signal?: AbortSignal;
}

/** Every route of the site answers `{success, data}` or `{success: false, error}`. */
async function ask<T>(method: string, url: string, body?: unknown, {patience, signal}: Options = {}): Promise<T> {
  const late = new AbortController();
  const timer = patience ? setTimeout(() => late.abort(), patience) : undefined;
  try {
    const res = await fetch(url, {
      ...(body !== undefined && {body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}}),
      method,
      signal: signal || late.signal,
    });
    const text = await res.text();
    if (res.ok && !text) return undefined as T;
    let answer: {data?: T; error?: unknown; success?: boolean} | null = null;
    try {
      answer = JSON.parse(text);
    } catch {
      // Not one of the site's own answers
    }
    if (!res.ok || !answer || answer.success === false) throw new Refused(res.status, answer?.error);
    return answer.data as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Asks the site's own server, and gives back what it has. Without a connection it fails with a TypeError, when stopped with an AbortError. */
export const server = {
  get: <T>(url: string, options?: Options) => ask<T>('GET', url, undefined, options),
  patch: <T>(url: string, body: unknown, options?: Options) => ask<T>('PATCH', url, body, options),
  post: <T>(url: string, body: unknown, options?: Options) => ask<T>('POST', url, body, options),
  put: <T>(url: string, body: unknown, options?: Options) => ask<T>('PUT', url, body, options),
  remove: <T>(url: string, options?: Options) => ask<T>('DELETE', url, undefined, options),
};

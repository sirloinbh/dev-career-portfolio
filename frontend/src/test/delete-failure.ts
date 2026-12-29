import { vi } from 'vitest';

/** Makes every DELETE of the stubbed fetch answer with this error; the other requests go to the fake API. */
export function failDeletes(status: number, error: string) {
  const api = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'DELETE'
        ? Promise.resolve(Response.json({ error }, { status }))
        : api(input, init),
    ),
  );
}

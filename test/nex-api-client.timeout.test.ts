import { afterEach, describe, expect, it, vi } from 'vitest';
import { NexApiClient } from '../src/transport/nex-api-client.js';

describe('NexApiClient per-request timeoutMs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('extends request deadline when timeoutMs exceeds default timeout and aborts with TimeoutError', async () => {
    let seenDeadline = 0;
    let seenSignal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        seenDeadline = Number(headers.get('X-Nex-Request-Deadline'));
        seenSignal = init?.signal ?? undefined;
        return new Response(JSON.stringify({ code: 0, msg: 'ok', data: { ok: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );

    const client = new NexApiClient({
      apiHost: 'http://127.0.0.1:45536',
      apiKey: 'test-key',
      timeout: 30_000
    });
    const before = Date.now();
    const res = await client.request('/test', { method: 'POST', timeoutMs: 90_000 });
    expect(res.code).toBe(0);
    expect(seenDeadline - before).toBeGreaterThanOrEqual(89_000);
    expect(seenSignal?.aborted).toBe(false);
  });

  it('aborts with descriptive TimeoutError when request exceeds timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), {
            once: true
          });
        });
      })
    );

    const client = new NexApiClient({
      apiHost: 'http://127.0.0.1:45536',
      apiKey: 'test-key',
      timeout: 50
    });
    const pending = client.request('/slow', { method: 'GET' });
    const expectation = expect(pending).rejects.toThrow(/timed out after 50ms/i);
    await vi.advanceTimersByTimeAsync(60);
    await expectation;
  });
});

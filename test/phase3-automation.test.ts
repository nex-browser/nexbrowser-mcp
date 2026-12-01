import { describe, expect, it, vi } from 'vitest';
import { createBrowserAutomationTools, type NexApiClient } from '../src/index.js';

describe('Phase 3 browser automation efficiency & diagnostics', () => {
  it('skips intermediate snapshots in nex_browser_fill_form and reports partial progress on failure', async () => {
    const calls: Array<{ body: Record<string, any> }> = [];
    const request = vi.fn(async (_path: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      calls.push({ body });
      if (calls.length === 2) {
        return { code: 'TARGET_NOT_FOUND', msg: 'Input #email missing', data: null };
      }
      return { code: 0, msg: 'ok', data: { snapshot: 'refs' } };
    });
    const client = {
      getActiveSessionId: () => 'sess-1',
      request
    } as unknown as NexApiClient;

    const fillForm = createBrowserAutomationTools(client).find(
      (t) => t.name === 'nex_browser_fill_form'
    )!;
    const res = await fillForm.execute({
      fields: [
        { target: '#name', value: 'Alice' },
        { target: '#email', value: 'alice@example.com' },
        { target: '#phone', value: '123' }
      ]
    });

    expect(calls[0]!.body.params.snapshot).toBe('none');
    expect(calls[1]!.body.params.snapshot).toBe('none');
    expect(res.isError).toBe(true);
    expect((res.content[0] as { text: string }).text).toContain('Failed at field #2 (#email)');
    expect((res.content[0] as { text: string }).text).toContain('1/3');
  });

  it('forwards waitUntil on navigate and state/loadState/snapshot on wait_for', async () => {
    const bodies: Array<Record<string, any>> = [];
    const request = vi.fn(async (_path: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')));
      return { code: 0, msg: 'ok', data: { waited: true } };
    });
    const client = {
      getActiveSessionId: () => 'sess-1',
      request
    } as unknown as NexApiClient;

    const tools = createBrowserAutomationTools(client);
    const nav = tools.find((t) => t.name === 'nex_browser_navigate')!;
    const waitFor = tools.find((t) => t.name === 'nex_browser_wait_for')!;

    await nav.execute({ url: 'https://example.com', waitUntil: 'networkidle', snapshot: 'full' });
    await waitFor.execute({
      target: '.spinner',
      state: 'hidden',
      timeout: 10_000,
      snapshot: 'none'
    });

    expect(bodies[0]!.params).toMatchObject({
      url: 'https://example.com',
      waitUntil: 'networkidle',
      snapshot: 'full'
    });
    expect(bodies[1]!.params).toMatchObject({
      target: '.spinner',
      state: 'hidden',
      timeout: 10_000,
      snapshot: 'none'
    });
  });
});

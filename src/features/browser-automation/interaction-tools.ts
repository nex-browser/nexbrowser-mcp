import { z } from 'zod';
import { defineTool, type McpToolSpec } from '../../shared/define-tool.js';
import {
  apiErrorResult,
  errorResult,
  invalidArguments,
  successResult
} from '../../shared/tool-result.js';
import type { McpToolResult } from '../../shared/types.js';
import { accountFillRoute, actionsRoute } from '../../transport/routes.js';
import { PAGE_CAPTCHA_POINTER } from '../captcha/routing-guidance.js';
import { callAction, sessionId } from './common.js';
import { automationSchema, SNAPSHOT_MODE_PROPERTY, TARGET_PROPERTY } from './schema.js';

// Navigation specs are declared once and inserted in the public registration order. 导航规格集中声明，并按公开注册顺序插入。
const RELOAD = defineTool({
  name: 'nex_browser_reload',
  description:
    'Reload the page. Ask the user before reloading a filled form. ' + PAGE_CAPTCHA_POINTER,
  inputSchema: automationSchema({
    waitUntil: z.enum(['domcontentloaded', 'load', 'networkidle', 'commit']).optional(),
    snapshot: SNAPSHOT_MODE_PROPERTY
  }),
  execute: (args, ctx) =>
    callAction(
      ctx,
      args,
      'reload',
      args.waitUntil ? { waitUntil: args.waitUntil } : {},
      'Page reloaded.'
    )
});

const GO_BACK = defineTool({
  name: 'nex_browser_go_back',
  description: 'Go back one entry in the page history.',
  inputSchema: automationSchema(),
  execute: (args, ctx) => callAction(ctx, args, 'goBack', {}, 'Navigated back.')
});

const GO_FORWARD = defineTool({
  name: 'nex_browser_go_forward',
  description: 'Go forward one entry in the page history.',
  inputSchema: automationSchema(),
  execute: (args, ctx) => callAction(ctx, args, 'goForward', {}, 'Navigated forward.')
});

/**
 * Navigation, element, keyboard, drag, scroll, wait, and viewport specs.
 * 导航、元素、键盘、拖拽、滚动、等待与视口规格。
 */
export const INTERACTION_TOOL_SPECS: readonly McpToolSpec[] = [
  defineTool({
    name: 'nex_browser_navigate',
    description:
      'Navigate the selected page and return its refreshed accessibility snapshot. ' +
      PAGE_CAPTCHA_POINTER,
    inputSchema: automationSchema({
      url: z.string(),
      waitUntil: z.enum(['domcontentloaded', 'load', 'networkidle', 'commit']).optional(),
      snapshot: SNAPSHOT_MODE_PROPERTY
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'navigate',
        { url: args.url, ...(args.waitUntil ? { waitUntil: args.waitUntil } : {}) },
        'Page navigated.'
      )
  }),
  RELOAD,
  GO_BACK,
  GO_FORWARD,
  defineTool({
    name: 'nex_browser_click',
    description:
      'Click or double-click an element from the latest snapshot or a CSS selector. ' +
      PAGE_CAPTCHA_POINTER,
    inputSchema: automationSchema({
      target: TARGET_PROPERTY,
      doubleClick: z.boolean().optional(),
      button: z.enum(['left', 'right', 'middle']).optional(),
      snapshot: SNAPSHOT_MODE_PROPERTY
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        args.doubleClick ? 'doubleClick' : 'click',
        { target: args.target, button: args.button },
        'Element clicked.'
      )
  }),
  defineTool({
    name: 'nex_browser_mouse_click_xy',
    description:
      'Click at x/y in viewport CSS pixels, including canvas, iframes and extension overlays injected into the page (not native toolbar popups). Take coordinates from a fresh screenshot: divide image pixels by pixelsPerCssPixel, then add the returned origin. ' +
      PAGE_CAPTCHA_POINTER,
    inputSchema: automationSchema({
      x: z.number().min(0),
      y: z.number().min(0),
      button: z.enum(['left', 'right', 'middle']).optional(),
      clickCount: z.number().int().min(1).max(2).optional(),
      delay: z.number().min(0).max(5_000).optional()
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'click',
        {
          x: args.x,
          y: args.y,
          button: args.button,
          clickCount: args.clickCount,
          delay: args.delay
        },
        'Viewport position clicked.'
      )
  }),
  defineTool({
    name: 'nex_browser_hover',
    description: 'Hover over an element.',
    inputSchema: automationSchema({ target: TARGET_PROPERTY }),
    execute: (args, ctx) =>
      callAction(ctx, args, 'hover', { target: args.target }, 'Element hovered.')
  }),
  defineTool({
    name: 'nex_browser_type',
    description: 'Type text into an element using sequential key events.',
    inputSchema: automationSchema({
      target: TARGET_PROPERTY,
      text: z.string(),
      delay: z.number().min(0).optional()
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'type',
        { target: args.target, text: args.text, delay: args.delay },
        'Text typed.'
      )
  }),
  defineTool({
    name: 'nex_browser_fill_form',
    description: 'Fill one or more form controls in order.',
    inputSchema: automationSchema({
      fields: z
        .array(
          z.object({ target: TARGET_PROPERTY, value: z.union([z.string(), z.number()]) }).strict()
        )
        .min(1)
    }),
    execute: async (args, ctx) => {
      if (!Array.isArray(args.fields) || !args.fields.length)
        return invalidArguments('fields is required');
      // Fields fill sequentially; skip intermediate snapshots to avoid N-1 wasted DOM captures, and report partial progress on failure.
      let result: McpToolResult = invalidArguments('fields is required');
      for (let i = 0; i < args.fields.length; i++) {
        const field = args.fields[i]!;
        const isLast = i === args.fields.length - 1;
        result = await callAction(
          ctx,
          args,
          'fill',
          {
            target: field.target,
            value: String(field.value ?? ''),
            ...(!isLast ? { snapshot: 'none' } : {})
          },
          'Form field filled.'
        );
        if (result.isError) {
          const firstText = result.content[0];
          const prefix = `Failed at field #${i + 1} (${field.target}) after filling ${i}/${args.fields.length} field(s).`;
          return {
            ...result,
            content:
              firstText && firstText.type === 'text'
                ? [
                    { ...firstText, text: `${prefix} ${firstText.text}` },
                    ...result.content.slice(1)
                  ]
                : [{ type: 'text', text: prefix }, ...result.content]
          };
        }
      }
      return result;
    }
  }),
  defineTool({
    name: 'nex_browser_fill_account',
    description:
      'Ask the NexBrowser vault plugin to autofill the current login page with a stored credential. Call nex_browser_accounts first and pass only an accountId returned for this open window; the plugin chooses the visible fields and keeps passwords and 2FA secrets outside MCP. Call again after each navigation in a multi-step sign-in. This tool never submits the form.',
    inputSchema: automationSchema({
      accountId: z
        .union([z.string(), z.number()])
        .describe('Vault credential to use; optional when the open window has exactly one')
        .optional()
    }),
    execute: async (args, ctx) => {
      const response = await ctx.api.request<any>(accountFillRoute(sessionId(args, ctx.sessions)), {
        method: 'POST',
        body: JSON.stringify({
          ...(args.pageId ? { pageId: String(args.pageId) } : {}),
          ...(args.accountId === undefined ? {} : { accountId: String(args.accountId) })
        })
      });
      if (response.code !== 0) return apiErrorResult('Failed to fill account', response);
      const data = response.data || {};
      const filled = Array.isArray(data.filled) ? data.filled : [];
      return successResult(
        [
          `Filled ${filled.join(', ') || 'nothing'} for account ${data.accountId ?? 'Unknown'} (${data.platformName || 'Unknown platform'}, ${data.username || 'N/A'}).`,
          'The form was not submitted.'
        ].join('\n'),
        data
      );
    }
  }),
  defineTool({
    name: 'nex_browser_fill_credentials',
    description:
      'Fill literal login credentials that the user explicitly supplied in the current request into visible fields. Prefer nex_browser_fill_account when a stored vault credential is available, because literal values cross the model and MCP request boundary. Never store or repeat these values. This tool never submits the form.',
    inputSchema: automationSchema({
      usernameTarget: TARGET_PROPERTY.optional(),
      username: z.string().optional(),
      passwordTarget: TARGET_PROPERTY.optional(),
      password: z.string().optional(),
      totpTarget: TARGET_PROPERTY.optional(),
      totpCode: z.string().optional()
    }),
    execute: async (args, ctx) => {
      const credentialFields = [
        { target: args.usernameTarget, value: args.username, label: 'username' },
        { target: args.passwordTarget, value: args.password, label: 'password' },
        { target: args.totpTarget, value: args.totpCode, label: '2FA code' }
      ];
      const mismatchedField = credentialFields.find(
        (field) => (field.target !== undefined) !== (field.value !== undefined)
      );
      if (mismatchedField)
        return invalidArguments(
          `${mismatchedField.label} target and value must be provided together`
        );
      const fields = credentialFields.filter(
        (field): field is { target: string; value: string; label: string } =>
          field.target !== undefined && field.value !== undefined
      );
      if (!fields.length)
        return invalidArguments('At least one credential target and value pair is required');

      const resolvedSessionId = sessionId(args, ctx.sessions);
      const filled: string[] = [];
      for (const field of fields) {
        const response = await ctx.api.request<any>(actionsRoute(resolvedSessionId), {
          method: 'POST',
          body: JSON.stringify({
            action: 'fill',
            ...(args.pageId ? { pageId: String(args.pageId) } : {}),
            params: { target: field.target, value: field.value, snapshot: 'none' }
          })
        });
        if (response.code !== 0)
          return errorResult(`Failed to fill ${field.label}.`, {
            code: response.code,
            field: field.label
          });
        filled.push(field.label);
      }
      return successResult(`Filled ${filled.join(', ')}.\nThe form was not submitted.`, {
        filled,
        submitted: false
      });
    }
  }),
  defineTool({
    name: 'nex_browser_select_option',
    description: 'Select one or more values in a select control.',
    inputSchema: automationSchema({
      target: TARGET_PROPERTY,
      values: z.array(z.string()).min(1)
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'selectOption',
        { target: args.target, values: args.values },
        'Option selected.'
      )
  }),
  ...(['check', 'uncheck'] as const).map((action) =>
    defineTool({
      name: `nex_browser_${action}`,
      description: `${action === 'check' ? 'Check' : 'Uncheck'} a checkbox or radio control.`,
      inputSchema: automationSchema({ target: TARGET_PROPERTY }),
      execute: (args, ctx) =>
        callAction(ctx, args, action, { target: args.target }, `Element ${action}ed.`)
    })
  ),
  defineTool({
    name: 'nex_browser_press_key',
    description: 'Press a key on the selected page or focused element.',
    inputSchema: automationSchema({ target: TARGET_PROPERTY.optional(), key: z.string() }),
    execute: (args, ctx) =>
      callAction(ctx, args, 'press', { target: args.target, key: args.key }, 'Key pressed.')
  }),
  defineTool({
    name: 'nex_browser_key_down',
    description: 'Hold a keyboard key down until nex_browser_key_up is called.',
    inputSchema: automationSchema({ key: z.string() }),
    execute: (args, ctx) => callAction(ctx, args, 'keyDown', { key: args.key }, 'Key held down.')
  }),
  defineTool({
    name: 'nex_browser_key_up',
    description: 'Release a keyboard key held by nex_browser_key_down.',
    inputSchema: automationSchema({ key: z.string() }),
    execute: (args, ctx) => callAction(ctx, args, 'keyUp', { key: args.key }, 'Key released.')
  }),
  defineTool({
    name: 'nex_browser_drag',
    description: 'Drag one snapshot ref or selector to another. ' + PAGE_CAPTCHA_POINTER,
    inputSchema: automationSchema({
      startTarget: TARGET_PROPERTY,
      endTarget: TARGET_PROPERTY
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'drag',
        { startTarget: args.startTarget, endTarget: args.endTarget },
        'Element dragged.'
      )
  }),
  defineTool({
    name: 'nex_browser_scroll',
    description: 'Scroll the page, optionally bringing a target into view first.',
    inputSchema: automationSchema({
      target: TARGET_PROPERTY.optional(),
      deltaX: z.number().optional(),
      deltaY: z.number().optional()
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'scroll',
        { target: args.target, deltaX: args.deltaX, deltaY: args.deltaY },
        'Page scrolled.'
      )
  }),
  defineTool({
    name: 'nex_browser_wait_for',
    description: 'Wait for a target, text, page load state, or a bounded duration.',
    inputSchema: automationSchema({
      target: TARGET_PROPERTY.optional(),
      text: z.string().optional(),
      state: z.enum(['visible', 'hidden', 'detached']).optional(),
      loadState: z.enum(['domcontentloaded', 'load', 'networkidle']).optional(),
      time: z.number().min(0).max(120_000).optional(),
      timeout: z.number().min(1).max(120_000).optional(),
      snapshot: SNAPSHOT_MODE_PROPERTY
    }),
    execute: (args, ctx) => {
      const requestedWaitMs = Math.max(args.time ?? 0, args.timeout ?? 0);
      return callAction(
        ctx,
        args,
        'wait',
        {
          target: args.target,
          text: args.text,
          state: args.state,
          loadState: args.loadState,
          time: args.time,
          timeout: args.timeout
        },
        'Wait completed.',
        requestedWaitMs > 0 ? requestedWaitMs + 15_000 : undefined
      );
    }
  }),
  defineTool({
    name: 'nex_browser_resize',
    description: 'Resize the active page viewport.',
    inputSchema: automationSchema({
      width: z.number().min(1).max(10_000),
      height: z.number().min(1).max(10_000)
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'resize',
        { width: args.width, height: args.height },
        'Viewport resized.'
      )
  })
];

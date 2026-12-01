import { z } from 'zod';
import { defineTool, type McpToolSpec } from '../../shared/define-tool.js';
import { PAGE_CAPTCHA_POINTER } from '../captcha/routing-guidance.js';
import { callAction } from './common.js';
import { automationSchema, TARGET_PROPERTY } from './schema.js';

// Page-code execution remains a distinct permission-gated tool. 页面代码执行是独立的权限受控工具。
const RUN_CODE = defineTool({
  name: 'nex_browser_run_code',
  description:
    'Run page JavaScript when the separate runCode permission is enabled. ' + PAGE_CAPTCHA_POINTER,
  inputSchema: automationSchema({ code: z.string() }),
  execute: (args, ctx) => callAction(ctx, args, 'runCode', { code: args.code }, 'Code result.')
});

/**
 * Snapshot, page reading, buffered event, dialog, and permission-gated script specs.
 * 快照、页面读取、事件缓冲、对话框及权限受控脚本规格。
 */
export const INSPECTION_TOOL_SPECS: readonly McpToolSpec[] = [
  defineTool({
    name: 'nex_browser_snapshot',
    description:
      'Capture an accessibility/ARIA snapshot with short-lived actionable refs. ' +
      PAGE_CAPTCHA_POINTER,
    annotations: { readOnlyHint: true },
    inputSchema: automationSchema({
      target: TARGET_PROPERTY.optional(),
      depth: z.number().min(1).max(100).optional(),
      boxes: z.boolean().optional()
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'snapshot',
        { target: args.target, depth: args.depth, boxes: args.boxes },
        'Page snapshot.'
      )
  }),
  ...(
    [
      ['nex_browser_page_title', 'title', 'Page title.', 'Read the page title.'],
      ['nex_browser_page_url', 'url', 'Page URL.', 'Read the current page URL.']
    ] as const
  ).map(([name, action, label, description]) =>
    defineTool({
      name,
      description,
      annotations: { readOnlyHint: true },
      inputSchema: automationSchema(),
      execute: (args, ctx) => callAction(ctx, args, action, {}, label)
    })
  ),
  defineTool({
    name: 'nex_browser_get_text',
    description: 'Read visible text from the page or one target. ' + PAGE_CAPTCHA_POINTER,
    annotations: { readOnlyHint: true },
    inputSchema: automationSchema({ target: TARGET_PROPERTY.optional() }),
    execute: (args, ctx) => callAction(ctx, args, 'text', { target: args.target }, 'Page text.')
  }),
  // The two buffer readers below omit readOnlyHint because clear=true empties the session buffer. 下方两个缓冲读取工具未标 readOnlyHint，因为 clear=true 会清空会话缓冲。
  defineTool({
    name: 'nex_browser_console_messages',
    description: 'Read console messages buffered by this automation session.',
    inputSchema: automationSchema({
      clear: z.boolean().optional(),
      limit: z.number().int().min(1).max(500).optional(),
      level: z.enum(['log', 'info', 'warn', 'error', 'debug']).optional()
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'consoleMessages',
        { clear: args.clear, limit: args.limit, level: args.level },
        'Console messages.'
      )
  }),
  defineTool({
    name: 'nex_browser_network_requests',
    description: 'Read network requests buffered by this automation session.',
    inputSchema: automationSchema({
      clear: z.boolean().optional(),
      limit: z.number().int().min(1).max(500).optional(),
      urlPattern: z.string().max(500).optional(),
      includeBody: z.boolean().optional()
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'networkRequests',
        {
          clear: args.clear,
          limit: args.limit,
          urlPattern: args.urlPattern,
          includeBody: args.includeBody
        },
        'Network requests.'
      )
  }),
  defineTool({
    name: 'nex_browser_network_request',
    description: 'Read one buffered network request by its 1-based index.',
    annotations: { readOnlyHint: true },
    inputSchema: automationSchema({ index: z.number().min(1) }),
    // Reuses the networkRequests action; index selects a single buffered entry without clearing. 复用 networkRequests 动作；index 选取单条缓冲记录且不清空。
    execute: (args, ctx) =>
      callAction(ctx, args, 'networkRequests', { index: args.index }, 'Network request.')
  }),
  defineTool({
    name: 'nex_browser_handle_dialog',
    description: 'List pending dialogs or accept/dismiss one dialog.',
    inputSchema: automationSchema({
      id: z.number().min(1).optional(),
      accept: z.boolean().optional(),
      dismiss: z.boolean().optional(),
      promptText: z.string().optional()
    }),
    execute: (args, ctx) =>
      callAction(
        ctx,
        args,
        'dialogs',
        { id: args.id, accept: args.accept, dismiss: args.dismiss, promptText: args.promptText },
        'Dialog state.'
      )
  }),
  defineTool({
    name: 'nex_browser_evaluate',
    description:
      'Evaluate JavaScript when the dedicated evaluate permission is enabled. ' +
      PAGE_CAPTCHA_POINTER,
    inputSchema: automationSchema({ expression: z.string() }),
    execute: (args, ctx) =>
      callAction(ctx, args, 'evaluate', { expression: args.expression }, 'Evaluation result.')
  }),
  RUN_CODE
];

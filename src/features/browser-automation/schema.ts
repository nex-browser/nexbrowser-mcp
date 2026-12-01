import { z } from 'zod';

/**
 * Shared zod vocabulary for automation tools; the only place these field
 * definitions may live.
 * 自动化工具共享的 zod 词汇；这些字段定义唯一允许存在的位置。
 */
export const SESSION_PROPERTIES = {
  sessionId: z.string().describe('Defaults to the active session').optional(),
  pageId: z.string().describe('Defaults to the active page').optional()
};

/**
 * Optional post-action snapshot override for tools that return a refreshed DOM snapshot.
 * 返回刷新后 DOM 快照的动作工具可选的快照模式覆盖参数。
 */
export const SNAPSHOT_MODE_PROPERTY = z
  .enum(['none', 'refs', 'full'])
  .describe(
    'Override post-action snapshot mode (none skips capture, refs returns interactive refs, full includes ARIA tree)'
  )
  .optional();

/**
 * Shared locator field: a snapshot ref or unique CSS selector, resolved server-side.
 * 共享定位字段：快照 ref 或唯一 CSS 选择器，由服务端解析。
 */
export const TARGET_PROPERTY = z.string().describe('Snapshot ref (e12) or unique CSS selector');

/**
 * Builds the strict input schema every automation tool must use: the shared
 * session and page fields plus the tool-specific shape; unknown keys are rejected.
 * 构建所有自动化工具必须使用的严格输入 schema：
 * 共享会话与页面字段加上工具特有字段；未知键会被拒绝。
 */
export function automationSchema<T extends z.ZodRawShape>(shape: T = {} as T) {
  return z.object({ ...SESSION_PROPERTIES, ...shape }).strict();
}

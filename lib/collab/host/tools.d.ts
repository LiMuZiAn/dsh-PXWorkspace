/**
 * 模型侧的工具面：会话里能直接配置门禁、登记与裁决审批。
 *
 * 与 HTTP 面共用 service.ts 的实现。注意 configure / decide 属于「所有者保留操作」，
 * 共享成员调用会被自己的门禁挡掉（见 policy.ts 的 OWNER_RESERVED_TOOLS）——这是有意的闭环。
 */
import type { ToolsService, Disposer } from './types.js';
export declare function registerTools(tools: ToolsService): Disposer;

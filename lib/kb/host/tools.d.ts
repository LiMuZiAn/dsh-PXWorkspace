/**
 * 模型侧工具：kb_index / kb_consult / kb_add / kb_design / kb_create。
 *
 * 读→写纪律：先 kb_index 看分区，再 kb_consult 取条目；kb_design 只出草案，
 * 用户确认后才 kb_create。共享库（permissions=shared）的创建会被协同层门禁拦下，
 * 由 owner 在审批面板批准后重试同参数生效。
 */
import type { Disposer, ToolsService } from './types.js';
export declare function registerTools(tools: ToolsService): Disposer;

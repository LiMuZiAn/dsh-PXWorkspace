/**
 * dsh-suite-collab — Host 半（权限门禁 + 审批流）
 *
 * 三块职责：
 *   1. 门禁：在工具分发层注册 ToolGuard，按「角色 × 目标范围 × 动作」判定，越权写直接拒绝
 *   2. 审批：共享资产创建被拦下时自动登记「待审批草稿」，所有者批准后同一调用重试即放行
 *   3. 观测：/api/dsh-suite-collab/* 给浏览器半的审批看板读写
 */
import { SUITE_NAMESPACE } from './generated/namespace.js';
import type { DshContext, PluginConfig } from './host/types.js';
export declare const name: "dsh-suite-collab";
/** 硬依赖留空；用 apply 内的 ctx.inject 软注入，某个服务缺席时只丢对应能力，不拖垮 entry。 */
export declare const inject: string[];
export declare const Config: unknown;
export declare function apply(ctx: DshContext, config: PluginConfig): void;
export { SUITE_NAMESPACE };

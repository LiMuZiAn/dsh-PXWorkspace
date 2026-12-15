/**
 * dsh-suite-workflow — Host 半
 *
 * 提供：workflow_design（只出草案）/ workflow_create（注册）/ workflow_list /
 * workflow_start / workflow_advance / workflow_abort / workflow_status，
 * 以及给看板和对话状态条用的 HTTP 面。
 *
 * 注册表与运行状态落在 $DSH_HOME/dsh-suite/workflow-state.json（原子写）。
 * 共享流程的注册会被协同层门禁拦下，owner 批准后重试同参数生效。
 */
import { SUITE_NAMESPACE } from './generated/namespace.js';
import type { DshContext, PluginConfig } from './host/types.js';
export declare const name: "dsh-suite-workflow";
export declare const inject: string[];
export declare const Config: unknown;
export declare function apply(ctx: DshContext, config: PluginConfig): void;
export { SUITE_NAMESPACE };

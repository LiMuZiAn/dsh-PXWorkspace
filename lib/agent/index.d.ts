/**
 * dsh-suite-agent — Host 半
 *
 * 提供：suite_agent_design（校验）/ suite_agent_create（生成可安装 bundle）/
 * suite_agent_list / suite_agent_catalog / suite_agent_remove，以及面板用的 HTTP 面。
 *
 * 产物形态：$DSH_HOME/dsh-suite/agent-bundles/<id>/{package.json,cordis.patch.yml}，
 * patch 里 insert 一条 `@deepseek-ai/dsh-agent-preset` 声明。安装交给 plugin_manager，
 * 本插件不自己跑包管理、不改 profile。
 */
import { SUITE_NAMESPACE } from './generated/namespace.js';
import type { DshContext, PluginConfig } from './host/types.js';
export declare const name: "dsh-suite-agent";
export declare const inject: string[];
export declare const Config: unknown;
export declare function apply(ctx: DshContext, config: PluginConfig): void;
export { SUITE_NAMESPACE };

/**
 * dsh-suite-kb — Host 半
 *
 * 提供：知识库索引/咨询/入库工具（kb_index / kb_consult / kb_add）、
 * 结构设计与建库（kb_design / kb_create），以及给看板用的 HTTP 面。
 *
 * 库实体是磁盘上的 markdown 目录（人可读、可 git），配置落在
 * $DSH_HOME/dsh-suite/kb-config.json。共享库的写入受协同层门禁约束。
 */
import { SUITE_NAMESPACE } from './generated/namespace.js';
import type { DshContext, PluginConfig } from './host/types.js';
export declare const name: "dsh-suite-kb";
export declare const inject: string[];
export declare const Config: unknown;
export declare function apply(ctx: DshContext, config: PluginConfig): void;
export { SUITE_NAMESPACE };

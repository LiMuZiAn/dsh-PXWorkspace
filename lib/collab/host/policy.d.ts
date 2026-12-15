import type { ToolExecution } from './types.js';
import type { CollabState } from './store.js';
export type Role = 'owner' | 'member' | 'unconfigured';
/** 写类工具：参数里带目标路径，必须落在授权范围内。 */
export declare const WRITE_TOOLS: Set<string>;
/** 自由命令类工具：命令文本里若出现授权范围外的绝对路径，一并拒绝。 */
export declare const FREE_FORM_TOOLS: Set<string>;
/**
 * 共享资产创建：共享成员只能先建「待审批草稿」。
 * 名字必须跟各插件实际注册的一致——`agent_create` 是宿主内置工具，我们自己的是 `suite_agent_create`。
 */
export declare const SHARED_CREATE_TOOLS: Set<string>;
/** 改知识库内容的工具：库被标成 shared 时，这些都要走审批。 */
export declare const KB_WRITE_TOOLS: Set<string>;
/**
 * 设计阶段工具：只出草案、不写盘，所以带共享标记也不拦。
 * 拦在这里没有意义（草稿不落盘），真正的关口是紧随其后的 create。
 */
export declare const DESIGN_ONLY_TOOLS: Set<string>;
/**
 * 智能体预设的「改写」类工具：目标预设已经是共享资产时，改/删/复制/导入/排序同样要走审批。
 * 只写操作在名单里；只读（list/status/versions/history/catalog/check/preview/lint）不在。
 */
export declare const AGENT_WRITE_TOOLS: Set<string>;
/** 所有者保留操作：审批请求、中断回合、删除/发布共享资源。 */
export declare const OWNER_RESERVED_TOOLS: Set<string>;
export interface Verdict {
    allow: boolean;
    code: string;
    reason?: string;
    /** 共享创建的审批指纹（用于「批准后重试即放行」）。 */
    signature?: string;
    /** 这次调用的详情（记进拒绝日志与审批单）。 */
    detail?: unknown;
    /** 需要登记的待审批草稿。 */
    draft?: {
        kind: string;
        title: string;
        detail: unknown;
        signature: string;
    };
}
export declare function normalizeRole(raw: string): Role;
export declare function freeFormHardening(command: string, roots: string[]): Verdict | undefined;
/** 从工具参数里尽量捞出「要写到哪里」。捞不到就不是路径型写操作。 */
export declare function extractPaths(args: unknown): string[];
/** 命令文本里出现的绝对路径（Windows 盘符与 MSYS /c/ 形式）。 */
export declare function extractCommandPaths(args: unknown): string[];
/** plugin_manager 的只读动作（列出/查询）对共享成员放行。 */
export declare function isReadOnlyPluginAction(args: unknown): boolean;
/** 共享范围标记：出现在任意一层参数值里（字符串或数组元素）就算。 */ export declare function findSharedMark(args: unknown): string | undefined;
export declare function sharedGate(tool: string, args: unknown, mark: string, state: CollabState): Verdict;
export declare function signatureOf(tool: string, args: unknown): string;
/**
 * 判定一次调用。
 * 角色未配置时不做拦截（纪律：角色未配置时拦截不生效，应先向用户确认身份）。
 */
export declare function evaluate(exec: ToolExecution, state: CollabState): Verdict;

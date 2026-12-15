/**
 * 预设体检规则：把「提示词写得好不好」「工具包配得对不对」变成可解释的条目。
 *
 * 分两级：
 * - error：一定有问题（工具包依赖缺失、提示词和工具明显矛盾）；
 * - warn：八成是漏了（没写交付格式、没写不负责什么、提示词太短）；
 * - info：可以更好（没写边界、没写和谁配合）。
 *
 * 规则全部是纯函数式的文本判断，不调用模型，所以任何输入都很快、可复现。
 */
import type { AgentPresetDraft } from './store.js';
export type LintLevel = 'error' | 'warn' | 'info';
export interface LintIssue {
    level: LintLevel;
    code: string;
    field: string;
    message: string;
    hint?: string;
}
/** 工具包依赖：key → 必须同时勾上其中任意一个。 */
export declare const TOOL_DEPENDENCIES: Record<string, string[]>;
/** 体检一个预设草稿（可以是还没落盘的），返回问题清单。 */
export declare function lintPreset(preset: AgentPresetDraft): LintIssue[];
export declare function summarizeLint(issues: LintIssue[]): {
    errors: number;
    warns: number;
    infos: number;
};

import { type PhaseRecord, type RunLog, type RunRecord, type WorkflowRecord, type WorkflowScope } from './store.js';
import { type SnapshotReason, type WorkflowVersionMeta } from './versions.js';
import { type WorkflowTemplate } from './templates.js';
export declare function knownPresetIds(): Set<string>;
export interface DesignInput {
    name: string;
    scope?: string;
    trigger?: string;
    inputs?: string[];
    phases?: unknown[];
    tools?: string[];
}
export interface DesignPlan {
    name: string;
    trigger: string;
    inputs: string[];
    phases: PhaseRecord[];
    tools: string[];
    scope: WorkflowScope;
    warnings: string[];
    ready: boolean;
}
/** 只出草案：把口头描述整理成「触发 / 输入 / 阶段 / 出口条件 / 所需工具」。 */
export declare function design(input: DesignInput): Promise<DesignPlan>;
export interface CreateInput extends DesignInput {
    replace?: boolean;
    snapshotReason?: SnapshotReason;
}
export declare function create(input: CreateInput): Promise<{
    workflow: WorkflowRecord;
    created: boolean;
    plan: DesignPlan;
}>;
/** 版本快照列表（最新在前）。 */
export declare function versionsOf(key: string): Promise<WorkflowVersionMeta[]>;
export declare function versionOf(key: string, version: string): Promise<WorkflowRecord>;
/** 回滚到某个版本：先给当前定义留一份快照（reason=rollback），再按旧定义覆盖。 */
export declare function rollbackWorkflow(input: {
    workflow?: unknown;
    version?: unknown;
}): Promise<{
    ok: boolean;
    id: string;
    name: string;
    version: string;
    phaseCount: number;
}>;
export declare function templates(): {
    ok: true;
    templates: WorkflowTemplate[];
};
export declare function templateOf(key: string): {
    ok: true;
    template: WorkflowTemplate;
};
export declare function listWorkflows(): Promise<WorkflowRecord[]>;
export declare function getWorkflow(key: string): Promise<WorkflowRecord | undefined>;
export declare function startRun(key: string, options?: {
    parallel?: boolean;
    startedBy?: string;
}): Promise<{
    run: RunRecord;
    workflow: WorkflowRecord;
}>;
export interface AdvanceInput {
    note?: string;
    phaseIndex?: number;
    /** 并行运行时指定推进哪一条运行（缺省=最近一条正在运行的） */
    runId?: string;
    /** 本阶段产物：文件路径 / 链接 / 测试输出。出口要求证据时必填。 */
    artifacts?: unknown;
    /** 阶段要求证据但确实没有时，显式强制通过（日志会记下来）。 */
    force?: boolean;
    /** 结构化验收点是否已逐条确认（阶段写了 exitChecks 时必填 true）。 */
    checks?: boolean;
    /** 发起推进的会话 id：不是这条运行的发起者时要显式 handoff。 */
    actor?: string;
    /** 你不是这条运行的发起者，明确接手推进。 */
    handoff?: boolean;
}
/**
 * 推进一个阶段：记录当前阶段出口，phaseIndex+1；越过最后一个阶段即完成。
 * phaseIndex 只允许「当前+1」，不允许跳阶段。
 */
export declare function advanceRun(input?: AdvanceInput): Promise<{
    run: RunRecord;
    workflow: WorkflowRecord;
    finished: boolean;
    next?: {
        title: string;
        owner: string;
    };
}>;
/**
 * 回退一个阶段。
 *
 * 只允许退一格（与 advance 的 +1 对称），避免一步跳到任意阶段把日志搅乱；
 * 已经在第一阶段时给出明确拒绝，而不是静默不动。
 */
export declare function backRun(input?: AdvanceInput): Promise<{
    run: RunRecord;
    workflow: WorkflowRecord;
}>;
/**
 * 从注册表删掉一条流程。运行中的流程必须先 abort —— 否则会留下指向不存在流程的运行实例。
 * 该流程的历史运行记录一并清掉，避免快照里出现孤儿 run。
 */
export declare function removeWorkflow(key: string): Promise<{
    removed: WorkflowRecord;
    runs: number;
}>;
/** 跳过当前阶段：整段跳过（不记录出口），必须写原因，日志留痕。用于某阶段本轮确实不适用。 */
export declare function skipRun(input?: AdvanceInput): Promise<{
    run: RunRecord;
    workflow: WorkflowRecord;
    finished: boolean;
    skipped: string;
}>;
export declare function abortRun(reason: string): Promise<RunRecord>;
export interface WorkflowSnapshot {
    path: string;
    workflows: Array<WorkflowRecord & {
        phaseCount: number;
    }>;
    current?: {
        id: string;
        workflowId: string;
        workflowName: string;
        status: RunRecord['status'];
        phaseIndex: number;
        phaseCount: number;
        phase?: {
            title: string;
            detail: string;
            exit: string;
            owner?: string;
            requireEvidence?: boolean;
        };
        progress: string;
        startedAt: string;
        updatedAt: string;
        stale: boolean;
        log: RunRecord['log'];
    };
    runningRuns: Array<{
        id: string;
        workflowId: string;
        workflowName: string;
        phaseIndex: number;
        phaseCount: number;
        phase: string;
        progress: string;
        startedAt: string;
        updatedAt: string;
        stale: boolean;
    }>;
    recentRuns: RunRecord[];
}
export declare function snapshot(statePathLabel?: string): Promise<WorkflowSnapshot>;
export interface WorkflowStat {
    id: string;
    name: string;
    runs: number;
    running: number;
    done: number;
    aborted: number;
    avgMinutes: number;
    lastRunAt: string;
    skippedPhases: Array<{
        title: string;
        count: number;
    }>;
    stale: boolean;
}
/** 按流程统计：跑了多少次、平均多久、哪些阶段最常被跳过。只读。 */
export declare function stats(): Promise<{
    ok: true;
    workflows: WorkflowStat[];
}>;
/** 一句话该走哪条流程：按名称/触发词/阶段名的二元组重叠打分。 */
export declare function routeWorkflows(text: unknown, limit?: number): Promise<{
    ok: boolean;
    hits: Array<{
        id: string;
        name: string;
        score: number;
        matched: string[];
    }>;
}>;
export interface PhaseTimelineRow {
    index: number;
    title: string;
    owner: string;
    exit: string;
    state: 'pending' | 'current' | 'passed' | 'skipped';
    enteredAt?: string;
    passedAt?: string;
    note?: string;
    artifacts?: string[];
    /** 结构化验收点（为空表示这个阶段只靠文字出口条件）。 */
    exitChecks: string[];
}
/** 单条运行的完整时间线：每阶段什么时候进的、什么时候过的、卡在哪。 */
export declare function runDetail(input?: {
    runId?: unknown;
}): Promise<{
    ok: boolean;
    run: {
        id: string;
        workflowId: string;
        workflowName: string;
        status: import("./store.js").RunStatus;
        phaseIndex: number;
        phaseCount: number;
        startedAt: string;
        updatedAt: string;
        progress: string;
    };
    phases: PhaseTimelineRow[];
    log: RunLog[];
}>;
/** 复制一条流程（阶段、owner、出口条件全带上），默认名字加「（副本）」。 */
export declare function cloneWorkflow(input: {
    from?: unknown;
    to?: unknown;
}): Promise<{
    ok: boolean;
    id: string;
    name: string;
    phaseCount: number;
    from: string;
}>;
/** 导出成可搬运的 JSON（不含运行记录）。 */
export declare function exportWorkflows(ids?: unknown): Promise<{
    ok: boolean;
    exportedAt: string;
    version: number;
    workflows: {
        name: string;
        trigger: string;
        inputs: string[];
        phases: PhaseRecord[];
        scope: WorkflowScope;
    }[];
}>;
export interface ImportWorkflowsInput {
    payload?: unknown;
    mode?: unknown;
}
/** 导入流程：接受 {workflows:[...]} / 数组 / 单个对象；重名按 mode 处理。 */
export declare function importWorkflows(input: ImportWorkflowsInput): Promise<{
    ok: boolean;
    imported: {
        id: string;
        name: string;
    }[];
    issues: string[];
}>;

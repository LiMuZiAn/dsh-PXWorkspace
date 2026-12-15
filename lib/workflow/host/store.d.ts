export interface PhaseRecord {
    title: string;
    detail: string;
    exit: string;
    tools: string[];
    /** 阶段负责人：agent preset id（如 dali / unity-dev）；空串表示未指定。 */
    owner: string;
    /** 该阶段是否必须带证据才允许推进（产物路径、链接、测试输出）。 */
    requireEvidence: boolean;
    /** 出口验收点（结构化）：非空时推进必须先逐条确认（checks: true）。 */
    exitChecks: string[];
}
export type WorkflowScope = 'private' | 'shared';
export interface WorkflowRecord {
    id: string;
    name: string;
    trigger: string;
    inputs: string[];
    phases: PhaseRecord[];
    /** 资产范围：shared 表示团队共享，共享成员注册时需经协同层审批。 */
    scope: WorkflowScope;
    createdAt: string;
    updatedAt: string;
}
export type RunStatus = 'running' | 'done' | 'aborted';
export interface RunLog {
    at: string;
    phase: string;
    note: string;
    /** 推进时登记的产物（路径 / 链接 / 结论）。 */
    artifacts?: string[];
}
export interface RunRecord {
    id: string;
    workflowId: string;
    workflowName: string;
    phaseIndex: number;
    status: RunStatus;
    startedAt: string;
    updatedAt: string;
    /** 谁起的这条运行（会话 id）。别人推进要显式 handoff，避免两个会话抢同一条运行。 */
    startedBy?: string;
    log: RunLog[];
}
export interface WorkflowState {
    version: 1;
    workflows: WorkflowRecord[];
    runs: RunRecord[];
    currentRunId: string;
    updatedAt: string;
}
export declare function stateDir(): string;
export declare function statePath(): string;
export declare function emptyState(): WorkflowState;
declare function asString(value: unknown, fallback?: string): string;
declare function asStringList(value: unknown): string[];
declare function coercePhase(raw: unknown): PhaseRecord | undefined;
export declare function readState(): Promise<WorkflowState>;
/** 同步读缓存：给状态条这种「读一眼」的场景用。 */
export declare function readCached(): WorkflowState;
/** 串行化的读-改-写。mutator 返回值会原样传回调用方。 */
export declare function updateState<T>(mutator: (state: WorkflowState) => T | Promise<T>): Promise<T>;
export { asString, asStringList, coercePhase };

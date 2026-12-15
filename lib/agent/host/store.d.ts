export type AgentScope = 'private' | 'shared';
export interface AgentPresetDraft {
    id: string;
    name: string;
    description: string;
    order: number;
    persona: string;
    boundaries: string;
    tools: string[];
    /** 结构化路由触发词：命中这些词/句时，优先把这个角色派上去（可为空）。 */
    triggers: string[];
    /** 资产范围：shared 表示团队共享，共享成员创建时需经协同层审批。 */
    scope: AgentScope;
    createdAt: string;
    updatedAt: string;
}
export interface AgentState {
    version: 1;
    presets: AgentPresetDraft[];
    updatedAt: string;
}
export declare function stateDir(): string;
export declare function statePath(): string;
export declare function bundleRoot(): string;
export declare function bundleDir(id: string): string;
export declare function emptyState(): AgentState;
declare function asString(value: unknown, fallback?: string): string;
declare function asNumber(value: unknown, fallback: number): number;
export declare function readState(): Promise<AgentState>;
export declare function readCached(): AgentState;
export declare function updateState<T>(mutator: (state: AgentState) => T | Promise<T>): Promise<T>;
export { asNumber, asString };

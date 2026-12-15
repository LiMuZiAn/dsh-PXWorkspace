export type AgentEventAction = 'create' | 'update' | 'remove' | 'clone' | 'import' | 'scope';
export interface AgentEvent {
    at: string;
    action: AgentEventAction;
    id: string;
    name: string;
    scope?: string;
    tools?: string[];
    note?: string;
}
export declare function historyPath(): string;
/** 写一条历史。失败只告警，绝不让「历史写不进去」把业务操作带崩。 */
export declare function appendEvent(event: AgentEvent): Promise<void>;
/** 读最近 limit 条（最新的在前）。文件不存在时返回空数组，不报错。 */
export declare function readHistory(limit?: number): Promise<AgentEvent[]>;

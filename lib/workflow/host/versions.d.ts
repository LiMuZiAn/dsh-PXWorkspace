import { type WorkflowRecord } from './store.js';
export type SnapshotReason = 'create' | 'update' | 'import' | 'clone' | 'rollback';
export interface WorkflowVersionMeta {
    version: string;
    savedAt: string;
    reason: SnapshotReason;
    phaseCount: number;
    name: string;
}
export declare function versionsRoot(): string;
export declare function versionsDir(id: string): string;
export declare function saveVersion(workflow: WorkflowRecord, reason: SnapshotReason): Promise<string>;
export declare function listVersions(id: string): Promise<WorkflowVersionMeta[]>;
export declare function readVersion(id: string, version: string): Promise<WorkflowRecord | undefined>;

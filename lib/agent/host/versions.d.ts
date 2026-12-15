import { type AgentPresetDraft } from './store.js';
export type SnapshotReason = 'create' | 'update' | 'import' | 'clone' | 'rollback';
export interface PresetVersion {
    version: string;
    savedAt: string;
    reason: SnapshotReason;
    preset: AgentPresetDraft;
}
export declare function versionsRoot(): string;
export declare function versionsDir(id: string): string;
/** 存一份快照。写失败只告警——不能让「版本存档失败」把正常保存带崩。 */
export declare function saveVersion(preset: AgentPresetDraft, reason: SnapshotReason): Promise<string>;
/** 列出某个预设的快照元信息（不含正文，正文用 readVersion 取）。最新在前。 */
export declare function listVersions(id: string): Promise<Array<Omit<PresetVersion, 'preset'> & {
    personaLength: number;
    tools: string[];
}>>;
export declare function readVersion(id: string, version: string): Promise<PresetVersion | undefined>;
/** 与当前草稿逐字段比，返回变了哪些字段（只给字段名与一眼能看的摘要）。 */
export declare function diffPreset(current: AgentPresetDraft, target: AgentPresetDraft): Array<{
    field: string;
    before: string;
    after: string;
}>;

/**
 * 知识库的业务面：设计草案 / 建库 / 索引 / 咨询 / 入库。
 *
 * 关键纪律（来自协同层的建库纪律）：
 *   1. kb_design 只出草案，不写盘；用户确认后才 kb_create。
 *   2. kb_create 遇到已有条目的库默认拒绝，避免把现有库覆盖成空壳。
 *   3. 写入一律限制在库根内（safeEntryPath），条目路径不允许 ..
 */
import { type AuditRecord } from './audit.js';
import { type KbConfig, type KbEntry, type Permissions } from './kb.js';
export interface DesignInput {
    name?: string;
    description?: string;
    root?: string;
    categories?: string[];
    tags?: string[];
    permissions?: Permissions;
}
export interface DesignPlan {
    name: string;
    description: string;
    root: string;
    permissions: Permissions;
    categories: string[];
    tags: string[];
    layout: string[];
    template: string;
    conflicts: string[];
    willCreate: string[];
    note: string;
}
export declare function design(input: DesignInput, options?: {
    allowExisting?: boolean;
}): Promise<DesignPlan>;
export declare function create(input: DesignInput & {
    force?: boolean;
}): Promise<{
    config: KbConfig;
    created: string[];
    entries: number;
}>;
export interface AddInput {
    path?: string;
    title: string;
    category?: string;
    tags?: string[];
    content: string;
    mode?: 'upsert' | 'append';
}
export declare function addEntry(input: AddInput): Promise<{
    path: string;
    created: boolean;
    entries: number;
}>;
export interface LocateInput {
    path?: string;
    title?: string;
    category?: string;
}
export interface UpdateInput extends LocateInput {
    tags?: string[];
    content?: string;
    moveTo?: string;
    append?: string;
}
/**
 * 更新条目：改写标题/分类/标签/正文，可选搬到新路径（moveTo）。
 * 内容基于原文保留 created，只有显式传 content 才替换正文。
 */
export declare function updateEntry(input: UpdateInput): Promise<{
    path: string;
    movedFrom?: string;
    entries: number;
}>;
/** 归档条目：整篇搬到 _archive/ 下（不进索引，不参与咨询），原文一个字不改。 */
export declare function historyOf(input: LocateInput): Promise<{
    ok: true;
    path: string;
    revisions: unknown[];
}>;
export declare function revertEntry(input: LocateInput & {
    version?: unknown;
}): Promise<{
    ok: true;
    path: string;
    from: string;
    chars: number;
}>;
export declare function archiveEntry(input: LocateInput): Promise<{
    from: string;
    to: string;
    entries: number;
}>;
/** 彻底删除条目（不进归档、不可恢复）。必须显式 confirm，避免模型顺手删错。 */
export declare function deleteEntry(input: LocateInput & {
    confirm?: boolean;
}): Promise<{
    path: string;
    title: string;
    entries: number;
}>;
/** 从 _archive/ 恢复一篇回原分类目录；目标已存在则拒绝，不覆盖。 */
export declare function restoreEntry(input: LocateInput): Promise<{
    from: string;
    to: string;
    entries: number;
}>;
/** 归档区清单（面板「归档」页与工具共用）。 */
export declare function archivedEntries(limit?: number): Promise<KbEntry[]>;
export declare function rebuildIndex(config: KbConfig): Promise<{
    path: string;
    entries: number;
}>;
export interface KbSummary {
    bound: boolean;
    config: KbConfig;
    configPath: string;
    counts: {
        entries: number;
        categories: number;
        tags: number;
        archived: number;
    };
    categories: Array<{
        name: string;
        entries: number;
    }>;
    tags: Array<{
        name: string;
        entries: number;
    }>;
    entries: KbEntry[];
    archived: KbEntry[];
}
export declare function summary(limit?: number): Promise<KbSummary>;
export interface LibraryEntryRow {
    path: string;
    title: string;
    category: string;
    tags: string[];
    text: string;
}
/** 整库导出：给备份、搬机器、或让另一个 DSH 一次导入用。 */
export declare function exportLibrary(): Promise<{
    ok: true;
    exportedAt: string;
    version: 1;
    name: string;
    description: string;
    entries: LibraryEntryRow[];
}>;
/** 整库导入：一条坏的不拖垮整批，逐条记账。 */
export declare function importLibrary(input: {
    payload?: unknown;
    mode?: unknown;
}): Promise<{
    ok: boolean;
    imported: string[];
    skipped: string[];
    failed: Array<{
        path: string;
        reason: string;
    }>;
}>;
/** 重命名/合并分类：把 from 目录下的条目搬到 to 目录，并改写 front matter 里的 category。 */
export declare function renameCategory(input: {
    from?: unknown;
    to?: unknown;
}): Promise<{
    ok: true;
    moved: number;
    from: string;
    to: string;
}>;
export declare function consultKb(query: string, limit?: number): Promise<{
    bound: boolean;
    root: string;
    hits: import("./kb.js").ConsultHit[];
}>;
export declare function readEntry(relPath: string): Promise<{
    root: string;
    entry: KbEntry;
    body: string;
}>;
export declare function updateConfig(patch: Partial<KbConfig>): Promise<KbConfig>;
/** 建库/入库前检查路径是否落在协同层授权范围内（由调用方决定是否强制）。 */
export declare function auditTrail(limit?: number): Promise<AuditRecord[]>;
export declare function auditExport(limit?: number): Promise<{
    csv: string;
    rows: number;
}>;
export declare function insideRoot(root: string, target: string): boolean;

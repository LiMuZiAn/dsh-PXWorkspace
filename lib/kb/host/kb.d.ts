export type Permissions = 'private' | 'shared' | 'readonly';
export interface KbConfig {
    version: 1;
    name: string;
    description: string;
    root: string;
    permissions: Permissions;
    categories: string[];
    tags: string[];
    updatedAt: string;
}
export interface KbEntry {
    path: string;
    title: string;
    category: string;
    tags: string[];
    created: string;
    updated: string;
    bytes: number;
    excerpt: string;
}
export declare const INDEX_FILE = "\u7D22\u5F15.md";
export declare const ARCHIVE_DIR = "_archive";
/** 条目历史版本目录（与 _archive 同级，不进索引）。 */
export declare const HISTORY_DIR = "_history";
export declare function homeDir(): string;
export declare function configPath(): string;
export declare function invalidateConfig(): void;
export declare function readConfig(force?: boolean): Promise<KbConfig>;
export declare function writeConfig(patch: Partial<KbConfig>): Promise<KbConfig>;
export declare function ensureDir(path: string): Promise<void>;
export declare function atomicWrite(path: string, text: string): Promise<void>;
export declare function isInside(root: string, target: string): boolean;
export declare function normRel(path: string): string;
/** 条目路径规范化 + 越界检查；不合法直接抛错。 */
export declare function safeEntryPath(root: string, relPath: string): string;
export declare function requireRoot(config: KbConfig): Promise<string>;
interface FrontMatter {
    title?: string;
    category?: string;
    tags?: string[];
    created?: string;
    updated?: string;
}
export declare function parseFrontMatter(text: string): {
    meta: FrontMatter;
    body: string;
};
export declare function renderEntry(input: {
    title: string;
    category: string;
    tags: string[];
    content: string;
    created?: string;
    updated?: string;
}): string;
export declare function listEntries(config: KbConfig): Promise<KbEntry[]>;
/** 归档区（_archive/）里的条目：不进索引、不参与检索，但可以从这里恢复。 */
export declare function listArchived(config: KbConfig, limit?: number): Promise<KbEntry[]>;
export declare function readEntryBody(config: KbConfig, relPath: string): Promise<{
    entry: KbEntry;
    body: string;
} | undefined>;
/**
 * 命中片段：以第一个命中词为中心截一段，而不是永远给正文开头。
 * 没命中任何词就退回正文开头（空查询、或只命中标题的情况）。
 */
export declare function snippetAround(body: string, terms: string[], width?: number): string;
export interface ConsultHit {
    path: string;
    title: string;
    category: string;
    tags: string[];
    score: number;
    snippet: string;
}
/** 把一句话切成检索词：西文按词、中文按二元组（中文没有空格，整句当一个词是查不准的主因）。 */
export declare function tokenize(text: string): string[];
export declare function consult(config: KbConfig, query: string, limit?: number): Promise<ConsultHit[]>;
export declare function digest(text: string): string;
/** 保存一版历史正文：_history/<rel>/<stamp>.md。失败不阻断写入。 */
export declare function saveRevision(root: string, relPath: string, text: string): Promise<string>;
export interface RevisionRow {
    version: string;
    savedAt: string;
    chars: number;
    path: string;
}
export declare function listRevisions(root: string, relPath: string): Promise<RevisionRow[]>;
export declare function readRevision(root: string, versionPath: string): Promise<string | undefined>;
export {};

export interface CatalogEntry {
    /** 稳定键：用于草稿持久化与 UI 勾选，不随后续改名变化。 */
    key: string;
    /** Cordis entry 的 name（插件包 specifier）。 */
    module: string;
    label: string;
    note: string;
    group: string;
    /** 这条是从哪来的：内置默认 / 从 profile 扫出来的 / 手工加的。 */
    source?: 'builtin' | 'profile' | 'manual';
}
export declare const GROUP_ORDER: string[];
export declare const TOOL_CATALOG: CatalogEntry[];
export declare function catalogPath(): string;
/** 从 profile 的 package.json 扫出工具插件包名（去重排序）。 */
export declare function discoverToolPackages(): string[];
/** 读目录：优先落盘文件，否则用默认值；2 秒内复用缓存。 */
export declare function loadCatalog(force?: boolean): CatalogEntry[];
export declare function saveCatalog(entries: CatalogEntry[]): void;
export interface RefreshResult {
    entries: CatalogEntry[];
    added: string[];
    removed: string[];
    total: number;
    source: string;
}
export interface RefreshOptions {
    /** 清掉「最近一次扫 profile 时已经不存在、也没有任何预设在用」的条目。 */
    prune?: boolean;
    /** 预设里正在用的工具包 key，prune 时保留它们。 */
    usedKeys?: string[];
}
/** 从 profile 扫真实工具插件包，补进目录并落盘（不删旧项，避免历史草稿失效）。 */
export declare function refreshCatalog(options?: RefreshOptions): RefreshResult;
export declare function catalogEntry(key: string): CatalogEntry | undefined;
export declare function normalizeToolKeys(value: unknown): {
    keys: string[];
    unknown: string[];
};
/** 按目录顺序输出，保证生成的 patch 稳定可 diff。 */
export declare function orderedEntries(keys: string[]): CatalogEntry[];
export declare function groupedCatalog(entries?: CatalogEntry[]): {
    group: string;
    entries: CatalogEntry[];
}[];

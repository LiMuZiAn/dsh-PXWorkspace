import type { AgentPresetDraft, AgentScope } from './store.js';
import { type LintIssue } from './lint.js';
export interface DesignInput {
    id?: unknown;
    name?: unknown;
    description?: unknown;
    order?: unknown;
    persona?: unknown;
    boundaries?: unknown;
    tools?: unknown;
    triggers?: unknown;
    scope?: unknown;
}
export interface DesignIssue {
    field: string;
    message: string;
}
export interface DesignResult {
    ok: boolean;
    ready: boolean;
    draft: AgentPresetDraft;
    issues: DesignIssue[];
    warnings: string[];
    existing: boolean;
    lint: LintIssue[];
}
export declare function validate(input: DesignInput, existingIds: string[]): Omit<DesignResult, 'lint'>;
export declare function design(input: DesignInput): Promise<DesignResult>;
/** 组内体检：单人规则 + 与团队现有预设的 order 撞车 / 工具包重叠。 */
export declare function teamLint(draft: AgentPresetDraft, presets: AgentPresetDraft[], ignoreId: string): LintIssue[];
export interface CreateInput extends DesignInput {
    force?: unknown;
}
export interface CreateResult {
    ok: boolean;
    preset: AgentPresetDraft;
    dir: string;
    files: string[];
    hint: string;
    warnings: string[];
}
export declare function create(input: CreateInput): Promise<CreateResult>;
/**
 * 更新已有预设：未传的字段沿用旧值，其余按同一套规则重新校验，然后重写 bundle。
 *
 * 与 create 的区别：create 是「新建或（force）覆盖」，update 必须预设已存在，且不会
 * 因为 id 重复而报错 —— 编辑场景下 id 就是它自己。
 */
export declare function update(input: CreateInput): Promise<CreateResult>;
export declare function remove(id: string): Promise<{
    ok: boolean;
    removed: string;
    dir: string;
}>;
/** 批量改资产范围：把若干预设（或全部）一次设成 shared / private。 */
export declare function setScopes(input: {
    ids?: unknown;
    all?: unknown;
    scope?: unknown;
}): Promise<{
    ok: boolean;
    scope: AgentScope;
    updated: string[];
    skipped: string[];
}>;
export declare function catalog(): {
    groups: {
        group: string;
        entries: import("./catalog.js").CatalogEntry[];
    }[];
    path: string;
};
/** 从 profile 扫真实工具插件包，补进目录并落盘。 */
export declare function refreshCatalog(options?: {
    prune?: boolean;
}): Promise<{
    groups: {
        group: string;
        entries: import("./catalog.js").CatalogEntry[];
    }[];
    added: string[];
    removed: string[];
    total: number;
    source: string;
    path: string;
}>;
/** 结构化路由索引：触发词 → 预设，用于「这句话该派给谁」。 */
export declare function routesIndex(presets: AgentPresetDraft[]): {
    id: string;
    name: string;
    order: number;
    triggers: string[];
}[];
/** 按触发词打分匹配前 N 个候选（命中触发词 +3，命中名字 +2，都没命中按 order 兜底）。 */
export declare function matchRoute(presets: AgentPresetDraft[], text: string, limit?: number): {
    id: string;
    name: string;
    order: number;
    score: number;
    hits: string[];
}[];
/** profile 目录：优先 DSH_PROFILE_DIR，否则 $DSH_HOME/profiles/$DSH_PROFILE。 */
export declare function profileDir(): string;
/** 已装进 profile 的预设 id（profile 的 package.json 里出现 @local/dsh-preset-<id> 即算装上）。 */
export declare function installedIds(): Promise<Set<string>>;
/** 一个预设的磁盘与安装状态：bundle 目录在不在、两个文件是否对得上、有没有装进 profile。 */
export declare function statusOf(preset: AgentPresetDraft, installed: Set<string>): Promise<{
    dir: string;
    dirExists: boolean;
    packageOk: boolean;
    patchOk: boolean;
    installed: boolean;
}>;
/** 体检：把「状态里有但磁盘上没有」「装了但状态里没有」「patch 与 persona 不一致」都挑出来。 */
export declare function diagnose(): Promise<{
    ok: boolean;
    profile: string;
    count: number;
    issues: {
        level: "error" | "warn";
        id: string;
        message: string;
    }[];
    installed: string[];
}>;
export declare function snapshot(): Promise<{
    path: string;
    bundleRoot: string;
    profile: string;
    catalog: {
        group: string;
        entries: import("./catalog.js").CatalogEntry[];
    }[];
    catalogPath: string;
    presets: {
        id: string;
        name: string;
        description: string;
        order: number;
        persona: string;
        boundaries: string;
        tools: string[];
        triggers: string[];
        scope: AgentScope;
        createdAt: string;
        updatedAt: string;
        dir: string;
        dirExists: boolean;
        packageOk: boolean;
        patchOk: boolean;
        installed: boolean;
    }[];
    counts: {
        presets: number;
        shared: number;
        installed: number;
        broken: number;
    };
}>;
/** 导出一个预设的完整定义（不含运行期状态）。 */
export declare function exportOne(preset: AgentPresetDraft): {
    id: string;
    name: string;
    description: string;
    order: number;
    persona: string;
    boundaries: string;
    tools: string[];
    triggers: string[];
    scope: AgentScope;
};
export declare function exportPresets(ids?: unknown, withHistory?: unknown): Promise<{
    ok: boolean;
    exportedAt: string;
    version: number;
    presets: {
        id: string;
        name: string;
        description: string;
        order: number;
        persona: string;
        boundaries: string;
        tools: string[];
        triggers: string[];
        scope: AgentScope;
    }[];
} | {
    history: Record<string, unknown[]>;
    ok: boolean;
    exportedAt: string;
    version: number;
    presets: {
        id: string;
        name: string;
        description: string;
        order: number;
        persona: string;
        boundaries: string;
        tools: string[];
        triggers: string[];
        scope: AgentScope;
    }[];
}>;
/** 基线模板：给「从零写」一条不那么空的起点。 */
export declare function templates(): {
    ok: boolean;
    templates: import("./templates.js").PresetTemplate[];
};
export declare function templateOf(key: unknown): {
    ok: boolean;
    template: import("./templates.js").PresetTemplate;
};
export interface ImportInput {
    payload?: unknown;
    force?: unknown;
    dryRun?: unknown;
    /** 重名怎么办：reject（默认）/ skip / rename（加 -2 后缀）/ overwrite */
    mode?: unknown;
}
/** 导入：接受导出的 JSON（单个对象 / 数组 / {presets:[...]}），逐条校验后写入。 */
export declare function importPresets(input: ImportInput): Promise<{
    ok: boolean;
    dryRun: boolean;
    planned: {
        id: string;
        action: "create" | "overwrite";
        name: string;
        warnings: string[];
    }[];
    issues: string[];
    imported?: undefined;
    skipped?: undefined;
    restoredVersions?: undefined;
    dirs?: undefined;
} | {
    ok: boolean;
    imported: string[];
    skipped: boolean;
    issues: string[];
    dryRun?: undefined;
    planned?: undefined;
    restoredVersions?: undefined;
    dirs?: undefined;
} | {
    ok: boolean;
    imported: string[];
    issues: string[];
    restoredVersions: number;
    dirs: string[];
    dryRun?: undefined;
    planned?: undefined;
    skipped?: undefined;
}>;
export declare function readDraft(id: string): Promise<AgentPresetDraft | undefined>;
/** 批量删除：逐个删，失败的记进 failed 而不是整批回滚。 */
export declare function removeMany(ids: unknown): Promise<{
    ok: boolean;
    removed: string[];
    failed: Array<{
        id: string;
        message: string;
    }>;
}>;
export interface CloneInput {
    from?: unknown;
    to?: unknown;
    name?: unknown;
    force?: unknown;
}
/** 复制一个已有预设成新 id，便于「在别人基础上改」。 */
export declare function clonePreset(input: CloneInput): Promise<CreateResult>;
export interface ConflictReport {
    id: string;
    name: string;
    sharedTools: string[];
    overlap: number;
}
/** 能力冲撞：新预设与已有预设的工具包重叠度（重叠越多，职责越可能打架）。 */
export declare function conflictsOf(tools: unknown): Promise<{
    ok: boolean;
    checked: number;
    conflicts: ConflictReport[];
}>;
/** 变更历史：最近 N 条（最新在前）+ 文件位置。 */
export declare function historySnapshot(limit?: number): Promise<{
    ok: boolean;
    count: number;
    path: string;
    events: import("./history.js").AgentEvent[];
}>;
/** 版本时间线：某预设存过的快照（不含正文），最新在前。 */
export declare function versionsOf(id: unknown): Promise<{
    ok: boolean;
    id: string;
    dir: string;
    count: number;
    versions: (Omit<import("./versions.js").PresetVersion, "preset"> & {
        personaLength: number;
        tools: string[];
    })[];
}>;
/** 看某一版与当前差在哪：字段级 before/after。 */
export declare function versionDetail(id: unknown, version: unknown): Promise<{
    ok: boolean;
    id: string;
    version: string;
    savedAt: string;
    reason: import("./versions.js").SnapshotReason;
    changes: {
        field: string;
        before: string;
        after: string;
    }[];
    preset: AgentPresetDraft;
}>;
/** 回滚到某一版：把它当成一次正常更新写回（会重新校验、重写 bundle、留新快照）。 */
export declare function rollbackPreset(input: {
    id?: unknown;
    version?: unknown;
}): Promise<{
    rolledBackTo: string;
    changes: {
        field: string;
        before: string;
        after: string;
    }[];
    ok: boolean;
    preset: AgentPresetDraft;
    dir: string;
    files: string[];
    hint: string;
    warnings: string[];
}>;
/** 只体检不写盘：给表单实时用。 */
export declare function lintOnly(input: DesignInput): Promise<{
    ok: boolean;
    ready: boolean;
    issues: DesignIssue[];
    warnings: string[];
    lint: LintIssue[];
    counts: {
        errors: number;
        warns: number;
        infos: number;
    };
}>;
/** 预览：不写盘，返回将要落盘的两个文件的完整内容。 */
export declare function previewPatch(input: DesignInput): Promise<{
    ok: boolean;
    ready: boolean;
    dir: string;
    packageJson: string;
    patch: string;
    issues: DesignResult['issues'];
    lint: ReturnType<typeof teamLint> extends Promise<infer R> ? R : never;
}>;
/** 排序：按传入的 id 顺序重排 order（800 起步、步长 10），未列出的保持原样追加在后。 */
export declare function reorderPresets(input: {
    ids?: unknown;
}): Promise<{
    ok: boolean;
    order: Array<{
        id: string;
        order: number;
    }>;
}>;

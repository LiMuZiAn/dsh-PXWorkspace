/**
 * 可挂进 agent 预设的工具插件目录。
 *
 * 为什么是「插件包」而不是「工具名」：预设的 `plugins` 是一份 Cordis entry 列表，
 * 每行 `name` 必须是能被 Loader 解析的插件包 specifier。工具名（read/write/…）是在
 * 那个包激活后才注册进 tools 服务的，预设层面勾不到工具，只能勾到提供它的包。
 *
 * v2：目录不再只靠硬编码。`TOOL_CATALOG` 只是兜底默认值；真实来源是 refreshCatalog()
 * 从 profile 的 package.json（dependencies / devDependencies）里扫出的工具插件包，
 * 结果落盘到 $DSH_HOME/dsh-suite/agent-catalog.json，后续一律以落盘内容为准。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
export const GROUP_ORDER = ['文件与命令', '任务与协作', '信息与平台', '平台管理', '其他'];
export const TOOL_CATALOG = [
    { key: 'fs', module: '@deepseek-ai/dsh-tool-fs', label: '文件读写', note: 'read / write / edit 等文件工具', group: '文件与命令' },
    { key: 'fs-search', module: '@deepseek-ai/dsh-tool-fs-search', label: '文件检索', note: 'glob / grep', group: '文件与命令' },
    { key: 'bash', module: '@deepseek-ai/dsh-tool-bash', label: 'Bash', note: '在 POSIX shell 里执行命令', group: '文件与命令' },
    { key: 'pwsh', module: '@deepseek-ai/dsh-tool-pwsh', label: 'PowerShell', note: '在 Windows PowerShell 里执行命令', group: '文件与命令' },
    { key: 'todo', module: '@deepseek-ai/dsh-tool-todo', label: '任务清单', note: '记录与更新多步任务进度', group: '任务与协作' },
    { key: 'jobs', module: '@deepseek-ai/dsh-tool-jobs', label: '后台任务', note: '长命令放后台并回收输出', group: '任务与协作' },
    { key: 'subagent', module: '@deepseek-ai/dsh-tool-subagent', label: '子代理', note: '把独立子任务派给子代理', group: '任务与协作' },
    { key: 'workflow', module: '@deepseek-ai/dsh-tool-workflow', label: '流程编排', note: '多代理 fan-out 编排脚本', group: '任务与协作' },
    { key: 'web', module: '@deepseek-ai/dsh-tool-web', label: '联网', note: 'web_search / web_fetch', group: '信息与平台' },
    { key: 'skill', module: '@deepseek-ai/dsh-tool-skill', label: '技能', note: '按需加载技能说明', group: '信息与平台' },
    { key: 'working-directory', module: '@deepseek-ai/dsh-tool-working-directory', label: '工作目录', note: '读取与切换会话工作目录', group: '信息与平台' },
    { key: 'cordis-inspect', module: '@deepseek-ai/dsh-tool-cordis/host', label: '运行时探测', note: '只读查询服务/事件/槽位契约', group: '信息与平台' },
    { key: 'plugin-manager', module: '@deepseek-ai/dsh-plugin-manager/tools', label: '插件管理', note: '安装/启停插件；高危，默认不勾', group: '平台管理' },
];
const KNOWN_BY_MODULE = new Map(TOOL_CATALOG.map((entry) => [entry.module, entry]));
function homeDir() {
    return process.env['DSH_HOME'] ?? join(homedir(), '.dsh');
}
function stateDir() {
    return join(homeDir(), 'dsh-suite');
}
export function catalogPath() {
    return join(stateDir(), 'agent-catalog.json');
}
/** profile 目录：优先 DSH_PROFILE_DIR，否则 $DSH_HOME/profiles/$DSH_PROFILE。 */
function profileDir() {
    const dir = process.env['DSH_PROFILE_DIR'];
    if (typeof dir === 'string' && dir.trim() !== '')
        return dir;
    const profile = process.env['DSH_PROFILE'] ?? 'desktop';
    return join(homeDir(), 'profiles', profile);
}
const PROFILE_SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies'];
function looksLikeToolPackage(name) {
    if (name.startsWith('@deepseek-ai/dsh-tool'))
        return true;
    if (/(^|\/)dsh-tool-/.test(name))
        return true;
    if (name.includes('dsh-plugin-manager'))
        return true;
    return false;
}
/** 从 profile 的 package.json 扫出工具插件包名（去重排序）。 */
export function discoverToolPackages() {
    const file = join(profileDir(), 'package.json');
    if (!existsSync(file))
        return [];
    let data;
    try {
        data = JSON.parse(readFileSync(file, 'utf8'));
    }
    catch {
        return [];
    }
    if (data === null || typeof data !== 'object')
        return [];
    const names = new Set();
    for (const section of PROFILE_SECTIONS) {
        const bucket = data[section];
        if (bucket === null || typeof bucket !== 'object')
            continue;
        for (const name of Object.keys(bucket)) {
            if (looksLikeToolPackage(name))
                names.add(name);
        }
    }
    return [...names].sort();
}
function keyFromModule(module) {
    const bare = module.replace(/^@[^/]+\//, '');
    const trimmed = bare
        .replace(/^dsh-tool-/, '')
        .replace(/^dsh-/, '')
        .replace(/\/tools$/, '')
        .replace(/\/host$/, '');
    const key = trimmed.replace(/[^a-zA-Z0-9-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
    return key === '' ? 'tool' : key;
}
function groupFor(module) {
    const known = KNOWN_BY_MODULE.get(module);
    if (known !== undefined)
        return known.group;
    const key = keyFromModule(module);
    if (/fs|read|write|edit|glob|grep|patch/.test(key))
        return '文件与命令';
    if (/bash|pwsh|shell|jobs|todo|subagent|workflow|skill/.test(key))
        return '任务与协作';
    if (/web|search|fetch|browser|mcp|working|inspect|cordis/.test(key))
        return '信息与平台';
    if (/plugin|manager|admin/.test(key))
        return '平台管理';
    return '其他';
}
function isEntry(value) {
    if (value === null || typeof value !== 'object')
        return false;
    const item = value;
    return typeof item['key'] === 'string' && typeof item['module'] === 'string' && typeof item['label'] === 'string' && typeof item['group'] === 'string';
}
let cache;
/** 读目录：优先落盘文件，否则用默认值；2 秒内复用缓存。 */
export function loadCatalog(force = false) {
    if (!force && cache !== undefined && Date.now() - cache.at < 2000)
        return cache.entries;
    let entries = TOOL_CATALOG;
    const file = catalogPath();
    if (existsSync(file)) {
        try {
            const raw = JSON.parse(readFileSync(file, 'utf8'));
            const list = Array.isArray(raw.entries) ? raw.entries.filter(isEntry) : [];
            if (list.length > 0)
                entries = list;
        }
        catch {
            entries = TOOL_CATALOG;
        }
    }
    cache = { at: Date.now(), entries };
    return entries;
}
export function saveCatalog(entries) {
    mkdirSync(stateDir(), { recursive: true });
    const payload = { version: 1, updatedAt: new Date().toISOString(), entries };
    const tmp = catalogPath() + '.tmp';
    writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
    renameSync(tmp, catalogPath());
    cache = { at: Date.now(), entries };
}
/** 从 profile 扫真实工具插件包，补进目录并落盘（不删旧项，避免历史草稿失效）。 */
export function refreshCatalog(options = {}) {
    const current = loadCatalog(true).map(withSource);
    const byModule = new Map(current.map((entry) => [entry.module, entry]));
    const keys = new Set(current.map((entry) => entry.key));
    const added = [];
    for (const module of discoverToolPackages()) {
        if (byModule.has(module))
            continue;
        const known = KNOWN_BY_MODULE.get(module);
        if (known !== undefined) {
            byModule.set(module, known);
            keys.add(known.key);
            added.push(module);
            continue;
        }
        const base = keyFromModule(module);
        let key = base;
        let suffix = 2;
        while (keys.has(key)) {
            key = base + '-' + String(suffix);
            suffix += 1;
        }
        keys.add(key);
        byModule.set(module, {
            key,
            module,
            label: base,
            note: '来自 profile 的工具插件包 ' + module,
            group: groupFor(module),
            source: 'profile',
        });
        added.push(module);
    }
    let entries = [...byModule.values()];
    const removed = [];
    if (options.prune === true) {
        const present = new Set(discoverToolPackages());
        const used = new Set(options.usedKeys ?? []);
        entries = entries.filter((entry) => {
            const derived = entry.source === 'profile';
            if (!derived)
                return true;
            if (present.has(entry.module))
                return true;
            if (used.has(entry.key))
                return true;
            removed.push(entry.key);
            return false;
        });
    }
    saveCatalog(entries);
    return { entries, added, removed, total: entries.length, source: profileDir() };
}
/** 内置那 13 条（其余从 profile 扫出来的标 profile）。 */
function builtinModules() {
    return new Set(TOOL_CATALOG.map((entry) => entry.module));
}
function withSource(entry) {
    if (entry.source !== undefined)
        return entry;
    return { ...entry, source: builtinModules().has(entry.module) ? 'builtin' : 'profile' };
}
export function catalogEntry(key) {
    return loadCatalog().find((entry) => entry.key === key);
}
export function normalizeToolKeys(value) {
    const byKey = new Map(loadCatalog().map((entry) => [entry.key, entry]));
    if (!Array.isArray(value))
        return { keys: [], unknown: [] };
    const keys = [];
    const unknown = [];
    for (const item of value) {
        if (typeof item !== 'string')
            continue;
        const key = item.trim();
        if (key === '' || keys.includes(key))
            continue;
        if (byKey.has(key))
            keys.push(key);
        else
            unknown.push(key);
    }
    return { keys, unknown };
}
/** 按目录顺序输出，保证生成的 patch 稳定可 diff。 */
export function orderedEntries(keys) {
    return loadCatalog().filter((entry) => keys.includes(entry.key));
}
export function groupedCatalog(entries = loadCatalog()) {
    const groups = [];
    for (const entry of entries) {
        const bucket = groups.find((item) => item.group === entry.group);
        if (bucket === undefined)
            groups.push({ group: entry.group, entries: [entry] });
        else
            bucket.entries.push(entry);
    }
    const rank = (group) => {
        const index = GROUP_ORDER.indexOf(group);
        return index < 0 ? GROUP_ORDER.length : index;
    };
    return groups.sort((a, b) => rank(a.group) - rank(b.group));
}

/**
 * 预设的业务面：校验（design）→ 生成 bundle（create）→ 列表。
 * 与另外两个包一致：design 只出草案不落盘，create 才写磁盘。
 */
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bundleDir, readState, stateDir, statePath, updateState } from './store.js';
import { catalogPath, groupedCatalog, normalizeToolKeys, refreshCatalog as refreshToolCatalog } from './catalog.js';
import { installHint, renderPackageJson, renderPatch, writeBundle } from './bundle.js';
import { appendEvent, readHistory } from './history.js';
import { lintPreset, summarizeLint } from './lint.js';
import { diffPreset, listVersions, readVersion, saveVersion, versionsDir } from './versions.js';
import { guardRemote } from './remoteGuard.js';
import { listTemplates, loadTemplate } from './templates.js';
/** 宿主自带的四个预设，同 id 会被覆盖 —— 只警告不拦（用户可能真想改）。 */
const SHIPPED_PRESETS = ['standard', 'ptc', 'minimal', 'cordis'];
function text(value) {
    return typeof value === 'string' ? value.trim() : '';
}
function num(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}
export function validate(input, existingIds) {
    const issues = [];
    const warnings = [];
    const id = text(input.id).toLowerCase();
    if (id === '')
        issues.push({ field: 'id', message: '缺少预设 id（小写字母、数字、连字符）' });
    else if (!/^[a-z0-9][a-z0-9-]*$/.test(id))
        issues.push({ field: 'id', message: 'id 只能是小写字母、数字、连字符，且以字母或数字开头' });
    else if (id.length > 40)
        issues.push({ field: 'id', message: 'id 最长 40 个字符' });
    else if (SHIPPED_PRESETS.includes(id))
        warnings.push('id「' + id + '」与宿主自带预设同名，安装后会覆盖它');
    const name = text(input.name);
    if (name === '')
        issues.push({ field: 'name', message: '缺少预设名称' });
    const persona = typeof input.persona === 'string' ? input.persona.trim() : '';
    if (persona === '')
        issues.push({ field: 'persona', message: '缺少系统提示词：它决定这个角色是谁、负责什么、不负责什么' });
    else if (persona.length < 20)
        warnings.push('系统提示词只有 ' + String(persona.length) + ' 个字符，建议写清职责与边界');
    const { keys, unknown } = normalizeToolKeys(input.tools);
    for (const key of unknown)
        issues.push({ field: 'tools', message: '未知工具项「' + key + '」，可选值见 suite_agent_catalog' });
    if (keys.length === 0)
        warnings.push('没有勾选任何工具包：这个预设将只有对话能力');
    const triggers = Array.isArray(input.triggers)
        ? input.triggers.filter((word) => typeof word === 'string').map((word) => word.trim()).filter((word) => word !== '').slice(0, 12)
        : [];
    if (triggers.length === 0)
        warnings.push('没有写路由触发词：派活时只能靠提示词里的一句话描述来匹配');
    const scope = text(input.scope).toLowerCase() === 'shared' ? 'shared' : 'private';
    if (scope === 'shared')
        warnings.push('共享预设：共享成员创建时会被协同层拦下并登记待审批草稿，需工作区所有者批准');
    const order = num(input.order, 900);
    if (order < 0 || order > 9999)
        issues.push({ field: 'order', message: 'order 应在 0–9999 之间' });
    const existing = existingIds.includes(id);
    if (existing)
        warnings.push('已存在同 id 预设「' + id + '」，create 时需要 force=true 才会覆盖');
    const draft = {
        id,
        name,
        description: text(input.description),
        order,
        persona,
        boundaries: typeof input.boundaries === 'string' ? input.boundaries.trim() : '',
        tools: keys,
        triggers,
        scope,
        createdAt: '',
        updatedAt: '',
    };
    return { ok: issues.length === 0, ready: issues.length === 0, draft, issues, warnings, existing };
}
export async function design(input) {
    const state = await readState();
    const result = validate(input, state.presets.map((item) => item.id));
    return { ...result, lint: teamLint(result.draft, state.presets, result.draft.id) };
}
/** 组内体检：单人规则 + 与团队现有预设的 order 撞车 / 工具包重叠。 */
export function teamLint(draft, presets, ignoreId) {
    const issues = lintPreset(draft);
    const others = presets.filter((item) => item.id !== ignoreId);
    const sameOrder = others.filter((item) => item.order === draft.order);
    if (sameOrder.length > 0) {
        issues.push({
            level: 'info',
            code: 'order-duplicate',
            field: 'order',
            message: '和 ' + sameOrder.map((item) => item.id).join('、') + ' 的 order 都是 ' + draft.order + '（列表顺序会不稳定）',
            hint: '错开几十，或按「统筹 < 规格 < 实现 < 测试」排',
        });
    }
    const mine = new Set(draft.tools);
    for (const other of others) {
        const shared = other.tools.filter((tool) => mine.has(tool));
        if (shared.length === 0)
            continue;
        const overlap = Math.round((shared.length / Math.max(mine.size, other.tools.length)) * 100);
        if (overlap >= 80) {
            issues.push({
                level: 'warn',
                code: 'tool-overlap',
                field: 'tools',
                message: '和 ' + other.id + '（' + other.name + '）重叠 ' + overlap + '%：' + shared.join('、'),
                hint: '两个角色做的事几乎一样，考虑合并，或在提示词里写清各自负责哪一段',
            });
        }
    }
    return issues;
}
export async function create(input) {
    await guardRemote("suite_agent_create", input);
    const force = input.force === true;
    const state = await readState();
    const result = validate(input, state.presets.map((item) => item.id));
    if (!result.ready) {
        throw new Error('预设校验未通过：' + result.issues.map((issue) => issue.field + ' — ' + issue.message).join('；'));
    }
    if (result.existing && !force) {
        throw new Error('已存在同 id 预设「' + result.draft.id + '」；要覆盖请传 force=true');
    }
    const now = new Date().toISOString();
    const preset = await updateState((draftState) => {
        const previous = draftState.presets.find((item) => item.id === result.draft.id);
        const next = {
            ...result.draft,
            createdAt: previous?.createdAt !== undefined && previous.createdAt !== '' ? previous.createdAt : now,
            updatedAt: now,
        };
        draftState.presets = draftState.presets.filter((item) => item.id !== next.id).concat(next);
        return next;
    });
    const written = await writeBundle(preset);
    await saveVersion(preset, result.existing ? 'update' : 'create');
    await appendEvent({
        at: now,
        action: result.existing ? 'update' : 'create',
        id: preset.id,
        name: preset.name,
        scope: preset.scope,
        tools: preset.tools,
    });
    return {
        ok: true,
        preset,
        dir: written.dir,
        files: written.files,
        hint: installHint(written.dir),
        warnings: result.warnings,
    };
}
/**
 * 更新已有预设：未传的字段沿用旧值，其余按同一套规则重新校验，然后重写 bundle。
 *
 * 与 create 的区别：create 是「新建或（force）覆盖」，update 必须预设已存在，且不会
 * 因为 id 重复而报错 —— 编辑场景下 id 就是它自己。
 */
export async function update(input) {
    await guardRemote("suite_agent_update", input);
    const state = await readState();
    const id = text(input.id).toLowerCase();
    if (id === '')
        throw new Error('缺少预设 id');
    const previous = state.presets.find((item) => item.id === id);
    if (!previous)
        throw new Error('没有 id 为「' + id + '」的预设；新建请用 suite_agent_create');
    const merged = {
        id,
        name: input.name !== undefined ? input.name : previous.name,
        description: input.description !== undefined ? input.description : previous.description,
        order: input.order !== undefined ? input.order : previous.order,
        persona: input.persona !== undefined ? input.persona : previous.persona,
        boundaries: input.boundaries !== undefined ? input.boundaries : previous.boundaries,
        tools: input.tools !== undefined ? input.tools : previous.tools,
        triggers: input.triggers !== undefined ? input.triggers : previous.triggers,
        scope: input.scope !== undefined ? input.scope : previous.scope,
    };
    const result = validate(merged, state.presets.filter((item) => item.id !== id).map((item) => item.id));
    if (!result.ready) {
        throw new Error('预设校验未通过：' + result.issues.map((issue) => issue.field + ' — ' + issue.message).join('；'));
    }
    const now = new Date().toISOString();
    const preset = await updateState((draftState) => {
        const next = {
            ...result.draft,
            createdAt: previous.createdAt !== '' ? previous.createdAt : now,
            updatedAt: now,
        };
        draftState.presets = draftState.presets.filter((item) => item.id !== next.id).concat(next);
        return next;
    });
    const written = await writeBundle(preset);
    await saveVersion(preset, 'update');
    await appendEvent({
        at: now,
        action: 'update',
        id: preset.id,
        name: preset.name,
        scope: preset.scope,
        tools: preset.tools,
    });
    return {
        ok: true,
        preset,
        dir: written.dir,
        files: written.files,
        hint: installHint(written.dir),
        warnings: result.warnings,
    };
}
export async function remove(id) {
    await guardRemote("suite_agent_remove", { id });
    const key = id.trim().toLowerCase();
    if (key === '')
        throw new Error('缺少预设 id');
    const state = await readState();
    const before = state.presets.find((item) => item.id === key);
    if (!before)
        throw new Error('没有 id 为「' + key + '」的预设');
    await updateState((draftState) => {
        draftState.presets = draftState.presets.filter((item) => item.id !== key);
    });
    const dir = bundleDir(key);
    let dirRemoved = dir;
    try {
        await rm(dir, { recursive: true, force: true });
    }
    catch (error) {
        console.warn('[dsh-suite-agent] 删除 bundle 目录失败（记录已移除）：' + String(error));
        dirRemoved = '';
    }
    await appendEvent({ at: new Date().toISOString(), action: 'remove', id: key, name: before.name, scope: before.scope, note: dirRemoved === '' ? 'bundle 目录删除失败' : '' });
    return { ok: true, removed: key, dir: dirRemoved };
}
/** 批量改资产范围：把若干预设（或全部）一次设成 shared / private。 */
export async function setScopes(input) {
    const scope = text(input.scope).toLowerCase() === 'shared' ? 'shared' : 'private';
    const all = input.all === true;
    const wanted = Array.isArray(input.ids) ? input.ids.map((item) => text(item).toLowerCase()).filter((item) => item !== '') : [];
    if (!all && wanted.length === 0)
        throw new Error('没有选中任何预设；传 ids 数组，或传 all: true 改全部');
    const state = await readState();
    const known = new Set(state.presets.map((item) => item.id));
    const targets = all ? state.presets.map((item) => item.id) : wanted.filter((id) => known.has(id));
    const skipped = all ? [] : wanted.filter((id) => !known.has(id));
    if (targets.length === 0)
        throw new Error('选中的 id 都不存在：' + wanted.join('、'));
    const now = new Date().toISOString();
    const updated = await updateState((draftState) => {
        const touched = [];
        draftState.presets = draftState.presets.map((item) => {
            if (targets.indexOf(item.id) < 0)
                return item;
            touched.push(item.id);
            return { ...item, scope, updatedAt: now };
        });
        return touched;
    });
    // 共享/私有只是一条声明，但 bundle 里的 description 会带上，保持文件与状态一致
    for (const preset of state.presets) {
        if (updated.indexOf(preset.id) < 0)
            continue;
        const next = { ...preset, scope, updatedAt: now };
        try {
            await writeBundle(next);
        }
        catch {
            // bundle 目录被删过就当无事发生；状态已经改好
        }
    }
    return { ok: true, scope, updated, skipped };
}
export function catalog() {
    return { groups: groupedCatalog(), path: catalogPath() };
}
/** 从 profile 扫真实工具插件包，补进目录并落盘。 */
export async function refreshCatalog(options = {}) {
    const state = await readState();
    const usedKeys = new Set();
    for (const preset of state.presets)
        for (const key of preset.tools)
            usedKeys.add(key);
    const result = refreshToolCatalog({ prune: options.prune === true, usedKeys: [...usedKeys] });
    return {
        groups: groupedCatalog(result.entries),
        added: result.added,
        removed: result.removed,
        total: result.total,
        source: result.source,
        path: catalogPath(),
    };
}
/** 结构化路由索引：触发词 → 预设，用于「这句话该派给谁」。 */
export function routesIndex(presets) {
    return presets.map((preset) => ({
        id: preset.id,
        name: preset.name,
        order: preset.order,
        triggers: preset.triggers ?? [],
    }));
}
/** 按触发词打分匹配前 N 个候选（命中触发词 +3，命中名字 +2，都没命中按 order 兜底）。 */
export function matchRoute(presets, text, limit = 3) {
    const needle = text.trim().toLowerCase();
    const scored = presets.map((preset) => {
        const hits = [];
        let score = 0;
        for (const word of preset.triggers ?? []) {
            if (word !== '' && needle.includes(word.toLowerCase())) {
                score += 3;
                hits.push(word);
            }
        }
        if (preset.name !== '' && needle.includes(preset.name.toLowerCase())) {
            score += 2;
            hits.push(preset.name);
        }
        return { id: preset.id, name: preset.name, order: preset.order, score, hits };
    });
    scored.sort((a, b) => (b.score - a.score) || (a.order - b.order));
    const top = scored.filter((item) => item.score > 0).slice(0, limit);
    const fallback = scored.slice(0, limit);
    return top.length > 0 ? top : fallback;
}
/** profile 目录：优先 DSH_PROFILE_DIR，否则 $DSH_HOME/profiles/$DSH_PROFILE。 */
export function profileDir() {
    const direct = text(process.env['DSH_PROFILE_DIR']);
    if (direct !== '')
        return direct;
    const home = text(process.env['DSH_HOME']) || join(process.env['USERPROFILE'] || process.env['HOME'] || '.', '.dsh');
    const profile = text(process.env['DSH_PROFILE']) || 'desktop';
    return join(home, 'profiles', profile);
}
/** 已装进 profile 的预设 id（profile 的 package.json 里出现 @local/dsh-preset-<id> 即算装上）。 */
export async function installedIds() {
    try {
        const raw = await readFile(join(profileDir(), 'package.json'), 'utf8');
        const pkg = JSON.parse(raw);
        const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        const ids = new Set();
        for (const name of Object.keys(deps)) {
            const hit = /^@local\/dsh-preset-(.+)$/.exec(name);
            if (hit !== null && hit[1] !== undefined)
                ids.add(hit[1]);
        }
        return ids;
    }
    catch {
        return new Set();
    }
}
async function isDir(path) {
    try {
        return (await stat(path)).isDirectory();
    }
    catch {
        return false;
    }
}
/** 一个预设的磁盘与安装状态：bundle 目录在不在、两个文件是否对得上、有没有装进 profile。 */
export async function statusOf(preset, installed) {
    const dir = bundleDir(preset.id);
    const dirExists = await isDir(dir);
    let packageOk = false;
    let patchOk = false;
    if (dirExists) {
        try {
            const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
            packageOk = Boolean(pkg && pkg.name === '@local/dsh-preset-' + preset.id && pkg['dsh'] && pkg['dsh']['bundle']);
        }
        catch {
            packageOk = false;
        }
        try {
            const patch = await readFile(join(dir, 'cordis.patch.yml'), 'utf8');
            patchOk = patch.indexOf('preset-' + preset.id) >= 0 && patch.indexOf(preset.persona.slice(0, 24)) >= 0;
        }
        catch {
            patchOk = false;
        }
    }
    return { dir, dirExists, packageOk, patchOk, installed: installed.has(preset.id) };
}
/** 体检：把「状态里有但磁盘上没有」「装了但状态里没有」「patch 与 persona 不一致」都挑出来。 */
export async function diagnose() {
    const state = await readState();
    const installed = await installedIds();
    const issues = [];
    const known = new Set();
    for (const preset of state.presets) {
        known.add(preset.id);
        const status = await statusOf(preset, installed);
        if (!status.dirExists)
            issues.push({ level: 'error', id: preset.id, message: 'bundle 目录不存在：' + status.dir });
        else {
            if (!status.packageOk)
                issues.push({ level: 'error', id: preset.id, message: 'package.json 缺失或 name 不是 @local/dsh-preset-' + preset.id });
            if (!status.patchOk)
                issues.push({ level: 'warn', id: preset.id, message: 'cordis.patch.yml 与状态里的 persona 对不上（可能改过没重新生成）' });
        }
        if (status.installed === false)
            issues.push({ level: 'warn', id: preset.id, message: '还没装进 profile：' + installHint(status.dir) });
    }
    for (const id of installed) {
        if (!known.has(id))
            issues.push({ level: 'warn', id, message: 'profile 里装着这个预设，但状态里没有（可能是手工装的，或状态文件被删过）' });
    }
    return { ok: issues.length === 0, profile: profileDir(), count: issues.length, issues, installed: [...installed].sort() };
}
export async function snapshot() {
    const state = await readState();
    const installed = await installedIds();
    const presets = [];
    for (const preset of state.presets.slice().sort((left, right) => left.order - right.order)) {
        const status = await statusOf(preset, installed);
        presets.push({
            id: preset.id,
            name: preset.name,
            description: preset.description,
            order: preset.order,
            persona: preset.persona,
            boundaries: preset.boundaries,
            tools: preset.tools,
            triggers: preset.triggers ?? [],
            scope: preset.scope,
            createdAt: preset.createdAt,
            updatedAt: preset.updatedAt,
            dir: status.dir,
            dirExists: status.dirExists,
            packageOk: status.packageOk,
            patchOk: status.patchOk,
            installed: status.installed,
        });
    }
    return {
        path: statePath(),
        bundleRoot: bundleDir('.').replace(/[\\/]\.$/, ''),
        profile: profileDir(),
        catalog: groupedCatalog(),
        catalogPath: catalogPath(),
        presets,
        counts: {
            presets: state.presets.length,
            shared: state.presets.filter((item) => item.scope === 'shared').length,
            installed: presets.filter((item) => item.installed).length,
            broken: presets.filter((item) => !item.dirExists || !item.packageOk || !item.patchOk).length,
        },
    };
}
/** 导出一个预设的完整定义（不含运行期状态）。 */
export function exportOne(preset) {
    return {
        id: preset.id,
        name: preset.name,
        description: preset.description,
        order: preset.order,
        persona: preset.persona,
        boundaries: preset.boundaries,
        tools: preset.tools,
        triggers: preset.triggers ?? [],
        scope: preset.scope,
    };
}
export async function exportPresets(ids, withHistory) {
    const state = await readState();
    const wanted = Array.isArray(ids) ? ids.map((item) => text(item).toLowerCase()).filter((item) => item !== '') : [];
    const picked = wanted.length === 0 ? state.presets : state.presets.filter((item) => wanted.indexOf(item.id) >= 0);
    if (picked.length === 0)
        throw new Error('没有可导出的预设');
    const base = { ok: true, exportedAt: new Date().toISOString(), version: 1, presets: picked.map((item) => exportOne(item)) };
    if (withHistory !== true)
        return base;
    const history = {};
    for (const item of picked) {
        const versions = await listVersions(item.id);
        const rows = [];
        for (const meta of versions) {
            const detail = await readVersion(item.id, meta.version);
            if (detail !== undefined)
                rows.push(detail);
        }
        history[item.id] = rows;
    }
    return { ...base, history };
}
/** 基线模板：给「从零写」一条不那么空的起点。 */
export function templates() {
    return { ok: true, templates: listTemplates() };
}
export function templateOf(key) {
    return { ok: true, template: loadTemplate(key) };
}
/** 导入：接受导出的 JSON（单个对象 / 数组 / {presets:[...]}），逐条校验后写入。 */
export async function importPresets(input) {
    await guardRemote("suite_agent_import", input);
    let raw = input.payload;
    if (typeof raw === 'string') {
        try {
            raw = JSON.parse(raw);
        }
        catch (error) {
            throw new Error('导入内容不是合法 JSON：' + (error instanceof Error ? error.message : String(error)));
        }
    }
    if (raw === null || raw === undefined)
        throw new Error('缺少导入内容');
    const list = Array.isArray(raw) ? raw : Array.isArray(raw.presets) ? raw.presets : [raw];
    if (list.length === 0)
        throw new Error('导入内容是空列表');
    const state = await readState();
    const existing = state.presets.map((item) => item.id);
    const rawMode = text(input.mode).toLowerCase();
    const mode = rawMode === 'skip' || rawMode === 'rename' || rawMode === 'overwrite' ? rawMode : input.force === true ? 'overwrite' : 'reject';
    const dryRun = input.dryRun === true;
    const planned = [];
    const issues = [];
    for (const item of list) {
        if (item === null || typeof item !== 'object') {
            issues.push('有一项不是对象，已跳过');
            continue;
        }
        const source = item;
        const result = validate({
            id: source['id'],
            name: source['name'],
            description: source['description'],
            order: source['order'],
            persona: source['persona'],
            boundaries: source['boundaries'],
            tools: source['tools'],
            triggers: source['triggers'],
            scope: source['scope'],
        }, existing);
        if (!result.ready) {
            issues.push(String(source['id'] ?? '(无 id)') + '：' + result.issues.map((issue) => issue.field + ' — ' + issue.message).join('；'));
            continue;
        }
        let overwrite = existing.indexOf(result.draft.id) >= 0;
        if (overwrite && mode === 'skip') {
            issues.push(result.draft.id + '：已存在，按 skip 跳过');
            continue;
        }
        if (overwrite && mode === 'reject') {
            issues.push(result.draft.id + '：已存在同名预设（要覆盖传 mode=overwrite，要跳过传 mode=skip，要保留两份传 mode=rename）');
            continue;
        }
        if (overwrite && mode === 'rename') {
            let suffix = 2;
            while (existing.indexOf(result.draft.id + '-' + suffix) >= 0)
                suffix += 1;
            const renamed = result.draft.id + '-' + suffix;
            result.draft.id = renamed;
            result.draft.name = result.draft.name + '（副本 ' + suffix + '）';
            overwrite = false;
        }
        existing.push(result.draft.id);
        planned.push({ draft: result.draft, action: overwrite ? 'overwrite' : 'create', warnings: result.warnings, sourceId: text(source['id']).toLowerCase() });
    }
    if (dryRun) {
        return { ok: issues.length === 0, dryRun: true, planned: planned.map((item) => ({ id: item.draft.id, action: item.action, name: item.draft.name, warnings: item.warnings })), issues };
    }
    if (planned.length === 0) {
        if (mode === 'skip')
            return { ok: true, imported: [], skipped: true, issues };
        throw new Error('没有一条能导入：\n' + issues.join('\n'));
    }
    const now = new Date().toISOString();
    const created = [];
    await updateState((draftState) => {
        for (const item of planned) {
            const previous = draftState.presets.find((preset) => preset.id === item.draft.id);
            const next = {
                ...item.draft,
                createdAt: item.action === 'overwrite' && previous ? previous.createdAt : now,
                updatedAt: now,
            };
            draftState.presets = draftState.presets.filter((preset) => preset.id !== next.id).concat(next);
            created.push(next.id);
        }
    });
    for (const id of created) {
        const preset = (await readState()).presets.find((item) => item.id === id);
        if (preset) {
            await writeBundle(preset);
            await saveVersion(preset, 'import');
            await appendEvent({ at: now, action: 'import', id: preset.id, name: preset.name, scope: preset.scope, tools: preset.tools });
        }
    }
    // 导出的包若带版本历史，也一并落进本地快照目录（只写文件，不参与当前草稿）
    const rawHistory = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw['history'] : undefined;
    const originOf = new Map();
    for (const item of planned)
        originOf.set(item.draft.id, item.sourceId);
    let restoredVersions = 0;
    if (rawHistory !== null && typeof rawHistory === 'object') {
        for (const id of created) {
            const historyKey = originOf.get(id) !== undefined && rawHistory[originOf.get(id)] !== undefined ? originOf.get(id) : id;
            const rows = rawHistory[historyKey];
            if (!Array.isArray(rows))
                continue;
            const dir = versionsDir(id);
            for (const row of rows) {
                if (row === null || typeof row !== 'object')
                    continue;
                const item = row;
                const version = text(item['version']).replace(/[^0-9A-Za-z]/g, '');
                const preset = item['preset'];
                if (version === '' || preset === null || typeof preset !== 'object')
                    continue;
                try {
                    await mkdir(dir, { recursive: true });
                    await writeFile(join(dir, version + '.json'), JSON.stringify({ version, savedAt: text(item['savedAt']), reason: 'import', preset }, null, 2), 'utf8');
                    restoredVersions += 1;
                }
                catch {
                    // 单个快照写失败不影响导入结果
                }
            }
        }
    }
    return { ok: true, imported: created, issues, restoredVersions, dirs: created.map((id) => bundleDir(id)) };
}
export function readDraft(id) {
    return readState().then((state) => state.presets.find((item) => item.id === id.trim().toLowerCase()));
}
/** 批量删除：逐个删，失败的记进 failed 而不是整批回滚。 */
export async function removeMany(ids) {
    await guardRemote("suite_agent_remove_many", { ids });
    const wanted = Array.isArray(ids) ? ids.map((item) => text(item).toLowerCase()).filter((item) => item !== '') : [];
    if (wanted.length === 0)
        throw new Error('没有选中任何预设；传 ids 数组');
    const removed = [];
    const failed = [];
    for (const id of wanted) {
        try {
            await remove(id);
            removed.push(id);
        }
        catch (error) {
            failed.push({ id, message: error instanceof Error ? error.message : String(error) });
        }
    }
    return { ok: failed.length === 0, removed, failed };
}
/** 复制一个已有预设成新 id，便于「在别人基础上改」。 */
export async function clonePreset(input) {
    await guardRemote("suite_agent_clone", input);
    const from = text(input.from).toLowerCase();
    if (from === '')
        throw new Error('缺少来源预设 id（from）');
    const state = await readState();
    const source = state.presets.find((item) => item.id === from);
    if (!source)
        throw new Error('没有 id 为「' + from + '」的预设');
    const to = text(input.to).toLowerCase() === '' ? from + '-copy' : text(input.to).toLowerCase();
    const name = text(input.name) === '' ? source.name + '（副本）' : text(input.name);
    const result = await create({
        id: to,
        name,
        description: source.description,
        order: source.order,
        persona: source.persona,
        boundaries: source.boundaries,
        tools: source.tools,
        triggers: source.triggers,
        scope: source.scope,
        force: input.force === true,
    });
    await appendEvent({ at: new Date().toISOString(), action: 'clone', id: result.preset.id, name: result.preset.name, scope: result.preset.scope, tools: result.preset.tools, note: '复制自 ' + from });
    return result;
}
/** 能力冲撞：新预设与已有预设的工具包重叠度（重叠越多，职责越可能打架）。 */
export async function conflictsOf(tools) {
    const wanted = Array.isArray(tools) ? tools.map((item) => text(item)).filter((item) => item !== '') : [];
    if (wanted.length === 0)
        return { ok: true, checked: 0, conflicts: [] };
    const state = await readState();
    const mine = new Set(wanted);
    const conflicts = [];
    for (const preset of state.presets) {
        const sharedTools = preset.tools.filter((tool) => mine.has(tool));
        if (sharedTools.length === 0)
            continue;
        conflicts.push({
            id: preset.id,
            name: preset.name,
            sharedTools,
            overlap: Math.round((sharedTools.length / Math.max(mine.size, preset.tools.length)) * 100),
        });
    }
    conflicts.sort((a, b) => b.overlap - a.overlap || b.sharedTools.length - a.sharedTools.length);
    return { ok: true, checked: state.presets.length, conflicts: conflicts.slice(0, 10) };
}
/** 变更历史：最近 N 条（最新在前）+ 文件位置。 */
export async function historySnapshot(limit = 50) {
    const events = await readHistory(limit);
    return { ok: true, count: events.length, path: historyPathLabel(), events };
}
function historyPathLabel() {
    return join(stateDir(), 'agent-history.jsonl');
}
/** 版本时间线：某预设存过的快照（不含正文），最新在前。 */
export async function versionsOf(id) {
    const key = text(id).toLowerCase();
    if (key === '')
        throw new Error('缺少预设 id');
    const state = await readState();
    const preset = state.presets.find((item) => item.id === key);
    if (!preset)
        throw new Error('没有 id 为「' + key + '」的预设');
    const versions = await listVersions(key);
    return { ok: true, id: key, dir: join(stateDir(), 'agent-versions', key), count: versions.length, versions };
}
/** 看某一版与当前差在哪：字段级 before/after。 */
export async function versionDetail(id, version) {
    const key = text(id).toLowerCase();
    const stamp = text(version);
    if (key === '' || stamp === '')
        throw new Error('需要 id 与 version');
    const state = await readState();
    const current = state.presets.find((item) => item.id === key);
    if (!current)
        throw new Error('没有 id 为「' + key + '」的预设');
    const snapshot = await readVersion(key, stamp);
    if (!snapshot)
        throw new Error('没有版本「' + stamp + '」（用 suite_agent_versions 看有哪些）');
    const changes = diffPreset(current, snapshot.preset);
    return { ok: true, id: key, version: snapshot.version, savedAt: snapshot.savedAt, reason: snapshot.reason, changes, preset: snapshot.preset };
}
/** 回滚到某一版：把它当成一次正常更新写回（会重新校验、重写 bundle、留新快照）。 */
export async function rollbackPreset(input) {
    await guardRemote("suite_agent_rollback", input);
    const detail = await versionDetail(input.id, input.version);
    const result = await update({
        id: detail.id,
        name: detail.preset.name,
        description: detail.preset.description,
        order: detail.preset.order,
        persona: detail.preset.persona,
        boundaries: detail.preset.boundaries,
        tools: detail.preset.tools,
        scope: detail.preset.scope,
    });
    await saveVersion(result.preset, 'rollback');
    await appendEvent({ at: new Date().toISOString(), action: 'update', id: result.preset.id, name: result.preset.name, scope: result.preset.scope, tools: result.preset.tools, note: '回滚到 ' + detail.version });
    return { ...result, rolledBackTo: detail.version, changes: detail.changes };
}
/** 只体检不写盘：给表单实时用。 */
export async function lintOnly(input) {
    const state = await readState();
    const result = validate(input, state.presets.filter((item) => item.id !== text(input.id).toLowerCase()).map((item) => item.id));
    const issues = teamLint(result.draft, state.presets, result.draft.id);
    return { ok: true, ready: result.ready, issues: result.issues, warnings: result.warnings, lint: issues, counts: summarizeLint(issues) };
}
/** 预览：不写盘，返回将要落盘的两个文件的完整内容。 */
export async function previewPatch(input) {
    const state = await readState();
    const result = await design(input);
    const lint = teamLint(result.draft, state.presets, text(input.id));
    return {
        ok: result.ok,
        ready: result.ready,
        dir: bundleDir(result.draft.id === '' ? 'preview' : result.draft.id),
        packageJson: renderPackageJson(result.draft),
        patch: renderPatch(result.draft),
        issues: result.issues,
        lint: lint,
    };
}
/** 排序：按传入的 id 顺序重排 order（800 起步、步长 10），未列出的保持原样追加在后。 */
export async function reorderPresets(input) {
    await guardRemote("suite_agent_reorder", input);
    const ids = Array.isArray(input.ids) ? input.ids.map((item) => text(item).toLowerCase()).filter((item) => item !== '') : [];
    if (ids.length === 0)
        throw new Error('没有收到顺序；传 ids 数组（按新顺序排列）');
    const order = [];
    await updateState((state) => {
        const byId = new Map(state.presets.map((preset) => [preset.id, preset]));
        const missing = ids.filter((id) => !byId.has(id));
        if (missing.length > 0)
            throw new Error('这些 id 不存在：' + missing.join('、'));
        const now = new Date().toISOString();
        let next = 800;
        for (const id of ids) {
            const preset = byId.get(id);
            preset.order = next;
            preset.updatedAt = now;
            order.push({ id, order: next });
            next += 10;
        }
        for (const preset of state.presets) {
            if (ids.indexOf(preset.id) >= 0)
                continue;
            preset.order = next;
            next += 10;
        }
        state.presets = state.presets.slice().sort((left, right) => left.order - right.order);
    });
    for (const item of order) {
        const preset = (await readState()).presets.find((one) => one.id === item.id);
        await appendEvent({ at: new Date().toISOString(), action: 'update', id: item.id, name: preset ? preset.name : item.id, note: '调整排序 → order ' + item.order });
    }
    return { ok: true, order };
}

/**
 * 知识库的业务面：设计草案 / 建库 / 索引 / 咨询 / 入库。
 *
 * 关键纪律（来自协同层的建库纪律）：
 *   1. kb_design 只出草案，不写盘；用户确认后才 kb_create。
 *   2. kb_create 遇到已有条目的库默认拒绝，避免把现有库覆盖成空壳。
 *   3. 写入一律限制在库根内（safeEntryPath），条目路径不允许 ..
 */
import { appendAudit, readAudit } from './audit.js';
import { existsSync } from 'node:fs';
import { readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { guardRemote } from './remoteGuard.js';
import { atomicWrite, configPath, consult, ensureDir, INDEX_FILE, ARCHIVE_DIR, isInside, listArchived, listEntries, listRevisions, normRel, parseFrontMatter, readConfig, readEntryBody, readRevision, renderEntry, requireRoot, safeEntryPath, saveRevision, writeConfig, } from './kb.js';
const DEFAULT_CATEGORIES = ['通用'];
const MAX_CONTENT = 200_000;
const MAX_CATEGORY = 40;
function asString(value) {
    return typeof value === 'string' ? value.trim() : '';
}
function asStringList(value) {
    if (!Array.isArray(value))
        return [];
    return value
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim())
        .filter((item) => item !== '');
}
function dedupe(items) {
    return Array.from(new Set(items));
}
function cleanLabel(value) {
    return value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CATEGORY);
}
export async function design(input, options = {}) {
    const name = asString(input.name) || '未命名知识库';
    const description = asString(input.description) || '（未填写简介）';
    const permissions = input.permissions === 'shared' || input.permissions === 'readonly' ? input.permissions : 'private';
    const categories = dedupe((asStringList(input.categories).map(cleanLabel).filter((item) => item !== '')).concat(DEFAULT_CATEGORIES));
    const tags = dedupe(asStringList(input.tags));
    const root = asString(input.root);
    const conflicts = [];
    const willCreate = [];
    if (root !== '' && !isAbsolute(root))
        conflicts.push('库根必须是绝对路径：' + root);
    if (root !== '') {
        const info = await stat(root).catch(() => undefined);
        if (info !== undefined && !info.isDirectory())
            conflicts.push('库根已存在但不是目录：' + root);
        if (info?.isDirectory()) {
            const existing = await listEntries({ ...(await readConfig()), root });
            if (existing.length > 0 && options.allowExisting !== true) {
                conflicts.push('库根下已有 ' + existing.length + ' 篇条目；kb_create 默认拒绝覆盖（需显式 force=true）');
            }
            for (const category of categories) {
                if (!existsSync(join(resolve(root), category)))
                    willCreate.push(category + '/');
            }
        }
        else {
            for (const category of categories)
                willCreate.push(category + '/');
        }
    }
    willCreate.push(INDEX_FILE);
    const layout = [];
    layout.push(root === '' ? '（库根未指定）' : root);
    for (const category of categories)
        layout.push('  ' + category + '/');
    layout.push('  ' + INDEX_FILE);
    return {
        name,
        description,
        root,
        permissions,
        categories,
        tags,
        layout,
        template: '---\ntitle: 条目标题\ncategory: ' +
            (categories[0] ?? '通用') +
            '\ntags: [' +
            tags.slice(0, 3).join(', ') +
            ']\n---\n\n# 条目标题\n\n## 触发条件\n\n## 先做\n\n## 为什么\n\n## 违规症状\n',
        conflicts,
        willCreate,
        note: conflicts.length > 0
            ? '草案有冲突，先解决再建库。'
            : '草案可建：确认后调用 kb_create（共享库需要协同层审批）。',
    };
}
export async function create(input) {
    await guardRemote("kb_create", input);
    const plan = await design(input, { allowExisting: input.force === true });
    if (plan.conflicts.length > 0)
        throw new Error(plan.conflicts.join('；'));
    if (plan.root === '')
        throw new Error('kb_create 需要 root（库根绝对路径）');
    const force = input.force === true;
    const existing = await listEntries({ ...(await readConfig()), root: plan.root });
    if (existing.length > 0 && !force) {
        throw new Error('库根里已有 ' + existing.length + ' 篇条目，拒绝覆盖（确认要重建请传 force=true，并先自行备份）');
    }
    const created = [];
    await ensureDir(plan.root);
    created.push(plan.root);
    for (const category of plan.categories) {
        const dir = join(resolve(plan.root), category);
        await ensureDir(dir);
        created.push(dir);
    }
    const config = await writeConfig({
        name: plan.name,
        description: plan.description,
        root: plan.root,
        permissions: plan.permissions,
        categories: plan.categories,
        tags: plan.tags,
    });
    await rebuildIndex(config);
    created.push(join(resolve(plan.root), INDEX_FILE));
    const entries = await listEntries(config);
    await appendAudit({ action: 'create', path: config.root, title: config.name, ok: true, note: '分类 ' + config.categories.join('/') });
    return { config, created, entries: entries.length };
}
export async function addEntry(input) {
    await guardRemote("kb_add", input);
    const config = await readConfig(true);
    const root = await requireRoot(config);
    if (config.permissions === 'readonly')
        throw new Error('当前知识库是只读模式（permissions=readonly），不能写入');
    const title = asString(input.title);
    const content = typeof input.content === 'string' ? input.content : '';
    if (title === '')
        throw new Error('kb_add 需要 title');
    if (content.trim() === '')
        throw new Error('kb_add 需要 content（条目正文）');
    if (content.length > MAX_CONTENT)
        throw new Error('条目正文过大（上限 ' + MAX_CONTENT + ' 字符）');
    const category = cleanLabel(asString(input.category)) || '未分类';
    let rel = asString(input.path) !== '' ? normRel(asString(input.path)) : category + '/' + title.replace(/[\\/:*?"<>|]/g, ' ') + '.md';
    // append 且未指定 path：按标题（必要时加分类）定位已有条目，避免追加到新文件
    if (input.mode === 'append' && asString(input.path) === '') {
        const entries = await listEntries(config);
        const match = entries.find((item) => item.title === title && (asString(input.category) === '' || item.category === category)) ??
            entries.find((item) => item.title === title);
        if (match !== undefined)
            rel = match.path;
    }
    const absolute = safeEntryPath(root, rel);
    const exists = existsSync(absolute);
    if (input.mode === 'append' && exists) {
        const text = await readFile(absolute, 'utf8');
        const now = new Date().toISOString();
        const merged = text.replace(/^updated:.*$/m, 'updated: ' + now).trimEnd() + '\n\n' + content.trim() + '\n';
        await atomicWrite(absolute, merged);
    }
    else {
        if (exists) {
            const text = await readFile(absolute, 'utf8');
            const { meta } = parseFrontMatter(text);
            await atomicWrite(absolute, renderEntry({ title, category, tags: asStringList(input.tags), content, created: meta.created }));
        }
        else {
            await ensureDir(resolve(absolute, '..'));
            await atomicWrite(absolute, renderEntry({ title, category, tags: asStringList(input.tags), content }));
        }
    }
    await rebuildIndex(config);
    const entries = await listEntries(config);
    await appendAudit({ action: input.mode === 'append' ? 'append' : exists ? 'upsert' : 'add', path: rel, title, ok: true, note: '' });
    return { path: rel, created: !exists, entries: entries.length };
}
/** 按路径或标题定位一个已有条目；两条都给时以路径为准。 */
async function locateEntry(config, input) {
    const relPath = asString(input.path);
    const title = asString(input.title);
    const entries = await listEntries(config);
    if (relPath !== '') {
        const normalized = normRel(relPath);
        const hit = entries.find((item) => item.path === normalized);
        if (hit !== undefined)
            return hit;
        throw new Error('未找到条目：' + normalized);
    }
    if (title === '')
        throw new Error('需要 path 或 title 才能定位条目');
    const category = cleanLabel(asString(input.category));
    const hit = entries.find((item) => item.title === title && (category === '' || item.category === category)) ??
        entries.find((item) => item.title === title);
    if (hit === undefined)
        throw new Error('未找到标题为「' + title + '」的条目');
    return hit;
}
/**
 * 更新条目：改写标题/分类/标签/正文，可选搬到新路径（moveTo）。
 * 内容基于原文保留 created，只有显式传 content 才替换正文。
 */
export async function updateEntry(input) {
    await guardRemote("kb_update", input);
    const config = await readConfig(true);
    const root = await requireRoot(config);
    if (config.permissions === 'readonly')
        throw new Error('当前知识库是只读模式（permissions=readonly），不能写入');
    const entry = await locateEntry(config, input);
    const title = asString(input.title) !== '' ? asString(input.title) : entry.title;
    const category = cleanLabel(asString(input.category)) !== '' ? cleanLabel(asString(input.category)) : entry.category;
    const tags = Array.isArray(input.tags) ? asStringList(input.tags) : entry.tags;
    const source = await readEntryBody(config, entry.path);
    if (source === undefined)
        throw new Error('读不到条目正文：' + entry.path);
    let body = source.body;
    const appended = typeof input.append === 'string' ? input.append.trim() : '';
    if (appended !== '')
        body = body.trimEnd() + '\n\n' + appended + '\n';
    if (typeof input.content === 'string' && input.content.trim() !== '') {
        if (input.content.length > MAX_CONTENT)
            throw new Error('条目正文过大（上限 ' + MAX_CONTENT + ' 字符）');
        body = input.content;
    }
    // 路径归属：显式 moveTo 优先；改了分类则跟着分类目录走（保留文件名）；
    // 其余情况原地不动，避免「只改正文」把条目搬走。
    const fileName = entry.path.split('/').pop() ?? entry.path;
    const nextRel = asString(input.moveTo) !== ''
        ? normRel(asString(input.moveTo))
        : category !== entry.category
            ? normRel(category + '/' + fileName)
            : entry.path;
    // 改之前先留一版历史（_history/<rel>/<stamp>.md），失败不阻断。
    await saveRevision(root, entry.path, await readFile(safeEntryPath(root, entry.path), 'utf8').catch(() => ''));
    const target = safeEntryPath(root, nextRel);
    const oldAbsolute = safeEntryPath(root, entry.path);
    const meta = parseFrontMatter(await readFile(oldAbsolute, 'utf8')).meta;
    await ensureDir(resolve(target, '..'));
    await atomicWrite(target, renderEntry({ title, category, tags, content: body, created: meta.created }));
    const moved = nextRel !== entry.path;
    if (moved)
        await unlink(oldAbsolute);
    await rebuildIndex(config);
    const entries = await listEntries(config);
    await appendAudit({ action: 'update', path: nextRel, title, ok: true, note: moved ? '从 ' + entry.path + ' 搬家' : input.append ? '追加内容' : '改写内容' });
    return { path: nextRel, ...(moved ? { movedFrom: entry.path } : {}), entries: entries.length };
}
/** 归档条目：整篇搬到 _archive/ 下（不进索引，不参与咨询），原文一个字不改。 */
export async function historyOf(input) {
    const config = await readConfig(true);
    await requireRoot(config);
    const root = (await readConfig(true)).root;
    const entry = await locateEntry(config, input);
    const revisions = await listRevisions(root, entry.path);
    return { ok: true, path: entry.path, revisions };
}
export async function revertEntry(input) {
    const config = await readConfig(true);
    const root = await requireRoot(config);
    if (config.permissions === 'readonly')
        throw new Error('当前知识库是只读模式（permissions=readonly），不能写入');
    const entry = await locateEntry(config, input);
    const version = asString(input.version).trim();
    if (version === '')
        throw new Error('要说清回退到哪一版：用 version 传版本号（先 kb_history 看列表）');
    const revisions = await listRevisions(root, entry.path);
    const hit = revisions.find((row) => row.version === version);
    if (hit === undefined)
        throw new Error('没有版本「' + version + '」（可用：' + revisions.map((row) => row.version).join('、') + '）');
    const text = await readRevision(root, hit.path);
    if (text === undefined)
        throw new Error('历史版本文件读不到：' + hit.path);
    const current = await readFile(safeEntryPath(root, entry.path), 'utf8').catch(() => '');
    await saveRevision(root, entry.path, current);
    await writeFile(safeEntryPath(root, entry.path), text, 'utf8');
    await rebuildIndex(config);
    await appendAudit({ action: 'revert', path: entry.path, title: entry.title, ok: true, note: '回退到 ' + version });
    return { ok: true, path: entry.path, from: version, chars: text.length };
}
export async function archiveEntry(input) {
    await guardRemote("kb_archive", input);
    const config = await readConfig(true);
    const root = await requireRoot(config);
    if (config.permissions === 'readonly')
        throw new Error('当前知识库是只读模式（permissions=readonly），不能归档');
    const archivedPrefix = ARCHIVE_DIR + '/';
    if (normRel(asString(input.path) || asString(input.title)).startsWith(archivedPrefix)) {
        throw new Error('条目已在归档目录里：' + (asString(input.path) || asString(input.title)));
    }
    const entry = await locateEntry(config, input);
    if (entry.path.startsWith(archivedPrefix))
        throw new Error('条目已在归档目录里：' + entry.path);
    const to = normRel(ARCHIVE_DIR + '/' + entry.path);
    const target = safeEntryPath(root, to);
    const oldAbsolute = safeEntryPath(root, entry.path);
    const text = await readFile(oldAbsolute, 'utf8');
    await ensureDir(resolve(target, '..'));
    await atomicWrite(target, text);
    await unlink(oldAbsolute);
    await rebuildIndex(config);
    const entries = await listEntries(config);
    await appendAudit({ action: 'archive', path: to, title: entry.title, ok: true, note: '归档自 ' + entry.path });
    return { from: entry.path, to, entries: entries.length };
}
/** 彻底删除条目（不进归档、不可恢复）。必须显式 confirm，避免模型顺手删错。 */
export async function deleteEntry(input) {
    await guardRemote("kb_delete", input);
    const config = await readConfig(true);
    const root = await requireRoot(config);
    if (config.permissions === 'readonly')
        throw new Error('当前知识库是只读模式（permissions=readonly），不能删除');
    if (input.confirm !== true)
        throw new Error('删除不可恢复；确认要删就传 confirm: true（更推荐先用 kb_archive 归档）');
    const entry = await locateEntry(config, input);
    if (entry.path.startsWith(ARCHIVE_DIR + '/'))
        throw new Error('条目已在归档目录里；彻底删除请用 kb_delete 指定归档路径，或先 kb_restore 恢复');
    await unlink(safeEntryPath(root, entry.path));
    await rebuildIndex(config);
    const entries = await listEntries(config);
    await appendAudit({ action: 'delete', path: entry.path, title: entry.title, ok: true, note: '彻底删除' });
    return { path: entry.path, title: entry.title, entries: entries.length };
}
/** 从 _archive/ 恢复一篇回原分类目录；目标已存在则拒绝，不覆盖。 */
export async function restoreEntry(input) {
    await guardRemote("kb_restore", input);
    const config = await readConfig(true);
    const root = await requireRoot(config);
    if (config.permissions === 'readonly')
        throw new Error('当前知识库是只读模式（permissions=readonly），不能恢复');
    const target = asString(input.path) || asString(input.title);
    if (target === '')
        throw new Error('kb_restore 需要 path（归档区里的相对路径）');
    const from = normRel(target);
    if (!from.startsWith(ARCHIVE_DIR + '/'))
        throw new Error('只能恢复 _archive/ 下的条目：' + from);
    const source = safeEntryPath(root, from);
    if (!existsSync(source))
        throw new Error('归档区里没有这个条目：' + from);
    const to = normRel(from.slice(ARCHIVE_DIR.length + 1));
    const destination = safeEntryPath(root, to);
    if (existsSync(destination))
        throw new Error('目标位置已有同名条目：' + to + '（先处理它再恢复）');
    const text = await readFile(source, 'utf8');
    await ensureDir(resolve(destination, '..'));
    await atomicWrite(destination, text);
    await unlink(source);
    await rebuildIndex(config);
    const entries = await listEntries(config);
    await appendAudit({ action: 'restore', path: to, title: parseFrontMatter(text).meta.title ?? to, ok: true, note: '从归档恢复' });
    return { from, to, entries: entries.length };
}
/** 归档区清单（面板「归档」页与工具共用）。 */
export async function archivedEntries(limit = 50) {
    const config = await readConfig(true);
    return listArchived(config, limit);
}
export async function rebuildIndex(config) {
    const root = await requireRoot(config);
    const entries = await listEntries(config);
    const groups = new Map();
    for (const entry of entries) {
        const list = groups.get(entry.category) ?? [];
        list.push(entry);
        groups.set(entry.category, list);
    }
    const lines = [];
    lines.push('# ' + (config.name || '知识库') + ' 索引');
    lines.push('');
    if (config.description !== '')
        lines.push('> ' + config.description, '');
    lines.push('条目：' + entries.length + ' 篇 · 分类：' + groups.size + ' 个 · 更新：' + new Date().toISOString());
    lines.push('');
    for (const category of Array.from(groups.keys()).sort((a, b) => a.localeCompare(b, 'zh'))) {
        lines.push('## ' + category);
        lines.push('');
        lines.push('| 条目 | 路径 | 标签 |');
        lines.push('| --- | --- | --- |');
        for (const entry of groups.get(category) ?? []) {
            lines.push('| [' + entry.title + '](' + encodeURI(entry.path) + ') | `' + entry.path + '` | ' + entry.tags.join(' / ') + ' |');
        }
        lines.push('');
    }
    const indexPath = join(root, INDEX_FILE);
    await atomicWrite(indexPath, lines.join('\n'));
    return { path: INDEX_FILE, entries: entries.length };
}
export async function summary(limit = 200) {
    const config = await readConfig(true);
    const archived = await listArchived(config, 50);
    const bound = config.root !== '' && isAbsolute(config.root) && existsSync(config.root);
    const entries = bound ? await listEntries(config) : [];
    const categoryCount = new Map();
    const tagCount = new Map();
    for (const entry of entries) {
        categoryCount.set(entry.category, (categoryCount.get(entry.category) ?? 0) + 1);
        for (const tag of entry.tags)
            tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
    }
    return {
        bound,
        config,
        configPath: configPath(),
        counts: { entries: entries.length, categories: categoryCount.size, tags: tagCount.size, archived: archived.length },
        archived,
        categories: Array.from(categoryCount.entries())
            .map(([name, count]) => ({ name, entries: count }))
            .sort((a, b) => b.entries - a.entries || a.name.localeCompare(b.name, 'zh')),
        tags: Array.from(tagCount.entries())
            .map(([name, count]) => ({ name, entries: count }))
            .sort((a, b) => b.entries - a.entries || a.name.localeCompare(b.name, 'zh')),
        entries: entries.slice(0, Math.min(Math.max(limit, 1), 400)),
    };
}
/** 整库导出：给备份、搬机器、或让另一个 DSH 一次导入用。 */
export async function exportLibrary() {
    const config = await readConfig(true);
    const root = await requireRoot(config);
    const entries = await listEntries(config);
    const rows = [];
    for (const entry of entries) {
        const absolute = safeEntryPath(root, entry.path);
        const text = await readFile(absolute, 'utf8').catch(() => '');
        if (text === '')
            continue;
        rows.push({ path: entry.path, title: entry.title, category: entry.category, tags: entry.tags, text });
    }
    return { ok: true, exportedAt: new Date().toISOString(), version: 1, name: config.name, description: config.description, entries: rows };
}
/** 整库导入：一条坏的不拖垮整批，逐条记账。 */
export async function importLibrary(input) {
    await guardRemote('kb_import', input);
    const config = await readConfig(true);
    const root = await requireRoot(config);
    if (config.permissions === 'readonly')
        throw new Error('当前知识库是只读模式（permissions=readonly），不能导入');
    const raw = typeof input.payload === 'string' ? JSON.parse(input.payload) : input.payload;
    const rows = Array.isArray(raw)
        ? raw
        : raw !== null && typeof raw === 'object' && Array.isArray(raw.entries)
            ? raw.entries
            : [];
    if (rows.length === 0)
        throw new Error('导入内容里没有 entries（要 {entries:[{path,title,category,tags,text}]} 或数组）');
    const mode = input.mode === 'overwrite' ? 'overwrite' : 'skip';
    const imported = [];
    const skipped = [];
    const failed = [];
    for (const row of rows) {
        const item = (row ?? {});
        const title = asString(item['title']);
        const text = typeof item['text'] === 'string' ? item['text'] : '';
        const rel = asString(item['path']) !== '' ? normRel(asString(item['path'])) : '';
        if (title === '' || text.trim() === '' || rel === '') {
            failed.push({ path: rel, reason: '缺 path / title / text' });
            continue;
        }
        try {
            const absolute = safeEntryPath(root, rel);
            if (existsSync(absolute) && mode === 'skip') {
                skipped.push(rel);
                continue;
            }
            await ensureDir(resolve(absolute, '..'));
            await atomicWrite(absolute, text);
            imported.push(rel);
        }
        catch (error) {
            failed.push({ path: rel, reason: String(error.message) });
        }
    }
    if (imported.length > 0) {
        await rebuildIndex(config);
        await appendAudit({ action: 'import', path: imported.join(','), title: '导入 ' + String(imported.length) + ' 篇', ok: true, note: String(imported.length) + ' 篇' }).catch(() => undefined);
    }
    return { ok: failed.length === 0, imported, skipped, failed };
}
/** 重命名/合并分类：把 from 目录下的条目搬到 to 目录，并改写 front matter 里的 category。 */
export async function renameCategory(input) {
    await guardRemote("kb_category", input);
    const config = await readConfig(true);
    const root = await requireRoot(config);
    if (config.permissions === 'readonly')
        throw new Error('当前知识库是只读模式（permissions=readonly），不能改分类');
    const from = cleanLabel(asString(input.from));
    const to = cleanLabel(asString(input.to));
    if (from === '' || to === '')
        throw new Error('需要 from 与 to（分类名）');
    if (from === to)
        throw new Error('新旧分类名一样，不用改');
    const entries = await listEntries(config);
    const targets = entries.filter((entry) => entry.category === from);
    if (targets.length === 0)
        throw new Error('没有分类叫「' + from + '」的条目');
    let moved = 0;
    for (const entry of targets) {
        const fromPath = safeEntryPath(root, entry.path);
        const rest = entry.path.indexOf(from + '/') === 0 ? entry.path.slice(from.length + 1) : entry.title + '.md';
        const toRel = to + '/' + rest;
        const toPath = safeEntryPath(root, toRel);
        await ensureDir(resolve(toPath, '..'));
        const text = await readFile(fromPath, 'utf8');
        const rewritten = text.replace(/^category:.*$/m, 'category: ' + to);
        await atomicWrite(toPath, rewritten);
        if (toPath !== fromPath)
            await unlink(fromPath).catch(() => undefined);
        moved += 1;
    }
    await rebuildIndex(config);
    await appendAudit({ action: 'category', path: to + '/', title: from + ' → ' + to + '（' + String(moved) + ' 篇）', ok: true, note: '搬了 ' + String(moved) + ' 篇' }).catch(() => undefined);
    return { ok: true, moved, from, to };
}
export async function consultKb(query, limit = 5) {
    const config = await readConfig();
    const root = config.root === '' ? '' : resolve(config.root);
    if (root === '')
        return { bound: false, hits: [], root: '' };
    return { bound: true, root, hits: await consult(config, query, limit) };
}
export async function readEntry(relPath) {
    const config = await readConfig(true);
    const found = await readEntryBody(config, relPath);
    if (found === undefined)
        throw new Error('条目不存在：' + relPath);
    return { ...found, root: config.root };
}
export async function updateConfig(patch) {
    if (patch.root !== undefined && patch.root !== '') {
        const root = resolve(patch.root);
        if (!isAbsolute(patch.root))
            throw new Error('库根必须是绝对路径');
        const info = await stat(root).catch(() => undefined);
        if (info !== undefined && !info.isDirectory())
            throw new Error('库根已存在但不是目录');
    }
    return writeConfig(patch);
}
/** 建库/入库前检查路径是否落在协同层授权范围内（由调用方决定是否强制）。 */
export async function auditTrail(limit = 50) {
    return readAudit(limit);
}
export async function auditExport(limit = 500) {
    const rows = await readAudit(limit);
    const cell = (value) => '"' + value.replace(/"/g, '""') + '"';
    const header = ['时间', '动作', '路径', '标题', '结果', '说明'].map(cell).join(',');
    const body = rows.map((row) => [row.at, row.action, row.path, row.title, row.ok ? '成功' : '失败', row.note].map(cell).join(','));
    return { csv: [header, ...body].join('\r\n') + '\r\n', rows: rows.length };
}
export function insideRoot(root, target) {
    return isInside(root, target);
}

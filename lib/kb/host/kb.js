/**
 * 知识库的磁盘模型：一个库 = 一个目录（markdown 条目 + 索引.md）+ 一份配置。
 *
 * 为什么不进 storage 服务：StorageForms 接口为空，kv 描述符语义未定；
 * markdown 目录才是团队知识库真实形态（人可读、可 git、可被别的工具读）。
 * 配置与库内容分离：配置落在 $DSH_HOME/dsh-suite/kb-config.json。
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
export const INDEX_FILE = '索引.md';
export const ARCHIVE_DIR = '_archive';
/** 条目历史版本目录（与 _archive 同级，不进索引）。 */
export const HISTORY_DIR = '_history';
const MAX_SCAN = 400;
const MAX_ENTRY_BYTES = 512_000;
export function homeDir() {
    return process.env.DSH_HOME && process.env.DSH_HOME.trim() !== '' ? process.env.DSH_HOME : join(homedir(), '.dsh');
}
export function configPath() {
    return join(homeDir(), 'dsh-suite', 'kb-config.json');
}
const DEFAULT_CONFIG = {
    version: 1,
    name: '',
    description: '',
    root: '',
    permissions: 'private',
    categories: [],
    tags: [],
    updatedAt: '',
};
let cache;
const CACHE_MS = 1_000;
export function invalidateConfig() {
    cache = undefined;
}
export async function readConfig(force = false) {
    if (!force && cache !== undefined && Date.now() - cache.at < CACHE_MS)
        return cache.config;
    let config = { ...DEFAULT_CONFIG };
    try {
        const text = await readFile(configPath(), 'utf8');
        const parsed = JSON.parse(text);
        config = coerceConfig(parsed);
    }
    catch {
        config = { ...DEFAULT_CONFIG };
    }
    cache = { at: Date.now(), config };
    return config;
}
export async function writeConfig(patch) {
    const current = await readConfig(true);
    const next = coerceConfig({ ...current, ...patch, updatedAt: new Date().toISOString() });
    await ensureDir(dirname(configPath()));
    await atomicWrite(configPath(), JSON.stringify(next, null, 2) + '\n');
    cache = { at: Date.now(), config: next };
    return next;
}
function coerceConfig(input) {
    const permissions = input.permissions === 'shared' || input.permissions === 'readonly' ? input.permissions : 'private';
    return {
        version: 1,
        name: typeof input.name === 'string' ? input.name : '',
        description: typeof input.description === 'string' ? input.description : '',
        root: typeof input.root === 'string' ? input.root.trim() : '',
        permissions,
        categories: Array.isArray(input.categories)
            ? input.categories.filter((item) => typeof item === 'string' && item.trim() !== '')
            : [],
        tags: Array.isArray(input.tags) ? input.tags.filter((item) => typeof item === 'string') : [],
        updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : '',
    };
}
export async function ensureDir(path) {
    await mkdir(path, { recursive: true });
}
export async function atomicWrite(path, text) {
    const tmp = path + '.tmp-' + process.pid + '-' + Date.now();
    await writeFile(tmp, text, 'utf8');
    await rename(tmp, path);
}
export function isInside(root, target) {
    if (root.trim() === '')
        return false;
    const rootResolved = resolve(root);
    const targetResolved = resolve(target);
    const rel = relative(rootResolved, targetResolved);
    return rel === '' || (!rel.startsWith('..' + sep) && rel !== '..' && !isAbsolute(rel));
}
export function normRel(path) {
    return path.replace(/\\/g, '/').replace(/^\.?\//, '').trim();
}
/** 条目路径规范化 + 越界检查；不合法直接抛错。 */
export function safeEntryPath(root, relPath) {
    const rel = normRel(relPath);
    if (rel === '' || rel.includes('\u0000'))
        throw new Error('条目路径为空或不合法');
    if (rel.split('/').includes('..'))
        throw new Error('条目路径不能包含 ..');
    if (rel === INDEX_FILE)
        throw new Error('不能直接改写索引文件，索引由 kb_add 自动重建');
    const absolute = join(resolve(root), rel);
    if (!isInside(root, absolute))
        throw new Error('条目路径越出库根：' + relPath);
    return absolute;
}
export async function requireRoot(config) {
    if (config.root.trim() === '')
        throw new Error('知识库尚未绑定根目录：请先在知识库设置里填写库根（绝对路径）');
    if (!isAbsolute(config.root))
        throw new Error('库根必须是绝对路径：' + config.root);
    const info = await stat(config.root).catch(() => undefined);
    if (info === undefined || !info.isDirectory())
        throw new Error('库根不存在或不是目录：' + config.root);
    return resolve(config.root);
}
export function parseFrontMatter(text) {
    if (!text.startsWith('---'))
        return { meta: {}, body: text };
    const end = text.indexOf('\n---', 3);
    if (end === -1)
        return { meta: {}, body: text };
    const raw = text.slice(3, end).trim();
    const body = text.slice(end + 4).replace(/^\r?\n/, '');
    const meta = {};
    for (const line of raw.split(/\r?\n/)) {
        const match = /^([A-Za-z_]+):\s*(.*)$/.exec(line.trim());
        if (match === null)
            continue;
        const key = match[1] ?? '';
        const value = (match[2] ?? '').trim();
        if (key === 'title')
            meta.title = value;
        else if (key === 'category')
            meta.category = value;
        else if (key === 'created')
            meta.created = value;
        else if (key === 'updated')
            meta.updated = value;
        else if (key === 'tags') {
            meta.tags = value
                .replace(/^\[|\]$/g, '')
                .split(',')
                .map((item) => item.trim())
                .filter((item) => item !== '');
        }
    }
    return { meta, body };
}
export function renderEntry(input) {
    const now = new Date().toISOString();
    const lines = ['---', 'title: ' + input.title, 'category: ' + input.category, 'tags: [' + input.tags.join(', ') + ']'];
    lines.push('created: ' + (input.created ?? now), 'updated: ' + (input.updated ?? now), '---', '');
    lines.push('# ' + input.title, '', input.content.trim(), '');
    return lines.join('\n');
}
async function walk(root, dir, out, limit) {
    if (out.length >= limit)
        return;
    let items;
    try {
        items = await readdir(dir, { withFileTypes: true });
    }
    catch {
        return;
    }
    for (const item of items) {
        if (out.length >= limit)
            return;
        const full = join(dir, item.name);
        if (item.isDirectory()) {
            if (item.name === ARCHIVE_DIR || item.name === HISTORY_DIR || item.name === 'node_modules' || item.name.startsWith('.'))
                continue;
            await walk(root, full, out, limit);
            continue;
        }
        if (!item.isFile() || !item.name.toLowerCase().endsWith('.md'))
            continue;
        if (item.name === INDEX_FILE)
            continue;
        out.push(full);
    }
}
export async function listEntries(config) {
    if (config.root === '')
        return [];
    const root = resolve(config.root);
    if (!existsSync(root))
        return [];
    const files = [];
    await walk(root, root, files, MAX_SCAN);
    const entries = [];
    for (const file of files) {
        const entry = await readEntryAt(root, file);
        if (entry !== undefined)
            entries.push(entry);
    }
    entries.sort((a, b) => a.category.localeCompare(b.category, 'zh') || a.title.localeCompare(b.title, 'zh'));
    return entries;
}
/** 归档区（_archive/）里的条目：不进索引、不参与检索，但可以从这里恢复。 */
export async function listArchived(config, limit = 50) {
    if (config.root === '')
        return [];
    const root = resolve(config.root);
    const archiveRoot = resolve(root, ARCHIVE_DIR);
    if (!existsSync(archiveRoot))
        return [];
    const files = [];
    await walk(archiveRoot, archiveRoot, files, MAX_SCAN);
    const entries = [];
    for (const file of files) {
        const entry = await readEntryAt(root, file);
        if (entry !== undefined)
            entries.push(entry);
    }
    entries.sort((a, b) => a.path.localeCompare(b.path, 'zh'));
    return entries.slice(0, Math.min(Math.max(limit, 1), 200));
}
async function readEntryAt(root, file) {
    try {
        const info = await stat(file);
        if (info.size > MAX_ENTRY_BYTES)
            return undefined;
        const text = await readFile(file, 'utf8');
        const { meta, body } = parseFrontMatter(text);
        const rel = relative(root, file).replace(/\\/g, '/');
        const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
        const plain = body
            .replace(/^#{1,6}\s+/gm, '')
            .replace(/```[\s\S]*?```/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return {
            path: rel,
            title: meta.title ?? heading ?? basename(file, '.md'),
            category: meta.category ?? (rel.includes('/') ? (rel.split('/').slice(0, -1).join('/') || '未分类') : '未分类'),
            tags: meta.tags ?? [],
            created: meta.created ?? '',
            updated: meta.updated ?? info.mtime.toISOString(),
            bytes: info.size,
            excerpt: plain.slice(0, 200),
        };
    }
    catch {
        return undefined;
    }
}
export async function readEntryBody(config, relPath) {
    const root = await requireRoot(config);
    const absolute = safeEntryPath(root, relPath);
    const entry = await readEntryAt(root, absolute);
    if (entry === undefined)
        return undefined;
    const text = await readFile(absolute, 'utf8');
    return { entry, body: parseFrontMatter(text).body };
}
/**
 * 命中片段：以第一个命中词为中心截一段，而不是永远给正文开头。
 * 没命中任何词就退回正文开头（空查询、或只命中标题的情况）。
 */
export function snippetAround(body, terms, width = 160) {
    const flat = body.replace(/\s+/g, ' ').trim();
    if (flat === '')
        return '';
    const lower = flat.toLowerCase();
    let at = -1;
    for (const term of terms) {
        const found = lower.indexOf(term);
        if (found >= 0 && (at < 0 || found < at))
            at = found;
    }
    if (at < 0)
        return flat.slice(0, width) + (flat.length > width ? '…' : '');
    const start = Math.max(0, at - Math.floor(width / 3));
    const end = Math.min(flat.length, start + width);
    return (start > 0 ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
}
const LATIN = /[a-z0-9_]+/g;
/** 把一句话切成检索词：西文按词、中文按二元组（中文没有空格，整句当一个词是查不准的主因）。 */
export function tokenize(text) {
    const lower = text.toLowerCase();
    const tokens = new Set();
    for (const word of lower.match(LATIN) ?? []) {
        if (word.length >= 2)
            tokens.add(word);
    }
    for (const run of lower.split(/[^\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/)) {
        if (run === '')
            continue;
        if (run.length <= 2) {
            tokens.add(run);
            continue;
        }
        for (let index = 0; index + 1 < run.length; index += 1)
            tokens.add(run.slice(index, index + 2));
    }
    return [...tokens];
}
function countOf(haystack, needle) {
    let count = 0;
    let from = 0;
    for (;;) {
        const at = haystack.indexOf(needle, from);
        if (at < 0)
            return count;
        count += 1;
        from = at + needle.length;
    }
}
export async function consult(config, query, limit = 5) {
    const entries = await listEntries(config);
    const q = query.trim().toLowerCase();
    if (q === '') {
        return entries.slice(0, limit).map((entry) => ({ ...pick(entry), score: 0, snippet: entry.excerpt }));
    }
    const terms = tokenize(q);
    const whole = q.replace(/\s+/g, '');
    // 语料统计：每个词在多少篇里出现过，用来给稀有词加权（IDF）。
    const docs = entries.map((entry) => ({
        entry,
        title: entry.title.toLowerCase(),
        category: entry.category.toLowerCase(),
        tags: entry.tags.join(' ').toLowerCase(),
        body: entry.excerpt.toLowerCase(),
    }));
    const df = new Map();
    for (const term of terms) {
        let count = 0;
        for (const doc of docs) {
            if (doc.title.includes(term) || doc.category.includes(term) || doc.tags.includes(term) || doc.body.includes(term))
                count += 1;
        }
        df.set(term, count);
    }
    const n = Math.max(docs.length, 1);
    const hits = [];
    for (const doc of docs) {
        let score = 0;
        if (whole.length >= 2) {
            if (doc.title.includes(whole))
                score += 20;
            if (doc.tags.includes(whole))
                score += 10;
            if (doc.category.includes(whole))
                score += 6;
            if (doc.body.includes(whole))
                score += 4;
        }
        for (const term of terms) {
            const idf = Math.log(1 + n / (1 + (df.get(term) ?? 0)));
            if (doc.title.includes(term))
                score += 8 * idf;
            if (doc.tags.includes(term))
                score += 5 * idf;
            if (doc.category.includes(term))
                score += 3 * idf;
            const occurrences = countOf(doc.body, term);
            if (occurrences > 0)
                score += 1.5 * idf * Math.min(occurrences, 3);
        }
        if (score > 0) {
            hits.push({ ...pick(doc.entry), score: Math.round(score * 100) / 100, snippet: snippetAround(doc.body, terms) });
        }
    }
    hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'zh'));
    return hits.slice(0, Math.min(Math.max(limit, 1), 20));
}
function pick(entry) {
    return { path: entry.path, title: entry.title, category: entry.category, tags: entry.tags };
}
export function digest(text) {
    return createHash('sha256').update(text).digest('hex').slice(0, 12);
}
/** 保存一版历史正文：_history/<rel>/<stamp>.md。失败不阻断写入。 */
export async function saveRevision(root, relPath, text) {
    try {
        const dir = join(root, HISTORY_DIR, ...relPath.split('/').slice(0, -1), (relPath.split('/').pop() ?? 'entry').replace(/\.md$/u, ''));
        await mkdir(dir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[-:.]/gu, '');
        const file = join(dir, stamp + '.md');
        await writeFile(file, text, 'utf8');
        const keep = (await readdir(dir)).filter((name) => name.endsWith('.md')).sort();
        for (const name of keep.slice(0, Math.max(0, keep.length - 20)))
            await rm(join(dir, name), { force: true });
        return join(HISTORY_DIR, ...relPath.split('/').slice(0, -1), (relPath.split('/').pop() ?? 'entry').replace(/\.md$/u, ''), stamp + '.md');
    }
    catch {
        return '';
    }
}
export async function listRevisions(root, relPath) {
    const name = (relPath.split('/').pop() ?? 'entry').replace(/\.md$/u, '');
    const dir = join(root, HISTORY_DIR, ...relPath.split('/').slice(0, -1), name);
    try {
        const names = (await readdir(dir)).filter((item) => item.endsWith('.md')).sort().reverse();
        const rows = [];
        for (const file of names) {
            const text = await readFile(join(dir, file), 'utf8');
            rows.push({ version: file.replace(/\.md$/u, ''), savedAt: file, chars: text.length, path: join(HISTORY_DIR, ...relPath.split('/').slice(0, -1), name, file) });
        }
        return rows;
    }
    catch {
        return [];
    }
}
export async function readRevision(root, versionPath) {
    const target = safeEntryPath(root, versionPath);
    try {
        return await readFile(target, 'utf8');
    }
    catch {
        return undefined;
    }
}

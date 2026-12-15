import { buildStatus } from './build.js';
import { addEntry, archiveEntry, archivedEntries, auditExport, auditTrail, consultKb, create, deleteEntry, design, exportLibrary, importLibrary, readEntry, renameCategory, restoreEntry, summary, updateConfig, updateEntry, historyOf, revertEntry } from './service.js';
import { readConfig } from './kb.js';
import { rebuildIndex } from './service.js';
const MAX_BODY = 2_000_000;
const KNOWN = new Set(['', 'state', 'config', 'consult', 'entry', 'add', 'update', 'archive', 'design', 'create', 'reindex', 'audit', 'audit/export', 'archived', 'delete', 'restore', 'export', 'import', 'category', 'history', 'revert']);
function sendJson(res, status, value) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(value));
}
function readBody(req) {
    return new Promise((resolvePromise, rejectPromise) => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
            size += buffer.length;
            if (size > MAX_BODY) {
                rejectPromise(new Error('请求体过大'));
                return;
            }
            chunks.push(buffer);
        });
        req.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8').trim();
            if (text === '')
                return resolvePromise({});
            try {
                resolvePromise(JSON.parse(text));
            }
            catch {
                rejectPromise(new Error('请求体不是合法 JSON'));
            }
        });
        req.on('error', (error) => rejectPromise(error));
    });
}
function auditPathLabel() {
    const home = process.env.DSH_HOME && process.env.DSH_HOME.trim() !== '' ? process.env.DSH_HOME : '';
    return home === '' ? '~/.dsh/dsh-suite/kb-audit.jsonl' : home + '/dsh-suite/kb-audit.jsonl';
}
function str(value) {
    return typeof value === 'string' ? value : '';
}
export function createHandler(prefix) {
    return async (req, res) => {
        const method = (req.method ?? 'GET').toUpperCase();
        const url = req.url ?? '';
        const pathOnly = url.split('?')[0] ?? url;
        const rest = pathOnly.startsWith(prefix) ? pathOnly.slice(prefix.length) : '';
        const action = rest.replace(/^\/+|\/+$/g, '');
        const query = new URLSearchParams(url.split('?')[1] ?? '');
        if (!KNOWN.has(action)) {
            sendJson(res, 404, { ok: false, message: '未知路径：' + action });
            return;
        }
        try {
            if (action === '' || action === 'state') {
                if (method !== 'GET' && method !== 'HEAD') {
                    sendJson(res, 405, { ok: false, message: 'state 只支持 GET' });
                    return;
                }
                sendJson(res, 200, { ok: true, ...(await summary()), build: buildStatus() });
                return;
            }
            if (action === 'entry') {
                let target = query.get('path') ?? '';
                if (method === 'POST') {
                    const body = (await readBody(req));
                    target = str(body.path) || target;
                }
                else if (method !== 'GET' && method !== 'HEAD') {
                    sendJson(res, 405, { ok: false, message: 'entry 只支持 GET / POST' });
                    return;
                }
                if (target === '') {
                    sendJson(res, 400, { ok: false, message: '缺少 path' });
                    return;
                }
                sendJson(res, 200, { ok: true, ...(await readEntry(target)) });
                return;
            }
            if (action === 'archived') {
                if (method !== 'GET' && method !== 'HEAD') {
                    sendJson(res, 405, { ok: false, message: 'archived 只支持 GET' });
                    return;
                }
                const limit = Number(query.get('limit') ?? '') || 50;
                sendJson(res, 200, { ok: true, rows: await archivedEntries(limit) });
                return;
            }
            if (action === 'audit' || action === 'audit/export') {
                if (method !== 'GET' && method !== 'HEAD') {
                    sendJson(res, 405, { ok: false, message: action + ' 只支持 GET' });
                    return;
                }
                const limit = Number(query.get('limit') ?? '') || (action === 'audit' ? 50 : 500);
                if (action === 'audit') {
                    sendJson(res, 200, { ok: true, path: auditPathLabel(), rows: await auditTrail(limit) });
                    return;
                }
                const exported = await auditExport(limit);
                res.writeHead(200, {
                    'content-type': 'text/csv; charset=utf-8',
                    'content-disposition': 'attachment; filename="kb-audit.csv"',
                    'cache-control': 'no-store',
                });
                res.end('\uFEFF' + exported.csv);
                return;
            }
            if (action === 'history' && method === 'GET') {
                const result = await historyOf({
                    path: query.get('path') ?? '',
                    title: query.get('title') ?? '',
                    category: query.get('category') ?? '',
                });
                sendJson(res, 200, { ...result, ok: true });
                return;
            }
            if (action === 'revert' && method === 'POST') {
                const payload = (await readBody(req));
                const result = await revertEntry({
                    path: typeof payload['path'] === 'string' ? payload['path'] : '',
                    title: typeof payload['title'] === 'string' ? payload['title'] : '',
                    category: typeof payload['category'] === 'string' ? payload['category'] : '',
                    version: typeof payload['version'] === 'string' ? payload['version'] : '',
                });
                sendJson(res, 200, { ...result, ok: true });
                return;
            }
            if (action === 'export') {
                if (method !== 'GET' && method !== 'HEAD') {
                    sendJson(res, 405, { ok: false, message: 'export 只支持 GET' });
                    return;
                }
                const bundle = await exportLibrary();
                if (query.get('download') === '1') {
                    res.writeHead(200, {
                        'content-type': 'application/json; charset=utf-8',
                        'content-disposition': 'attachment; filename="kb-library.json"',
                        'cache-control': 'no-store',
                    });
                    res.end(JSON.stringify(bundle, null, 2));
                    return;
                }
                sendJson(res, 200, { ok: true, exportedAt: bundle.exportedAt, name: bundle.name, count: bundle.entries.length, entries: bundle.entries });
                return;
            }
            const body = method === 'POST' ? (await readBody(req)) : {};
            if (method !== 'POST') {
                sendJson(res, 405, { ok: false, message: action + ' 只支持 POST' });
                return;
            }
            if (action === 'config') {
                // 只改传进来的字段：缺省字段不能回填成空串，否则会把库根/库名清掉。
                const patch = {};
                if (typeof body.name === 'string')
                    patch.name = body.name;
                if (typeof body.description === 'string')
                    patch.description = body.description;
                if (typeof body.root === 'string')
                    patch.root = body.root;
                if (body.permissions === 'shared' || body.permissions === 'readonly' || body.permissions === 'private')
                    patch.permissions = body.permissions;
                if (Array.isArray(body.categories))
                    patch.categories = body.categories.filter((item) => typeof item === 'string');
                if (Array.isArray(body.tags))
                    patch.tags = body.tags.filter((item) => typeof item === 'string');
                const config = await updateConfig(patch);
                sendJson(res, 200, { ok: true, ...(await summary()) });
                return;
            }
            if (action === 'consult') {
                sendJson(res, 200, { ok: true, ...(await consultKb(str(body.query), Number(body.limit) || 5)) });
                return;
            }
            if (action === 'add') {
                const result = await addEntry({
                    path: str(body.path) || undefined,
                    title: str(body.title),
                    category: str(body.category),
                    tags: Array.isArray(body.tags) ? body.tags.filter((item) => typeof item === 'string') : [],
                    content: str(body.content),
                    mode: body.mode === 'append' ? 'append' : 'upsert',
                });
                sendJson(res, 200, { ok: true, ...result, ...(await summary(200)) });
                return;
            }
            if (action === 'update') {
                const result = await updateEntry({
                    path: str(body.path) || undefined,
                    title: str(body.title) || undefined,
                    category: str(body.category) || undefined,
                    tags: Array.isArray(body.tags) ? body.tags.filter((item) => typeof item === 'string') : undefined,
                    content: typeof body.content === 'string' ? body.content : undefined,
                    append: typeof body.append === 'string' ? body.append : undefined,
                    moveTo: str(body.moveTo) || undefined,
                });
                sendJson(res, 200, { ok: true, ...result, ...(await summary(200)) });
                return;
            }
            if (action === 'archive') {
                const result = await archiveEntry({
                    path: str(body.path) || undefined,
                    title: str(body.title) || undefined,
                    category: str(body.category) || undefined,
                });
                sendJson(res, 200, { ok: true, ...result, ...(await summary(200)) });
                return;
            }
            if (action === 'design') {
                const plan = await design({
                    name: str(body.name),
                    description: str(body.description),
                    root: str(body.root),
                    categories: Array.isArray(body.categories) ? body.categories.filter((item) => typeof item === 'string') : [],
                    tags: Array.isArray(body.tags) ? body.tags.filter((item) => typeof item === 'string') : [],
                    permissions: body.permissions === 'shared' || body.permissions === 'readonly' ? body.permissions : 'private',
                });
                sendJson(res, 200, { ok: true, plan });
                return;
            }
            if (action === 'delete') {
                const result = await deleteEntry({
                    path: str(body.path) || undefined,
                    title: str(body.title) || undefined,
                    category: str(body.category) || undefined,
                    confirm: body.confirm === true,
                });
                sendJson(res, 200, { ok: true, ...(await summary(200)), deleted: result });
                return;
            }
            if (action === 'restore') {
                const result = await restoreEntry({
                    path: str(body.path) || undefined,
                    title: str(body.title) || undefined,
                });
                sendJson(res, 200, { ok: true, ...(await summary(200)), restored: result });
                return;
            }
            if (action === 'import') {
                const result = await importLibrary({ payload: body.payload, mode: body.mode });
                sendJson(res, 200, { ok: true, ...(await summary(200)), imported: result.imported, skipped: result.skipped, failed: result.failed });
                return;
            }
            if (action === 'category') {
                const result = await renameCategory({ from: body.from, to: body.to });
                sendJson(res, 200, { ok: true, ...(await summary(200)), moved: result.moved, from: result.from, to: result.to });
                return;
            }
            if (action === 'create') {
                const result = await create({
                    name: str(body.name),
                    description: str(body.description),
                    root: str(body.root),
                    categories: Array.isArray(body.categories) ? body.categories.filter((item) => typeof item === 'string') : [],
                    tags: Array.isArray(body.tags) ? body.tags.filter((item) => typeof item === 'string') : [],
                    permissions: body.permissions === 'shared' || body.permissions === 'readonly' ? body.permissions : 'private',
                    force: body.force === true,
                });
                sendJson(res, 200, { ok: true, ...result, ...(await summary(200)) });
                return;
            }
            if (action === 'reindex') {
                const result = await rebuildIndex(await readConfig(true));
                sendJson(res, 200, { ...result, ok: true });
                return;
            }
            sendJson(res, 404, { ok: false, message: '未知路径：' + action });
        }
        catch (error) {
            sendJson(res, 400, { ok: false, message: error instanceof Error ? error.message : String(error) });
        }
    };
}

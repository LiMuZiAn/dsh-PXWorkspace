/**
 * HTTP 面：智能体面板用。prefix 路由 /api/dsh-suite-agent。
 * 动作：state / catalog / refresh / route / design / create / update / remove / install / runtime 等。
 */
import { buildStatus } from './build.js';
import { getBridge } from './bridge.js';
import { readState } from './store.js';
import { catalog, clonePreset, conflictsOf, create, design, diagnose, exportPresets, historySnapshot, importPresets, lintOnly, matchRoute, previewPatch, refreshCatalog, remove, removeMany, reorderPresets, rollbackPreset, installedIds, routesIndex, setScopes, templates, snapshot, update, versionDetail, versionsOf } from './service.js';
const MAX_BODY = 1_000_000;
const KNOWN = new Set(['', 'state', 'catalog', 'design', 'create', 'update', 'remove', 'removeMany', 'clone', 'conflicts', 'history', 'scope', 'diagnose', 'export', 'import', 'lint', 'versions', 'version', 'rollback', 'preview', 'reorder', 'install', 'uninstall', 'runtime', 'refresh', 'route', 'templates']);
function sendJson(res, status, value) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(value));
}
function str(value) {
    return typeof value === 'string' ? value.trim() : '';
}
async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY)
            throw new Error('请求体过大');
        chunks.push(chunk);
    }
    if (chunks.length === 0)
        return {};
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
}
/** 只把请求里真正出现的字段传给 service.update，缺省字段由 service 沿用旧值。 */
function updateInput(body) {
    const out = { id: str(body.id) };
    if (body.name !== undefined)
        out.name = str(body.name);
    if (body.description !== undefined)
        out.description = str(body.description);
    if (body.persona !== undefined)
        out.persona = str(body.persona);
    if (body.boundaries !== undefined)
        out.boundaries = str(body.boundaries);
    if (body.tools !== undefined)
        out.tools = Array.isArray(body.tools) ? body.tools : [];
    if (body.triggers !== undefined)
        out.triggers = Array.isArray(body.triggers) ? body.triggers : [];
    if (body.scope !== undefined)
        out.scope = str(body.scope);
    if (typeof body.order === 'number')
        out.order = body.order;
    return out;
}
function designInput(body) {
    return {
        id: str(body.id),
        name: str(body.name),
        description: str(body.description),
        persona: typeof body.persona === 'string' ? body.persona : '',
        boundaries: typeof body.boundaries === 'string' ? body.boundaries : '',
        tools: Array.isArray(body.tools) ? body.tools : [],
        triggers: Array.isArray(body.triggers) ? body.triggers : [],
        order: body.order,
    };
}
export function createHandler(prefix) {
    return async function handler(req, res) {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const action = url.pathname.slice(prefix.length).replace(/^\/+/, '').replace(/\/+$/, '');
        if (!KNOWN.has(action)) {
            sendJson(res, 404, { ok: false, message: '未知动作：' + action });
            return;
        }
        const method = (req.method ?? 'GET').toUpperCase();
        try {
            if (action === '' || action === 'state') {
                if (method !== 'GET') {
                    sendJson(res, 405, { ok: false, message: 'state 只支持 GET' });
                    return;
                }
                sendJson(res, 200, { ok: true, ...(await snapshot()), build: buildStatus() });
                return;
            }
            if (action === 'catalog') {
                sendJson(res, 200, { ok: true, ...catalog() });
                return;
            }
            if (action === 'route') {
                const text = typeof req.url === 'string' ? (new URL(req.url, 'http://local').searchParams.get('text') ?? '') : '';
                const state = await readState();
                const limit = 5;
                sendJson(res, 200, { ok: true, index: routesIndex(state.presets), hits: matchRoute(state.presets, text, limit) });
                return;
            }
            const body = method === 'GET' ? {} : await readBody(req);
            if (action === 'refresh') {
                sendJson(res, 200, { ok: true, ...(await refreshCatalog({ prune: body['prune'] === true })) });
                return;
            }
            if (action === 'design') {
                const result = await design(designInput(body));
                sendJson(res, 200, { ...result, ok: true });
                return;
            }
            if (action === 'create') {
                const result = await create({ ...designInput(body), force: body.force === true });
                sendJson(res, 200, { ...(await snapshot()), ...result, ok: true });
                return;
            }
            if (action === 'update') {
                const result = await update(updateInput(body));
                sendJson(res, 200, { ...(await snapshot()), ...result, ok: true });
                return;
            }
            if (action === 'diagnose') {
                const result = await diagnose();
                sendJson(res, 200, { ...result, ok: true });
                return;
            }
            if (action === 'preview') {
                const result = await previewPatch({
                    id: body.id, name: body.name, description: body.description, persona: body.persona,
                    boundaries: body.boundaries, order: body.order, tools: body.tools, scope: body.scope,
                });
                sendJson(res, 200, { ...result, ok: true });
                return;
            }
            if (action === 'reorder') {
                const result = await reorderPresets({ ids: body.ids });
                sendJson(res, 200, { ...(await snapshot()), ...result, ok: true });
                return;
            }
            if (action === 'install') {
                const ids = Array.isArray(body.ids) ? body.ids.filter((item) => typeof item === 'string') : [];
                const rebuild = body.reinstall === true;
                const lines = [];
                for (const id of ids) {
                    try {
                        lines.push('✅ ' + id + '：' + (await getBridge().install(id, rebuild)));
                    }
                    catch (error) {
                        lines.push('⛔ ' + id + '：' + (error instanceof Error ? error.message : String(error)));
                    }
                }
                sendJson(res, 200, { ...(await snapshot()), ok: true, message: lines.join('\n'), lines });
                return;
            }
            if (action === 'uninstall') {
                const ids = Array.isArray(body.ids) ? body.ids.filter((item) => typeof item === 'string') : [];
                const lines = [];
                for (const id of ids) {
                    try {
                        lines.push('✅ ' + id + '：' + (await getBridge().uninstall(id)));
                    }
                    catch (error) {
                        lines.push('⛔ ' + id + '：' + (error instanceof Error ? error.message : String(error)));
                    }
                }
                sendJson(res, 200, { ...(await snapshot()), ok: true, message: lines.join('\n'), lines });
                return;
            }
            if (action === 'runtime') {
                // 安装/卸载桥可能挂在旧模块实例上（宿主对同一 prefix 只留第一份 handler），
                // 所以「已安装哪些」直接读 profile 判定，不依赖桥。
                let installed = [];
                try {
                    installed = [...(await installedIds())].sort();
                }
                catch {
                    installed = [];
                }
                const live = await getBridge().runtime();
                sendJson(res, 200, { ok: true, ...live, installed, sessionPresetKnown: live.current !== null });
                return;
            }
            if (action === 'templates') {
                sendJson(res, 200, templates());
                return;
            }
            if (action === 'export') {
                const result = await exportPresets(body.ids, body.withHistory === true);
                sendJson(res, 200, result);
                return;
            }
            if (action === 'import') {
                const result = await importPresets({ payload: body.payload ?? body, force: body.force, dryRun: body.dryRun, mode: body.mode });
                sendJson(res, 200, { ...(await snapshot()), ...result, ok: true });
                return;
            }
            if (action === 'scope') {
                const result = await setScopes({ ids: body.ids, all: body.all, scope: body.scope });
                sendJson(res, 200, { ...(await snapshot()), ...result, ok: true });
                return;
            }
            if (action === 'lint') {
                const result = await lintOnly({
                    id: body.id, name: body.name, description: body.description, persona: body.persona,
                    boundaries: body.boundaries, order: body.order, tools: Array.isArray(body.tools) ? body.tools : [],
                });
                sendJson(res, 200, { ...result });
                return;
            }
            if (action === 'versions') {
                const result = await versionsOf(url.searchParams.get('id') ?? body.id);
                sendJson(res, 200, { ...result });
                return;
            }
            if (action === 'version') {
                const result = await versionDetail(url.searchParams.get('id') ?? body.id, url.searchParams.get('version') ?? body.version);
                sendJson(res, 200, { ...result });
                return;
            }
            if (action === 'rollback') {
                const result = await rollbackPreset({ id: body.id, version: body.version });
                sendJson(res, 200, { ...(await snapshot()), ...result, ok: true });
                return;
            }
            if (action === 'history') {
                const result = await historySnapshot(Number(body.limit ?? 50));
                sendJson(res, 200, { ...result, ok: true });
                return;
            }
            if (action === 'removeMany') {
                const result = await removeMany(body.ids);
                sendJson(res, 200, { ...(await snapshot()), ...result });
                return;
            }
            if (action === 'clone') {
                const result = await clonePreset({ from: body.from, to: body.to, name: body.name, force: body.force });
                sendJson(res, 200, { ...(await snapshot()), ...result });
                return;
            }
            if (action === 'conflicts') {
                const result = await conflictsOf(body.tools);
                sendJson(res, 200, { ...result });
                return;
            }
            if (action === 'remove') {
                const result = await remove(str(body.id));
                sendJson(res, 200, { ...(await snapshot()), ...result, ok: true });
                return;
            }
            sendJson(res, 404, { ok: false, message: '未知动作：' + action });
        }
        catch (error) {
            sendJson(res, 400, { ok: false, message: error instanceof Error ? error.message : String(error) });
        }
    };
}

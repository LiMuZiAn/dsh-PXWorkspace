/**
 * HTTP 面：工作流面板与对话状态条用。prefix 路由 /api/dsh-suite-workflow。
 */
import { buildStatus } from './build.js';
import { abortRun, advanceRun, backRun, cloneWorkflow, create, design, exportWorkflows, getWorkflow, importWorkflows, listWorkflows, removeWorkflow, rollbackWorkflow, routeWorkflows, runDetail, skipRun, snapshot, startRun, stats, templates, versionsOf } from './service.js';
import { statePath } from './store.js';
const MAX_BODY = 1_000_000;
const KNOWN = new Set(['', 'state', 'list', 'design', 'create', 'start', 'advance', 'skip', 'back', 'abort', 'remove', 'run', 'clone', 'export', 'import', 'versions', 'rollback', 'templates', 'route', 'stats']);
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
                sendJson(res, 200, { ok: true, ...(await snapshot(statePath())), build: buildStatus() });
                return;
            }
            if (action === 'list') {
                const workflows = await listWorkflows();
                sendJson(res, 200, { ok: true, workflows: workflows.map((item) => ({ ...item, phaseCount: item.phases.length })) });
                return;
            }
            const body = method === 'GET' ? {} : await readBody(req);
            if (action === 'design') {
                const plan = await design({
                    name: str(body.name),
                    trigger: str(body.trigger),
                    inputs: Array.isArray(body.inputs) ? body.inputs : [],
                    phases: Array.isArray(body.phases) ? body.phases : [],
                    tools: Array.isArray(body.tools) ? body.tools : [],
                });
                sendJson(res, 200, { ok: true, plan });
                return;
            }
            if (action === 'create') {
                const result = await create({
                    name: str(body.name),
                    trigger: str(body.trigger),
                    inputs: Array.isArray(body.inputs) ? body.inputs : [],
                    phases: Array.isArray(body.phases) ? body.phases : [],
                    tools: Array.isArray(body.tools) ? body.tools : [],
                    replace: body.replace === true,
                });
                sendJson(res, 200, { ok: true, ...result, ...(await snapshot(statePath())) });
                return;
            }
            if (action === 'start') {
                const key = str(body.workflow);
                const workflow = await getWorkflow(key);
                if (workflow === undefined) {
                    sendJson(res, 400, { ok: false, message: '未注册的流程：' + key });
                    return;
                }
                const result = await startRun(key, { parallel: body.parallel === true });
                sendJson(res, 200, { ok: true, ...result, ...(await snapshot(statePath())) });
                return;
            }
            if (action === 'advance') {
                const result = await advanceRun({
                    note: str(body.note),
                    artifacts: Array.isArray(body.artifacts) ? body.artifacts : [],
                    checks: body.checks === true,
                    force: body.force === true,
                    phaseIndex: typeof body.phaseIndex === 'number' ? body.phaseIndex : undefined,
                    runId: str(body.runId),
                });
                sendJson(res, 200, { ok: true, ...result, ...(await snapshot(statePath())) });
                return;
            }
            if (action === 'skip') {
                const result = await skipRun({ note: str(body.note), runId: str(body.runId) });
                sendJson(res, 200, { ok: true, ...result, ...(await snapshot(statePath())) });
                return;
            }
            if (action === 'back') {
                const result = await backRun({ note: str(body.note), runId: str(body.runId) });
                sendJson(res, 200, { ok: true, ...result, ...(await snapshot(statePath())) });
                return;
            }
            if (action === 'remove') {
                const result = await removeWorkflow(str(body.workflow));
                sendJson(res, 200, { ok: true, ...(await snapshot(statePath())), ...result });
                return;
            }
            if (action === 'abort') {
                const run = await abortRun(str(body.reason));
                sendJson(res, 200, { ok: true, run, ...(await snapshot(statePath())) });
                return;
            }
            if (action === 'templates') {
                sendJson(res, 200, templates());
                return;
            }
            if (action === 'stats') {
                sendJson(res, 200, await stats());
                return;
            }
            if (action === 'route') {
                const text = url.searchParams.get('text') ?? '';
                sendJson(res, 200, await routeWorkflows(text, 5));
                return;
            }
            if (action === 'versions') {
                const key = url.searchParams.get('workflow') ?? str(body.workflow);
                sendJson(res, 200, { ok: true, versions: await versionsOf(key) });
                return;
            }
            if (action === 'rollback') {
                const result = await rollbackWorkflow({ workflow: body.workflow, version: body.version });
                sendJson(res, 200, { ...result, ...(await snapshot(statePath())) });
                return;
            }
            if (action === 'run') {
                const view = await runDetail({ runId: str(body.runId) });
                sendJson(res, 200, { ...view, ok: true });
                return;
            }
            if (action === 'clone') {
                const result = await cloneWorkflow({ from: str(body.from), to: str(body.to) });
                sendJson(res, 200, { ...result, ...(await snapshot(statePath())), ok: true });
                return;
            }
            if (action === 'export') {
                const result = await exportWorkflows(Array.isArray(body.ids) ? body.ids : undefined);
                sendJson(res, 200, result);
                return;
            }
            if (action === 'import') {
                const result = await importWorkflows({ payload: body.payload, mode: str(body.mode) });
                sendJson(res, 200, { ...result, ...(await snapshot(statePath())) });
                return;
            }
            sendJson(res, 404, { ok: false, message: '未知动作：' + action });
        }
        catch (error) {
            sendJson(res, 400, { ok: false, message: error instanceof Error ? error.message : String(error) });
        }
    };
}

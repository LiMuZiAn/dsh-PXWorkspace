/**
 * HTTP 面：给浏览器半（审批看板）用的读写接口。
 *
 * 注册成一条 prefix 路由（/api/dsh-suite-collab），再按子路径分发 —— 这样只需一条
 * webServer 路由，新增动作不必重复注册（重复 (kind, path) 会抛错）。
 */
import { buildStatus } from './build.js';
import { remoteSummary } from './remote.js';
import { auditCsv, auditRows, purgeApprovals, clearDecided, clearDenials, configure, decide, login, logout, requestApproval, snapshot, warmCache } from './service.js';
import { remoteGate } from './gate.js';
import { readState } from './store.js';
const MAX_BODY = 1_000_000;
const KNOWN_ACTIONS = new Set(['', 'state', 'config', 'login', 'logout', 'remote-gate', 'request', 'decide', 'denials/clear', 'approvals/clear', 'approvals/purge', 'audit', 'audit/export']);
function sendJson(res, status, value) {
    const body = JSON.stringify(value);
    res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
    });
    res.end(body);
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
                req.destroy();
                return;
            }
            chunks.push(buffer);
        });
        req.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8').trim();
            if (text === '') {
                resolvePromise({});
                return;
            }
            try {
                resolvePromise(JSON.parse(text));
            }
            catch {
                rejectPromise(new Error('请求体不是合法 JSON'));
            }
        });
        req.on('error', (error) => rejectPromise(error instanceof Error ? error : new Error(String(error))));
    });
}
function asRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
function pickString(record, key) {
    const value = record[key];
    return typeof value === 'string' ? value : undefined;
}
/** 归一化角色：只有 owner / member / unconfigured 三态。 */
function roleOf(state) {
    const raw = String(state.identity.role ?? '').trim().toLowerCase();
    if (raw === 'owner')
        return 'owner';
    if (raw === 'member')
        return 'member';
    return 'unconfigured';
}
/**
 * 所有者保留动作的 HTTP 复判。
 *
 * 为什么必须在这里也判一次：工具层由 tools.guard 拦截，但审批看板走的是 HTTP 接口。
 * 共享成员只要能敲到 /config 或 /decide，就能给自己提权、自己批自己的单，所以 HTTP
 * 层按同一份状态再判一次。未配置（unconfigured）放行，否则首次配置都做不了。
 */
function ownerReservedReason(state, action) {
    if (action !== 'config' && action !== 'decide' && action !== 'approvals/clear' && action !== 'approvals/purge')
        return undefined;
    if (roleOf(state) !== 'member')
        return undefined;
    const what = action === 'config' ? '修改身份与授权范围' : action === 'decide' ? '裁决审批单' : action === 'approvals/purge' ? '清空审批单' : '清理裁决记录';
    return ('所有者保留操作：当前角色是共享成员（' +
        (state.identity.member || '未署名') +
        '），不能在浏览器接口里' +
        what +
        '。请让工作区所有者在本地把角色切回 owner 后再操作。');
}
function subPath(url, prefix) {
    const path = (url ?? '').split('?')[0] ?? '';
    const rest = path.startsWith(prefix) ? path.slice(prefix.length) : '';
    return rest.replace(/^\/+|\/+$/g, '');
}
export function createHandler(prefix) {
    return async function handler(req, res) {
        const action = subPath(req.url, prefix);
        const method = (req.method ?? 'GET').toUpperCase();
        try {
            if (!KNOWN_ACTIONS.has(action))
                return sendJson(res, 404, { ok: false, message: '未知动作：' + action });
            if (action === '' || action === 'state') {
                if (method !== 'GET' && method !== 'HEAD')
                    return sendJson(res, 405, { ok: false, message: '只支持 GET' });
                return sendJson(res, 200, { ok: true, ...snapshot(await warmCache()), remote: remoteSummary(), build: buildStatus() });
            }
            if (action === 'audit' || action === 'audit/export') {
                if (method !== 'GET' && method !== 'HEAD')
                    return sendJson(res, 405, { ok: false, message: '只支持 GET' });
                const current = await readState();
                if (action === 'audit') {
                    const rows = auditRows(current);
                    return sendJson(res, 200, { ok: true, count: rows.length, rows });
                }
                const csv = auditCsv(current);
                res.writeHead(200, {
                    'content-type': 'text/csv; charset=utf-8',
                    'content-disposition': 'attachment; filename="dsh-suite-collab-audit.csv"',
                    'cache-control': 'no-store',
                });
                res.end(csv);
                return;
            }
            if (method !== 'POST')
                return sendJson(res, 405, { ok: false, message: '只支持 POST' });
            const body = asRecord(await readBody(req));
            // 安全账号：排在「所有者保留操作」判定之前。否则一旦角色被切成共享成员，连登录
            // 都进不来，只能去关开插件。本机回环请求也不受该判定限制。
            if (action === 'login') {
                try {
                    const next = await login({ account: pickString(body, 'account') ?? '', password: pickString(body, 'password') ?? '' });
                    return sendJson(res, 200, { ok: true, ...next });
                }
                catch (error) {
                    return sendJson(res, 401, { ok: false, message: error instanceof Error ? error.message : String(error) });
                }
            }
            if (action === 'logout')
                return sendJson(res, 200, { ok: true, ...(await logout()) });
            // 供其他四个包的面板写操作调用：面板保存不经过 tools/pre-execute，只能走这一道。
            if (action === 'remote-gate') {
                const tool = pickString(body, 'tool') ?? '';
                if (tool.trim() === '')
                    return sendJson(res, 400, { ok: false, message: '要带 tool' });
                const result = await remoteGate(tool, body['args'] ?? null, pickString(body, 'member') ?? '');
                return sendJson(res, 200, { ok: true, ...result });
            }
            const denied = ownerReservedReason(await readState(), action);
            if (denied !== undefined)
                return sendJson(res, 403, { ok: false, message: denied });
            if (action === 'config') {
                const rootsRaw = body['roots'];
                const roots = Array.isArray(rootsRaw)
                    ? rootsRaw.filter((item) => typeof item === 'string')
                    : typeof rootsRaw === 'string'
                        ? rootsRaw
                        : undefined;
                const exemptRaw = body['exemptSessions'];
                const exemptSessions = Array.isArray(exemptRaw)
                    ? exemptRaw.filter((item) => typeof item === 'string')
                    : typeof exemptRaw === 'string'
                        ? exemptRaw
                        : undefined;
                const next = await configure({
                    member: pickString(body, 'member'),
                    role: pickString(body, 'role'),
                    workspace: pickString(body, 'workspace'),
                    roots,
                    exemptSessions,
                });
                return sendJson(res, 200, { ok: true, ...next });
            }
            if (action === 'request') {
                const title = pickString(body, 'title') ?? '';
                if (title.trim() === '')
                    return sendJson(res, 400, { ok: false, message: 'title 不能为空' });
                const created = await requestApproval({
                    kind: pickString(body, 'kind'),
                    title,
                    detail: body['detail'] ?? null,
                    signature: pickString(body, 'signature'),
                    requester: {
                        member: pickString(body, 'member'),
                        sessionId: pickString(body, 'sessionId'),
                    },
                });
                return sendJson(res, 200, { ok: true, approval: created.approval, ...created.snapshot });
            }
            if (action === 'decide') {
                const id = pickString(body, 'id') ?? '';
                const action_ = pickString(body, 'action');
                if (id === '')
                    return sendJson(res, 400, { ok: false, message: 'id 不能为空' });
                if (action_ !== 'approve' && action_ !== 'reject') {
                    return sendJson(res, 400, { ok: false, message: 'action 只能是 approve / reject' });
                }
                const next = await decide({ id, action: action_, note: pickString(body, 'note'), by: pickString(body, 'by') });
                return sendJson(res, 200, { ok: true, ...next });
            }
            if (action === 'audit' || action === 'audit/export') {
                const current = await readState();
                if (action === 'audit') {
                    return sendJson(res, 200, { ok: true, count: auditRows(current).length, rows: auditRows(current) });
                }
                const csv = auditCsv(current);
                res.writeHead(200, {
                    'content-type': 'text/csv; charset=utf-8',
                    'content-disposition': 'attachment; filename="dsh-suite-collab-audit.csv"',
                    'cache-control': 'no-store',
                });
                res.end(csv);
                return;
            }
            if (action === 'approvals/purge') {
                return sendJson(res, 200, { ok: true, ...(await purgeApprovals()) });
            }
            if (action === 'approvals/clear') {
                return sendJson(res, 200, { ok: true, ...(await clearDecided()) });
            }
            if (action === 'denials/clear') {
                return sendJson(res, 200, { ok: true, ...(await clearDenials()) });
            }
            return sendJson(res, 404, { ok: false, message: '未知动作：' + action });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            sendJson(res, 400, { ok: false, message });
        }
    };
}

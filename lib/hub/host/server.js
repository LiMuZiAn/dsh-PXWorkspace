import { collabApproved, collabRequest, collabStatus } from './local.js';
import { payloadRoot, readPayloadFile, readPayloadManifest } from './payload.js';
import { containsLocalPath, redactDeep } from './redact.js';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { audit, readAssetPayload, tokenTtlMs, generatePairingCode, generateToken, hashToken, lanAddresses, nowIso, readAudit, readState, updateState, updateState as mutate, verifyToken, locateToken, tokenExpired } from './store.js';
const PAIRING_TTL_MS = 5 * 60 * 1000;
const BODY_LIMIT = 64 * 1024;
function json(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(text);
}
function deniedStatus(auth) {
    return typeof auth.status === 'number' ? auth.status : 401;
}
async function readBody(req) {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
        const buf = Buffer.from(chunk);
        total += buf.length;
        if (total > BODY_LIMIT)
            throw new Error('请求体过大');
        chunks.push(buf);
    }
    if (total === 0)
        return {};
    try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        return parsed !== null && typeof parsed === 'object' ? parsed : {};
    }
    catch {
        throw new Error('请求体不是合法 JSON');
    }
}
function bearer(req) {
    const header = req.headers['authorization'];
    if (typeof header !== 'string')
        return '';
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    return match ? match[1].trim() : '';
}
function remoteOf(req) {
    const addr = req.socket.remoteAddress || 'unknown';
    return addr.replace(/^::ffff:/, '');
}
function pathOf(req) {
    const url = req.url || '/';
    const index = url.indexOf('?');
    return index >= 0 ? url.slice(0, index) : url;
}
/** token 能不能看这条资产：没白名单就是全部可见；给了就按 kinds / keys（kind:key 或 key）算。 */
function canSee(token, kind, key) {
    const allow = token.allow;
    if (allow === undefined)
        return true;
    const kinds = allow.kinds ?? [];
    const keys = allow.keys ?? [];
    if (kinds.length === 0 && keys.length === 0)
        return true;
    if (kinds.includes(kind))
        return true;
    if (keys.includes(kind + ':' + key) || keys.includes(key))
        return true;
    return false;
}
/** 配对时可以从请求里带白名单：kinds=['agent'] 或 keys=['agent:dali','kb:WebGL']。 */
function allowFrom(body) {
    const kinds = (Array.isArray(body['kinds']) ? body['kinds'] : [])
        .filter((item) => typeof item === 'string')
        .filter((item) => item === 'workflow' || item === 'kb' || item === 'agent');
    const keys = (Array.isArray(body['keys']) ? body['keys'] : [])
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim())
        .filter((item) => item !== '');
    if (kinds.length === 0 && keys.length === 0)
        return undefined;
    return {
        ...(kinds.length > 0 ? { kinds: kinds } : {}),
        ...(keys.length > 0 ? { keys } : {}),
    };
}
export function createRuntime() {
    let server;
    let port = 0;
    let bind = '127.0.0.1';
    const pairings = new Map();
    /** 简单限流：每个 token 每分钟最多 RATE_LIMIT 次，局域网里被刷也不至于打满。 */
    const configured = Number(process.env['DSH_SUITE_HUB_RATE_LIMIT'] ?? '');
    const RATE_LIMIT = Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 300;
    const hits = new Map();
    function rateLimited(key) {
        const now = Date.now();
        const window = (hits.get(key) ?? []).filter((at) => now - at < 60_000);
        if (window.length >= RATE_LIMIT) {
            hits.set(key, window);
            return true;
        }
        window.push(now);
        hits.set(key, window);
        return false;
    }
    async function requireToken(req, scope, options = {}) {
        const raw = bearer(req);
        if (raw === '')
            return { error: '缺少 Authorization: Bearer <token>' };
        if (options.skipRateLimit !== true && rateLimited(hashToken(raw))) {
            return { error: '请求太频繁（每分钟上限 ' + RATE_LIMIT + ' 次），稍后再试', status: 429 };
        }
        const state = await readState();
        const token = verifyToken(state, raw);
        if (token === undefined) {
            const known = locateToken(state, raw);
            if (known !== undefined && tokenExpired(known)) {
                return { error: 'token 已过期（到期时间 ' + String(known.expiresAt) + '），请在枢纽端重新生成配对码' };
            }
            return { error: 'token 无效或已被吊销' };
        }
        if (!token.scopes.includes(scope))
            return { error: 'token 缺少 ' + scope + ' 作用域' };
        const remote = remoteOf(req);
        void updateState((next) => {
            const hit = next.tokens.find((item) => item.id === token.id);
            if (hit) {
                hit.lastSeenAt = nowIso();
                if (remote !== '' && remote !== 'unknown')
                    hit.lastRemote = remote;
            }
        }).catch(() => undefined);
        return { token };
    }
    async function handle(req, res) {
        const path = pathOf(req);
        const method = (req.method || 'GET').toUpperCase();
        const state = await readState();
        if (path === '/api/hub/ping' && method === 'GET') {
            json(res, 200, { ok: true, hub: state.hub.name, version: 1, time: nowIso(), lan: lanAddresses() });
            return;
        }
        // 需要 token 的「回声」接口：使用方拿它验证「地址通 + token 仍然有效」，
        // 通过时 requireToken 会顺手刷新 lastSeenAt，主机端因此看得到对方还在线。
        if (path === '/api/hub/whoami' && method === 'GET') {
            const auth = await requireToken(req, 'read');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            json(res, 200, {
                ok: true,
                hub: state.hub.name,
                id: auth.token.id,
                label: auth.token.label,
                scopes: auth.token.scopes,
                expiresAt: auth.token.expiresAt ?? '',
                time: nowIso(),
            });
            return;
        }
        if (path === '/api/hub/pair' && method === 'POST') {
            let body;
            try {
                body = await readBody(req);
            }
            catch (error) {
                json(res, 400, { ok: false, message: String(error.message) });
                return;
            }
            const code = typeof body['code'] === 'string' ? body['code'].trim() : '';
            const ticket = pairings.get(code);
            if (ticket === undefined || ticket.expiresAt < Date.now()) {
                pairings.delete(code);
                json(res, 403, { ok: false, message: '配对码无效或已过期，请在枢纽端重新生成' });
                return;
            }
            pairings.delete(code);
            const token = generateToken();
            const label = ticket.label || (typeof body['label'] === 'string' ? body['label'] : '同事设备');
            const scopes = ['read', 'suggest'];
            const record = {
                id: 'tok-' + Math.random().toString(36).slice(2, 10),
                label,
                hash: hashToken(token),
                prefix: token.slice(0, 10) + '…',
                scopes,
                createdAt: nowIso(),
                expiresAt: new Date(Date.now() + tokenTtlMs()).toISOString(),
                ...(ticket.allow !== undefined ? { allow: ticket.allow } : allowFrom(body) !== undefined ? { allow: allowFrom(body) } : {}),
            };
            await updateState((next) => {
                next.tokens.push(record);
            });
            await audit({ event: 'pair', token: record.id, label, remote: remoteOf(req) });
            json(res, 200, {
                ok: true,
                token,
                id: record.id,
                label,
                scopes,
                ...(record.allow !== undefined ? { allow: record.allow } : {}),
                expiresAt: record.expiresAt,
                message: '配对成功（token 有效至 ' + record.expiresAt + '），请把这串 token 存在使用方',
            });
            return;
        }
        if (path === '/api/hub/manifest' && method === 'GET') {
            const auth = await requireToken(req, 'read');
            if ('error' in auth) {
                await audit({ event: 'manifest-denied', remote: remoteOf(req), detail: auth.error });
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            await audit({ event: 'manifest', token: auth.token.id, label: auth.token.label, remote: remoteOf(req) });
            const visible = state.assets.filter((item) => canSee(auth.token, item.kind, item.key));
            json(res, 200, { ok: true, hub: state.hub.name, version: 1, assets: visible, count: visible.length });
            return;
        }
        if (path === '/api/hub/assets' && method === 'GET') {
            const auth = await requireToken(req, 'read');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            await audit({ event: 'assets', token: auth.token.id, label: auth.token.label, remote: remoteOf(req) });
            json(res, 200, {
                ok: true,
                hub: state.hub.name,
                assets: state.assets
                    .filter((item) => canSee(auth.token, item.kind, item.key))
                    .map((item) => ({ kind: item.kind, key: item.key, title: item.title, version: item.version, fingerprint: item.fingerprint, publishedAt: item.publishedAt })),
            });
            return;
        }
        if (path === '/api/hub/asset' && method === 'GET') {
            const auth = await requireToken(req, 'read');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            const query = (req.url || '').split('?')[1] || '';
            const params = new URLSearchParams(query);
            const kind = params.get('kind') || '';
            const key = params.get('key') || '';
            const hit = state.assets.find((item) => item.kind === kind && item.key === key);
            if (hit === undefined) {
                json(res, 404, { ok: false, message: '没有这个资产：' + kind + '/' + key });
                return;
            }
            if (!canSee(auth.token, kind, key)) {
                // 对当前设备没授权：不跟 404 混在一起，否则排查时分不清「不存在」和「不给看」。
                await audit({ event: 'asset-denied', token: auth.token.id, label: auth.token.label, remote: remoteOf(req), detail: kind + '/' + key });
                json(res, 403, { ok: false, message: '这台设备没有被授权读取该资产（' + kind + '/' + key + '）；要的话让主机在配对时把范围放开或重新配对。' });
                return;
            }
            // 正文优先从磁盘读（0.2.0 起状态文件只留元数据）；老状态里带 payload 的直接用。
            const payload = hit.payload !== undefined ? hit.payload : await readAssetPayload(kind, key);
            if (payload === undefined) {
                json(res, 409, { ok: false, message: '对端这条资产没有正文（清单里有、hub-assets 里没有），请提供方重新发布一次再拉' });
                return;
            }
            const redacted = containsLocalPath(payload);
            await audit({ event: 'asset', token: auth.token.id, label: auth.token.label, remote: remoteOf(req), detail: kind + '/' + key });
            json(res, 200, { ok: true, asset: { ...hit, payload: redactDeep(payload) }, redacted });
            return;
        }
        if (path === '/api/hub/plugin/manifest' && method === 'GET') {
            const auth = await requireToken(req, 'read');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            const manifest = await readPayloadManifest();
            if (manifest === undefined) {
                json(res, 404, { ok: false, message: '主机还没准备插件下发目录（' + payloadRoot() + '），让主机跑一次 npm run payload' });
                return;
            }
            await audit({ event: 'plugin-manifest', token: auth.token.id, label: auth.token.label, remote: remoteOf(req), detail: 'v' + manifest.version });
            json(res, 200, { ok: true, hub: state.hub.name, fileUrl: '/api/hub/plugin/file', ...manifest });
            return;
        }
        if (path === '/api/hub/plugin/file' && method === 'GET') {
            // 一次更新要下 151 个文件，不能卡在每分钟 120 次的限流上。
            const auth = await requireToken(req, 'read', { skipRateLimit: true });
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            const query = (req.url || '').split('?')[1] || '';
            const params = new URLSearchParams(query);
            const pkg = params.get('pkg') || '';
            const rel = params.get('path') || '';
            const file = await readPayloadFile(pkg, rel);
            if (!file.ok) {
                json(res, 404, { ok: false, message: file.message });
                return;
            }
            await audit({ event: 'plugin-file', token: auth.token.id, label: auth.token.label, remote: remoteOf(req), detail: pkg + '/' + rel });
            res.writeHead(200, {
                'content-type': 'application/octet-stream',
                'content-length': String(file.body.length),
                'cache-control': 'no-store',
            });
            res.end(file.body);
            return;
        }
        if (path === '/api/hub/request' && method === 'POST') {
            const auth = await requireToken(req, 'suggest');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            let body;
            try {
                body = await readBody(req);
            }
            catch (error) {
                json(res, 400, { ok: false, message: String(error.message) });
                return;
            }
            const tool = typeof body['tool'] === 'string' ? body['tool'].trim() : '';
            const signature = typeof body['signature'] === 'string' ? body['signature'].trim() : '';
            const title = typeof body['title'] === 'string' ? body['title'].trim() : '';
            if (tool === '' || signature === '') {
                json(res, 400, { ok: false, message: '申请要带 tool 与 signature' });
                return;
            }
            const state = await readState();
            const existing = state.requests.find((item) => item.status === 'pending' && item.tool === tool && item.signature === signature);
            if (existing !== undefined) {
                json(res, 200, { ok: true, duplicate: true, request: existing, message: '同一个调用已经在审批队列里，等枢纽端处理' });
                return;
            }
            const record = await mutate((next) => {
                const item = {
                    id: 'req-' + Math.random().toString(36).slice(2, 10),
                    at: nowIso(),
                    tool,
                    title: title === '' ? tool : title,
                    detail: body['detail'] ?? null,
                    signature,
                    from: auth.token.label,
                    status: 'pending',
                };
                next.requests.unshift(item);
                return item;
            });
            const approvalId = await collabRequest({
                kind: tool,
                title: '远程写操作：' + (title === '' ? tool : title),
                detail: { tool, signature, from: record.from, detail: record.detail },
                signature,
                requester: { member: record.from, sessionId: record.id },
            });
            if (approvalId !== undefined) {
                await mutate((next) => {
                    const hit = next.requests.find((item) => item.id === record.id);
                    if (hit !== undefined)
                        hit.approvalId = approvalId;
                });
            }
            await audit({ event: 'request', token: auth.token.id, label: auth.token.label, remote: remoteOf(req), detail: tool + ' ' + signature });
            json(res, 200, {
                ok: true,
                request: { ...record, approvalId },
                approvalId,
                message: approvalId === undefined ? '申请已收到，但枢纽端没登记上审批单（检查协同插件是否启用）' : '申请已登记到枢纽端的协同审批队列',
            });
            return;
        }
        if (path === '/api/hub/approvals' && method === 'GET') {
            const auth = await requireToken(req, 'read');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            const url = new URL(req.url ?? '/', 'http://127.0.0.1');
            const tool = (url.searchParams.get('tool') ?? '').trim();
            const signature = (url.searchParams.get('signature') ?? '').trim();
            if (tool === '' || signature === '') {
                json(res, 400, { ok: false, message: '要带 tool 与 signature' });
                return;
            }
            const state = await readState();
            let hit = state.requests.find((item) => item.tool === tool && item.signature === signature);
            if (hit !== undefined && hit.status === 'pending' && hit.approvalId !== undefined) {
                const live = await collabStatus(hit.approvalId);
                if (live === 'approved' || live === 'rejected') {
                    const id = hit.id;
                    await mutate((next) => {
                        const row = next.requests.find((item) => item.id === id);
                        if (row !== undefined) {
                            row.status = live;
                            row.decidedAt = nowIso();
                        }
                    });
                    hit = { ...hit, status: live, decidedAt: nowIso() };
                }
            }
            if (hit === undefined) {
                const approved = await collabApproved(tool, signature);
                json(res, 200, { ok: true, status: approved ? 'approved' : 'unknown', tool, signature });
                return;
            }
            json(res, 200, { ok: true, status: hit.status, id: hit.id, approvalId: hit.approvalId ?? '', decidedAt: hit.decidedAt ?? '', tool, signature });
            return;
        }
        if (path === '/api/hub/contributions' && method === 'GET') {
            const auth = await requireToken(req, 'read');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            const state = await readState();
            const url = new URL(req.url || '/', 'http://local');
            const status = url.searchParams.get('status') ?? '';
            const rows = state.contributions
                .filter((item) => status === '' || item.status === status)
                .slice(-100)
                .reverse();
            json(res, 200, { ok: true, hub: state.hub.name, contributions: rows });
            return;
        }
        if (path === '/api/hub/contribute' && method === 'POST') {
            const auth = await requireToken(req, 'suggest');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            let body;
            try {
                body = await readBody(req);
            }
            catch (error) {
                json(res, 400, { ok: false, message: String(error.message) });
                return;
            }
            const rawKind = body['kind'];
            if (rawKind !== 'workflow' && rawKind !== 'kb' && rawKind !== 'agent') {
                json(res, 400, { ok: false, message: 'kind 只能是 workflow / kb / agent' });
                return;
            }
            const kind = rawKind;
            const key = String(body['key'] ?? '').trim();
            if (key === '') {
                json(res, 400, { ok: false, message: '缺少 key（智能体 id / 工作流 id / 知识库分类名）' });
                return;
            }
            const title = String(body['title'] ?? key).trim() || key;
            const payload = body['payload'];
            if (payload === undefined || payload === null) {
                json(res, 400, { ok: false, message: '缺少 payload（成果正文）' });
                return;
            }
            const action = body['action'] === 'update' ? 'update' : 'create';
            const from = typeof auth.token.label === 'string' ? auth.token.label : '同事';
            const existing = (await readState()).contributions.find((item) => item.status === 'pending' && item.kind === kind && item.key === key);
            if (existing !== undefined) {
                json(res, 200, { ok: true, duplicate: true, id: existing.id, approvalId: existing.approvalId ?? '', message: '这条成果已经提交过，等待主机审批' });
                return;
            }
            const id = 'ct-' + randomBytes(5).toString('hex');
            const approvalId = await collabRequest({
                kind: 'hub_contribute',
                title: '同事提交' + (action === 'update' ? '修改' : '新增') + '：' + title,
                detail: { kind, key, title, action, from },
                signature: 'ct-' + kind + '-' + key,
                requester: { member: from },
            });
            const record = {
                id,
                at: nowIso(),
                kind,
                key,
                title,
                action,
                payload,
                from,
                status: 'pending',
                ...(approvalId === undefined ? {} : { approvalId }),
            };
            await updateState((state) => {
                state.contributions.push(record);
            });
            await audit({ event: 'contribute', label: from, detail: kind + '/' + key + ' ' + action });
            json(res, 200, { ok: true, id, approvalId: approvalId ?? '', message: '已提交到主机的待审队列，主机批准后会写进主库' });
            return;
        }
        if (path === '/api/hub/suggest' && method === 'POST') {
            const auth = await requireToken(req, 'suggest');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            let body;
            try {
                body = await readBody(req);
            }
            catch (error) {
                json(res, 400, { ok: false, message: String(error.message) });
                return;
            }
            const kind = body['kind'] === 'kb' || body['kind'] === 'agent' ? body['kind'] : 'workflow';
            const key = typeof body['key'] === 'string' ? body['key'].trim() : '';
            const text = typeof body['text'] === 'string' ? body['text'].trim() : '';
            if (key === '' || text === '') {
                json(res, 400, { ok: false, message: '建议要带 key 与 text' });
                return;
            }
            const record = await mutate((next) => {
                const item = {
                    id: 'sug-' + Math.random().toString(36).slice(2, 10),
                    at: nowIso(),
                    kind,
                    key,
                    title: typeof body['title'] === 'string' ? String(body['title']) : '',
                    text,
                    from: auth.token.label,
                    status: 'pending',
                };
                next.suggestions.unshift(item);
                return item;
            });
            const approvalId = await collabRequest({
                kind: 'hub_suggestion',
                title: '同事建议：' + kind + '/' + key,
                detail: { suggestionId: record.id, from: record.from, kind, key, text },
            });
            if (approvalId !== undefined) {
                await mutate((next) => {
                    const hit = next.suggestions.find((item) => item.id === record.id);
                    if (hit !== undefined)
                        hit.approvalId = approvalId;
                });
            }
            await audit({ event: 'suggest', token: auth.token.id, label: auth.token.label, remote: remoteOf(req), detail: kind + '/' + key });
            json(res, 200, {
                ok: true,
                suggestion: { ...record, approvalId },
                message: approvalId === undefined ? '建议已收到，等枢纽端审批' : '建议已收到，并已登记到协同审批队列（' + approvalId + '）',
            });
            return;
        }
        if (path === '/api/hub/audit' && method === 'GET') {
            const auth = await requireToken(req, 'admin');
            if ('error' in auth) {
                json(res, deniedStatus(auth), { ok: false, message: auth.error });
                return;
            }
            json(res, 200, { ok: true, entries: await readAudit(50) });
            return;
        }
        json(res, 404, { ok: false, message: '未知路径：' + path });
    }
    return {
        status() {
            return { running: server !== undefined, port, bind };
        },
        async start() {
            if (server !== undefined)
                return { port, bind };
            const state = await readState();
            const wantPort = state.hub.port;
            const wantBind = state.hub.bind;
            const created = createServer((req, res) => {
                handle(req, res).catch((error) => {
                    json(res, 500, { ok: false, message: String(error.message) });
                });
            });
            await new Promise((resolve, reject) => {
                created.once('error', (error) => reject(error));
                created.listen(wantPort, wantBind, () => resolve());
            });
            server = created;
            port = wantPort;
            bind = wantBind;
            await audit({ event: 'start', detail: wantBind + ':' + String(wantPort) });
            return { port, bind };
        },
        async stop() {
            const current = server;
            if (current === undefined)
                return;
            server = undefined;
            await new Promise((resolve) => current.close(() => resolve()));
            await audit({ event: 'stop' });
        },
        async createPairing(label, allow) {
            const code = generatePairingCode();
            const expiresAt = Date.now() + PAIRING_TTL_MS;
            // 配对时就把授权范围定下来，比事后改 token 简单，也不用多一个接口。
            const scope = allowFrom({ ...(allow ?? {}) });
            pairings.set(code, { expiresAt, label, ...(scope !== undefined ? { allow: scope } : {}) });
            await audit({ event: 'pairing-created', label, ...(scope !== undefined ? { detail: JSON.stringify(scope) } : {}) });
            return { code, label, expiresAt: new Date(expiresAt).toISOString(), ...(scope !== undefined ? { allow: scope } : {}) };
        },
    };
}

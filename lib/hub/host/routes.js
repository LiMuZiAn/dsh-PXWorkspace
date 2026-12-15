import { buildStatus } from './build.js';
import { audit, lanAddresses, readAudit, readState, statePath, updateState } from './store.js';
import { buildAsset, listPublishable, publish, unpublish } from './publish.js';
import { connect, contribute, disconnect, getLastSync, pull, pullAll, sharedKbRoot, sync, testClients, testPeer } from './consumer.js';
import { collabDecide, collabRole } from './local.js';
import { applyUpdate, checkUpdate } from './updater.js';
import { applyContribution } from './apply.js';
function send(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(text);
}
async function body(req) {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
        const buf = Buffer.from(chunk);
        total += buf.length;
        if (total > 512 * 1024)
            throw new Error('请求体过大');
        chunks.push(buf);
    }
    if (total === 0)
        return {};
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed !== null && typeof parsed === 'object' ? parsed : {};
}
export async function snapshot(runtime) {
    const state = await readState();
    const status = runtime.status();
    return {
        hub: state.hub,
        running: status.running,
        listening: status.running ? status.bind + ':' + String(status.port) : '',
        lan: lanAddresses(),
        consumer: {
            url: state.consumer.url,
            label: state.consumer.label,
            paired: state.consumer.token !== '',
            lastSyncAt: state.consumer.lastSyncAt,
            lastCheckAt: state.consumer.lastCheckAt ?? '',
            lastCheckOk: state.consumer.lastCheckOk ?? false,
            lastCheckMs: state.consumer.lastCheckMs ?? 0,
            lastCheckMessage: state.consumer.lastCheckMessage ?? '',
        },
        pulled: state.pulled,
        suggestions: state.suggestions.slice(0, 50),
        requests: state.requests.slice(0, 50),
        contributions: state.contributions.slice(-50).reverse(),
        tokens: state.tokens.map((item) => ({
            id: item.id,
            label: item.label,
            prefix: item.prefix,
            scopes: item.scopes,
            createdAt: item.createdAt,
            allow: item.allow ?? null,
            expiresAt: item.expiresAt ?? '',
            expired: (() => {
                if (item.expiresAt === undefined || item.expiresAt === '')
                    return false;
                const at = Date.parse(item.expiresAt);
                return Number.isFinite(at) && at <= Date.now();
            })(),
            lastSeenAt: item.lastSeenAt ?? '',
            lastRemote: item.lastRemote ?? '',
        })),
        assets: state.assets,
        audit: await readAudit(20),
        statePath: statePath(),
        sharedKb: sharedKbRoot(),
        // 上次 sync 看到的待取内容（本地没有 / 版本更低）。面板据此打红点，不必为了一个数字再同步。
        remotePending: (() => {
            const hit = getLastSync();
            if (hit === null)
                return { checkedAt: '', hub: '', count: 0, fresh: 0, items: [] };
            return {
                checkedAt: hit.at,
                hub: hit.hub,
                count: hit.pending.length,
                fresh: hit.pending.filter((row) => row.pulledVersion === null).length,
                items: hit.pending.slice(0, 20),
            };
        })(),
    };
}
export function createHandler(prefix, runtime) {
    const KNOWN = new Set(['', 'state', 'config', 'pair', 'start', 'stop', 'revoke', 'audit', 'publishable', 'publish', 'unpublish', 'connect', 'disconnect', 'sync', 'pull', 'pullall', 'suggestions', 'decide', 'purge', 'requests', 'request-decide', 'plugin-update', 'contributions', 'contribute-decide', 'contribute', 'test-peer', 'test-clients']);
    return async function handler(req, res) {
        const url = req.url || prefix;
        const rest = url.startsWith(prefix) ? url.slice(prefix.length) : '';
        const action = rest.replace(/^\/+/, '').replace(/\/+$/, '').split('/')[0] || '';
        if (!KNOWN.has(action)) {
            send(res, 404, { ok: false, message: '未知路径：' + url });
            return;
        }
        const method = (req.method || 'GET').toUpperCase();
        try {
            if (action === 'publishable') {
                if (method !== 'GET') {
                    send(res, 405, { ok: false, message: '这个动作只接受 GET' });
                    return;
                }
                send(res, 200, { ok: true, ...(await listPublishable()) });
                return;
            }
            if (action === '' || action === 'state' || action === 'audit' || action === 'suggestions' || action === 'requests') {
                if (method !== 'GET') {
                    send(res, 405, { ok: false, message: '这个动作只接受 GET' });
                    return;
                }
                send(res, 200, { ...(await snapshot(runtime)), build: buildStatus() });
                return;
            }
            if (method !== 'POST') {
                send(res, 405, { ok: false, message: '这个动作只接受 POST' });
                return;
            }
            const input = await body(req);
            if (action === 'config') {
                const name = typeof input['name'] === 'string' ? input['name'].trim() : '';
                const port = Number(input['port']);
                const bind = typeof input['bind'] === 'string' ? input['bind'].trim() : '';
                const enabled = typeof input['enabled'] === 'boolean' ? input['enabled'] : undefined;
                await updateState((state) => {
                    if (name !== '')
                        state.hub.name = name;
                    if (Number.isFinite(port) && port > 0 && port < 65536)
                        state.hub.port = Math.floor(port);
                    if (bind !== '')
                        state.hub.bind = bind;
                    if (enabled !== undefined)
                        state.hub.enabled = enabled;
                });
                send(res, 200, { ok: true, ...(await snapshot(runtime)) });
                return;
            }
            if (action === 'publish') {
                const kind = (typeof input['kind'] === 'string' ? input['kind'] : 'workflow');
                const keys = Array.isArray(input['keys']) ? input['keys'].map((item) => String(item)) : [];
                if (keys.length === 0) {
                    send(res, 400, { ok: false, message: '要发布哪些？传 keys（工作流 id / 知识库分类 / 预设 id）' });
                    return;
                }
                const results = await publish(kind, keys);
                send(res, 200, { ...(await snapshot(runtime)), results, ok: true });
                return;
            }
            if (action === 'unpublish') {
                const kind = (typeof input['kind'] === 'string' ? input['kind'] : 'workflow');
                const key = typeof input['key'] === 'string' ? input['key'].trim() : '';
                const removed = await unpublish(kind, key);
                send(res, removed ? 200 : 404, { ok: removed, message: removed ? '已下架' : '没有这个资产', ...(await snapshot(runtime)) });
                return;
            }
            if (action === 'connect') {
                const result = await connect(input);
                send(res, 200, { ...(await snapshot(runtime)), ...result, ok: true });
                return;
            }
            if (action === 'disconnect') {
                await disconnect();
                send(res, 200, { ...(await snapshot(runtime)), message: '已断开与对端的连接', ok: true });
                return;
            }
            if (action === 'sync') {
                const result = await sync();
                send(res, 200, { ok: true, ...result });
                return;
            }
            if (action === 'test-peer') {
                // ok 永远是 true（请求本身成功），连通与否在 check.ok 里 —— 面板要能显示「不通」的细节，不能被当成接口失败。
                const check = await testPeer();
                send(res, 200, { ok: true, check, ...(await snapshot(runtime)) });
                return;
            }
            if (action === 'test-clients') {
                const check = await testClients();
                send(res, 200, { ok: true, check });
                return;
            }
            if (action === 'pullall') {
                const result = await pullAll();
                send(res, 200, result);
                return;
            }
            if (action === 'pull') {
                const kind = (typeof input['kind'] === 'string' ? input['kind'] : 'workflow');
                const key = typeof input['key'] === 'string' ? input['key'].trim() : '';
                if (key === '') {
                    send(res, 400, { ok: false, message: '要拉哪个资产？传 key' });
                    return;
                }
                const result = await pull(kind, key);
                send(res, 200, { ...(await snapshot(runtime)), ...result, ok: true });
                return;
            }
            if (action === 'plugin-update') {
                // 注意：body 已在上面读过一次（input），再读一次会拿到空对象。
                const what = typeof input['action'] === 'string' ? input['action'] : 'check';
                if (what === 'apply') {
                    const origin = typeof input['origin'] === 'string' ? input['origin'] : '';
                    send(res, 200, { ...(await applyUpdate(origin)), ok: true });
                    return;
                }
                send(res, 200, { ...(await checkUpdate()), ok: true });
                return;
            }
            if (action === 'purge') {
                // 维护用：清掉测试留下的建议与「已拉取」记录；资产、token、审计都不动。
                const result = await updateState((state) => {
                    const suggestions = state.suggestions.length;
                    const requests = state.requests.length;
                    const contributions = state.contributions.length;
                    state.requests = [];
                    state.contributions = [];
                    const pulled = state.pulled.length;
                    state.suggestions = [];
                    state.pulled = [];
                    return { suggestions, requests, contributions, pulled };
                });
                return send(res, 200, { ok: true, ...result });
            }
            if (action === 'contribute') {
                // 主机自己也走同一条「提交成果」路径，用来验链路；真正的主体是同事端。
                // 注意：body 已在前面读过一次（input），这里不能再读，否则拿到空对象。
                const kind = input['kind'];
                if (kind !== 'workflow' && kind !== 'kb' && kind !== 'agent') {
                    return send(res, 400, { ok: false, message: 'kind 只能是 workflow / kb / agent' });
                }
                const key = typeof input['key'] === 'string' ? input['key'].trim() : '';
                if (key === '')
                    return send(res, 400, { ok: false, message: '要带 key' });
                const state = await readState();
                if (state.consumer.token !== '') {
                    // 已配对主机：走主机待审队列，主机批准后才进主库。
                    const sent = await contribute(kind, key);
                    return send(res, 200, { ok: sent.ok, message: sent.message, id: sent.id, ...(await snapshot(runtime)) });
                }
                const built = await buildAsset(kind, key);
                if (built === undefined)
                    return send(res, 404, { ok: false, message: '本机没有这个资产：' + kind + '/' + key });
                const apply = await applyContribution({
                    id: 'ct-local',
                    at: new Date().toISOString(),
                    kind,
                    key,
                    title: built.title,
                    action: input['action'] === 'update' ? 'update' : 'create',
                    payload: built.payload,
                    from: '本机',
                    status: 'approved',
                });
                return send(res, 200, { ok: apply.ok, message: apply.message, ...(await snapshot(runtime)) });
            }
            if (action === 'contribute-decide') {
                const id = typeof input['id'] === 'string' ? input['id'].trim() : '';
                const status = input['status'] === 'approved' ? 'approved' : 'rejected';
                if (id === '')
                    return send(res, 400, { ok: false, message: '要带成果 id' });
                if ((await collabRole()) === 'member') {
                    return send(res, 403, { ok: false, message: '所有者保留操作：当前是共享成员，不能把同事成果写进主库；请让工作区所有者裁决。' });
                }
                const hit = (await readState()).contributions.find((item) => item.id === id);
                if (hit === undefined)
                    return send(res, 404, { ok: false, message: '没有这条成果记录' });
                if (hit.status !== 'pending')
                    return send(res, 400, { ok: false, message: '这条已经裁决过了' });
                let applyMessage = '';
                let applied = false;
                if (status === 'approved') {
                    const outcome = await applyContribution(hit);
                    applied = outcome.ok;
                    applyMessage = outcome.message;
                }
                if (hit.approvalId !== undefined && hit.approvalId !== '') {
                    await collabDecide(hit.approvalId, status === 'approved' ? 'approve' : 'reject', '枢纽上行成果裁决');
                }
                await updateState((state) => {
                    const row = state.contributions.find((item) => item.id === id);
                    if (row === undefined)
                        return;
                    row.status = status;
                    row.decidedAt = new Date().toISOString();
                    row.applied = applied;
                    row.applyMessage = applyMessage;
                    if (typeof input['note'] === 'string')
                        row.note = input['note'];
                });
                await audit({ event: status === 'approved' ? 'contribute-accepted' : 'contribute-rejected', label: 'owner', detail: hit.kind + '/' + hit.key + (applyMessage === '' ? '' : ' · ' + applyMessage) });
                return send(res, 200, { ok: true, status, applied, message: applyMessage, ...(await snapshot(runtime)) });
            }
            if (action === 'request-decide') {
                const id = typeof input['id'] === 'string' ? input['id'].trim() : '';
                const status = input['status'] === 'approved' ? 'approved' : 'rejected';
                if (id === '')
                    return send(res, 400, { ok: false, message: '要带申请 id' });
                if ((await collabRole()) === 'member') {
                    return send(res, 403, { ok: false, message: '所有者保留操作：当前是共享成员，不能裁决远程申请；请让工作区所有者裁决。' });
                }
                const hit = (await readState()).requests.find((item) => item.id === id);
                if (hit === undefined)
                    return send(res, 404, { ok: false, message: '没有这条远程申请' });
                if (hit.approvalId !== undefined && hit.approvalId !== '') {
                    await collabDecide(hit.approvalId, status === 'approved' ? 'approve' : 'reject', typeof input['note'] === 'string' ? input['note'] : '枢纽远程申请裁决');
                }
                await updateState((state) => {
                    const row = state.requests.find((item) => item.id === id);
                    if (row === undefined)
                        return;
                    row.status = status;
                    row.decidedAt = new Date().toISOString();
                    if (typeof input['note'] === 'string')
                        row.note = input['note'];
                });
                return send(res, 200, { ok: true, status, ...(await snapshot(runtime)) });
            }
            if (action === 'decide') {
                const id = typeof input['id'] === 'string' ? input['id'].trim() : '';
                const status = input['status'] === 'accepted' ? 'accepted' : 'rejected';
                // 采纳同事建议等于往主库里加东西，按所有者保留操作处理（与协同层同一条规矩）。
                if ((await collabRole()) === 'member') {
                    send(res, 403, { ok: false, message: '所有者保留操作：当前是共享成员，不能裁决同事建议；请让工作区所有者裁决。' });
                    return;
                }
                const hit = (await readState()).suggestions.find((item) => item.id === id);
                if (hit?.approvalId !== undefined && hit?.approvalId !== '') {
                    await collabDecide(hit.approvalId, status === 'accepted' ? 'approve' : 'reject', '枢纽建议裁决');
                }
                const changed = await updateState((state) => {
                    const hit = state.suggestions.find((item) => item.id === id);
                    if (hit === undefined)
                        return false;
                    hit.status = status;
                    return true;
                });
                if (!changed) {
                    send(res, 404, { ok: false, message: '没有这条建议' });
                    return;
                }
                // 采纳之后顺手按当前主库内容重新发布：内容真改了 → 指纹变 → 版本 +1，
                // 同事端下次 sync 就会看到 updates。内容没改则版本不动（不会造假版本号）。
                let republished;
                if (status === 'accepted' && hit !== undefined) {
                    try {
                        const before = (await readState()).assets.find((item) => item.kind === hit.kind && item.key === hit.key);
                        const rows = await publish(hit.kind, [hit.key]);
                        const row = rows[0];
                        const version = row?.version ?? 0;
                        republished = {
                            kind: hit.kind,
                            key: hit.key,
                            version,
                            bumped: before === undefined ? true : version > before.version,
                        };
                        await audit({ event: 'republish', label: 'owner', detail: hit.kind + '/' + hit.key + ' v' + String(republished.version) });
                    }
                    catch {
                        republished = undefined;
                    }
                }
                send(res, 200, {
                    ok: true,
                    message: '已标记为' + status +
                        (republished === undefined
                            ? ''
                            : republished.bumped
                                ? '；已重新发布 ' + republished.kind + '/' + republished.key + ' → v' + String(republished.version) + '（同事端 sync 会看到更新）'
                                : '；主库内容未变，' + republished.kind + '/' + republished.key + ' 仍是 v' + String(republished.version)),
                    ...(await snapshot(runtime)),
                });
                return;
            }
            if (action === 'pair') {
                const label = typeof input['label'] === 'string' && input['label'].trim() !== '' ? input['label'].trim() : '同事设备';
                const kinds = Array.isArray(input['kinds']) ? input['kinds'] : undefined;
                const keys = Array.isArray(input['keys']) ? input['keys'] : undefined;
                const ticket = await runtime.createPairing(label, { kinds, keys });
                send(res, 200, { ok: true, ...ticket });
                return;
            }
            if (action === 'start') {
                const started = await runtime.start();
                send(res, 200, { ok: true, ...started, ...(await snapshot(runtime)) });
                return;
            }
            if (action === 'stop') {
                await runtime.stop();
                send(res, 200, { ok: true, ...(await snapshot(runtime)) });
                return;
            }
            if (action === 'revoke') {
                const id = typeof input['id'] === 'string' ? input['id'].trim() : '';
                if (id === '') {
                    send(res, 400, { ok: false, message: '要吊销哪个 token？传 id' });
                    return;
                }
                const removed = await updateState((state) => {
                    const before = state.tokens.length;
                    state.tokens = state.tokens.filter((item) => item.id !== id);
                    return before !== state.tokens.length;
                });
                send(res, removed ? 200 : 404, { ok: removed, message: removed ? '已吊销' : '没有这个 token', ...(await snapshot(runtime)) });
                return;
            }
            send(res, 400, { ok: false, message: '未处理的动作：' + action });
        }
        catch (error) {
            send(res, 400, { ok: false, message: String(error.message) });
        }
    };
}

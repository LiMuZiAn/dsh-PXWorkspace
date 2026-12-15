import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { nowIso, readState, stateDir, updateState } from './store.js';
import { buildAsset } from './publish.js';
function baseUrl(url) {
    return url.trim().replace(/\/+$/, '');
}
let injectedOrigin = '';
export function setLocalOrigin(origin) {
    injectedOrigin = baseUrl(origin);
}
function webOrigin() {
    if (injectedOrigin !== '')
        return injectedOrigin;
    const raw = process.env['DSH_WEB_URL'] || '';
    return baseUrl(raw);
}
export function localOrigin() {
    return webOrigin();
}
async function remoteJson(url, init) {
    const method = init?.method || 'GET';
    const headers = { 'content-type': 'application/json' };
    if (init?.token)
        headers['authorization'] = 'Bearer ' + init.token;
    const res = await fetch(url, { method, headers, body: init?.body === undefined ? undefined : JSON.stringify(init.body), signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    let parsed = undefined;
    try {
        parsed = JSON.parse(text);
    }
    catch {
        parsed = { ok: false, message: text.slice(0, 200) };
    }
    if (!res.ok || parsed.ok === false) {
        throw new Error((parsed && parsed.message) || ('HTTP ' + res.status));
    }
    return parsed;
}
async function localApi(action, body) {
    const origin = webOrigin();
    if (origin === '')
        throw new Error('不知道本机 DSH 的地址（DSH_WEB_URL 为空）');
    return remoteJson(origin + action, { method: 'POST', body });
}
export async function connect(input) {
    const url = baseUrl(typeof input.url === 'string' ? input.url : '');
    const code = typeof input.code === 'string' ? input.code.trim() : '';
    const label = typeof input.label === 'string' && input.label.trim() !== '' ? input.label.trim() : '我的设备';
    if (url === '')
        throw new Error('填对方的地址，例如 http://192.168.3.31:4318');
    if (code === '')
        throw new Error('填对方生成的 6 位配对码');
    const paired = await remoteJson(url + '/api/hub/pair', { method: 'POST', body: { code, label } });
    const token = String(paired.token || '');
    if (token === '')
        throw new Error('对方没有返回 token');
    await updateState((state) => {
        state.consumer = { url, token, label, lastSyncAt: '' };
    });
    return { ok: true, label, scopes: Array.isArray(paired.scopes) ? paired.scopes : [], url };
}
export async function disconnect() {
    await updateState((state) => {
        state.consumer = { url: '', token: '', label: '', lastSyncAt: '' };
    });
}
/**
 * 最近一次 sync 的结果缓存。面板的 state 直接读它，显示「主机有新内容」就不必为了一个数字
 * 再同步一次；也避免一打开面板就卡在网络上。
 */
let lastSync = null;
export function getLastSync() {
    return lastSync;
}
export async function sync() {
    const state = await updateState((next) => ({ ...next.consumer }));
    if (state.url === '' || state.token === '')
        throw new Error('还没有配对：先填地址与配对码');
    const data = await remoteJson(baseUrl(state.url) + '/api/hub/manifest', { token: state.token });
    await updateState((next) => {
        next.consumer.lastSyncAt = nowIso();
    });
    const assets = (Array.isArray(data.assets) ? data.assets : []).map((row) => ({
        kind: row.kind,
        key: row.key,
        title: row.title,
        version: Number(row.version) || 1,
        fingerprint: String(row.fingerprint || ''),
    }));
    // 自己拉过、但对端版本已经更高的，列进 updates —— 同事端据此显示「有新版本」。
    const local = (await readState()).pulled;
    const pending = [];
    const updates = [];
    for (const asset of assets) {
        const hit = local.find((item) => item.kind === asset.kind && item.key === asset.key);
        if (hit === undefined) {
            // 从没拉过：对同事来说就是「新增」，之前的实现会把它整条漏掉。
            pending.push({ kind: asset.kind, key: asset.key, title: asset.title, version: asset.version, pulledVersion: null });
            continue;
        }
        if (hit.version >= asset.version)
            continue;
        pending.push({ kind: asset.kind, key: asset.key, title: asset.title, version: asset.version, pulledVersion: hit.version });
        updates.push({ kind: asset.kind, key: asset.key, title: asset.title, version: asset.version, pulledVersion: hit.version });
    }
    lastSync = { at: nowIso(), hub: String(data.hub || ''), pending };
    return { hub: String(data.hub || ''), assets, updates, pending };
}
/**
 * 一键拉全部：先 sync 拿清单，再把「本地没有」或「本地版本更低」的逐条拉下来。
 * 一条失败不影响其它条（失败进 failed，附原因）；返回的三组数字面板直接拿去展示。
 */
export async function pullAll() {
    const manifest = await sync();
    const local = (await readState()).pulled;
    const pulled = [];
    const unchanged = [];
    const failed = [];
    for (const asset of manifest.assets) {
        const hit = local.find((item) => item.kind === asset.kind && item.key === asset.key);
        if (hit !== undefined && hit.version >= asset.version) {
            unchanged.push({ kind: asset.kind, key: asset.key, version: asset.version });
            continue;
        }
        try {
            const result = await pull(asset.kind, asset.key);
            pulled.push({ kind: asset.kind, key: asset.key, version: result.version, landed: result.landed });
        }
        catch (error) {
            failed.push({ kind: asset.kind, key: asset.key, reason: String(error.message) });
        }
    }
    return { ok: failed.length === 0, hub: manifest.hub, total: manifest.assets.length, pulled, unchanged, failed };
}
/** 共享库目录：默认 $DSH_HOME/dsh-suite/shared-kb，可用 DSH_SUITE_HUB_KB 覆盖。 */
export function sharedKbRoot() {
    const override = process.env['DSH_SUITE_HUB_KB'] || '';
    return override !== '' ? override : join(stateDir(), 'shared-kb');
}
async function writeInbox(kind, key, payload) {
    const dir = join(stateDir(), 'hub-inbox', kind);
    await mkdir(dir, { recursive: true });
    const safe = key.replace(/[\\/:*?"<>|]/g, '_');
    const path = join(dir, safe + '.json');
    await writeFile(path, JSON.stringify(payload, null, 2), 'utf8');
    return path;
}
async function landKb(payload) {
    const entries = Array.isArray(payload.entries) ? payload.entries : [];
    const category = typeof payload.category === 'string' && payload.category !== '' ? payload.category : '通用';
    let root = '';
    let readonly = false;
    try {
        const cfg = JSON.parse(await readFile(join(stateDir(), 'kb-config.json'), 'utf8'));
        root = typeof cfg.root === 'string' ? cfg.root : '';
        readonly = cfg.permissions === 'readonly';
    }
    catch {
        root = '';
    }
    if (root === '') {
        const path = await writeInbox('kb', category, payload);
        return '本机还没绑知识库，已放到收件箱：' + path;
    }
    // 正式库是只读的（团队口径不允许同事端改它），落到独立的共享库，别污染主库。
    const shared = readonly === true;
    const target = shared ? sharedKbRoot() : root;
    await mkdir(target, { recursive: true });
    const rows = [];
    for (const entry of entries) {
        const rel = typeof entry.path === 'string' ? entry.path : '';
        if (rel === '' || rel.includes('..'))
            continue;
        const full = join(target, rel.replace(/\//g, sep));
        await mkdir(dirname(full), { recursive: true });
        let text = String(entry.text || '');
        // 已有 front matter 但没写 category 的（比如带 topic 的旧条目），补一行 category，
        // 否则 kb 面板绑上来会全落到「未分类」。
        if (text.startsWith('---') && !/^category:/m.test(text.split('---')[1] || '')) {
            text = text.replace(/^---\r?\n/, '---\ncategory: ' + category + '\n');
        }
        // 补 front matter：这样 kb 面板绑上这个目录就能直接浏览/咨询，不用再人工整理。
        if (!text.startsWith('---')) {
            const fileName = rel.split('/').pop() || rel;
            const title = fileName.replace(/\.md$/i, '');
            const tagLine = 'tags: [' + category + ', 来自共享枢纽]';
            text = '---\ntitle: ' + title + '\ncategory: ' + category + '\n' + tagLine + '\ncreated: ' + nowIso() + '\n---\n\n' + text;
        }
        await writeFile(full, text, 'utf8');
        rows.push({ path: rel, title: rel.split('/').pop()?.replace(/\.md$/i, '') || rel });
    }
    if (shared) {
        const groups = new Map();
        for (const row of rows) {
            const parent = row.path.includes('/') ? (row.path.split('/')[0] ?? '通用') : '通用';
            const list = groups.get(parent) ?? [];
            list.push(row);
            groups.set(parent, list);
        }
        const lines = ['# 共享知识库（同事端） 索引', '', '> 由共享枢纽拉取落地；正式库是只读的，这里单独放一份可浏览的副本。', ''];
        lines.push('条目：' + String(rows.length) + ' 篇 · 分类：' + String(groups.size) + ' 个 · 更新：' + nowIso());
        lines.push('');
        for (const name of Array.from(groups.keys()).sort((a, b) => a.localeCompare(b, 'zh'))) {
            lines.push('## ' + name, '', '| 条目 | 路径 |', '| --- | --- |');
            for (const row of groups.get(name) ?? [])
                lines.push('| [' + row.title + '](' + encodeURI(row.path) + ') | `' + row.path + '` |');
            lines.push('');
        }
        await writeFile(join(target, '索引.md'), lines.join('\n'), 'utf8');
        return '写入 ' + String(rows.length) + ' 篇到共享库 ' + target + '（正式库是只读的，未并入；已生成可浏览的 索引.md）';
    }
    let reindexed = '索引未重建（可到知识库面板点重建）';
    try {
        await localApi('/api/dsh-suite-kb/reindex', {});
        reindexed = '已重建索引';
    }
    catch (error) {
        reindexed = '索引重建失败：' + String(error.message);
    }
    return '写入 ' + String(rows.length) + ' 篇到 ' + target + '，' + reindexed;
}
/** 本机装了哪些智能体预设（workflow 的 owner 要拿它对一遍）。读不到就当「无法校验」。 */
function localPresetIds() {
    try {
        const file = join(homedir(), '.dsh', 'dsh-suite', 'agent-presets.json');
        const path = process.env['DSH_HOME'] ? join(process.env['DSH_HOME'], 'dsh-suite', 'agent-presets.json') : file;
        const raw = JSON.parse(readFileSync(path, 'utf8'));
        const list = Array.isArray(raw && raw.presets) ? raw.presets : [];
        return new Set(list.map((item) => String(item && item.id ? item.id : '')).filter((id) => id !== ''));
    }
    catch (error) {
        return new Set();
    }
}
/** 拉回来的流程里，哪些阶段的 owner 在本机没有对应预设。 */
function missingOwners(payload) {
    const known = localPresetIds();
    if (known.size === 0)
        return [];
    const phases = Array.isArray(payload && payload.phases) ? payload.phases : [];
    const missing = new Set();
    for (const phase of phases) {
        const owner = String((phase && phase.owner) || '').trim();
        if (owner !== '' && !known.has(owner))
            missing.add(owner);
    }
    return [...missing];
}
async function landWorkflow(payload) {
    const missing = missingOwners(payload);
    const tail = missing.length === 0 ? '' : '；注意：阶段 owner 在本机没有预设：' + missing.join('、') + '（阶段负责人只是标注，真派活会落空）';
    try {
        const result = await localApi('/api/dsh-suite-workflow/create', { ...payload, replace: true });
        const id = result && result.workflow && result.workflow.id ? result.workflow.id : (result && result.id) || '';
        return '已注册工作流' + (id ? '：' + id : '') + tail;
    }
    catch (error) {
        const path = await writeInbox('workflow', String(payload.name || 'workflow'), payload);
        return '本机注册失败（' + String(error.message) + '），已放到收件箱：' + path + tail;
    }
}
async function landAgent(payload) {
    try {
        const result = await localApi('/api/dsh-suite-agent/import', { payload: { presets: [payload] }, force: true });
        const imported = result && Array.isArray(result.imported) ? result.imported.join('、') : '';
        return '已生成预设草稿' + (imported ? '：' + imported : '') + '（用 suite_agent_design 查看，再用 plugin_manager install_bundle 装）';
    }
    catch (error) {
        const path = await writeInbox('agent', String(payload.id || 'agent'), payload);
        return '本机导入失败（' + String(error.message) + '），已放到收件箱：' + path;
    }
}
/**
 * 把本机的一份成果（智能体 / 工作流 / 知识库分类）提交到主机的待审队列。
 * 主机批准后才会真的写进主库——同事端不直接改主库。
 */
export async function contribute(kind, key) {
    const state = await readState();
    const url = state.consumer.url.trim().replace(/\/+$/, '');
    const token = state.consumer.token.trim();
    if (url === '' || token === '') {
        return { ok: false, kind, key, id: '', message: '还没配对主机：先到「使用方」填地址和配对码。' };
    }
    const built = await buildAsset(kind, key);
    if (built === undefined) {
        return { ok: false, kind, key, id: '', message: '本机没有这个资产：' + kind + '/' + key };
    }
    try {
        const res = await fetch(url + '/api/hub/contribute', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
            body: JSON.stringify({ kind, key, title: built.title, payload: built.payload }),
            signal: AbortSignal.timeout(15000),
        });
        const data = await res.json().catch(() => undefined);
        if (!res.ok || data === undefined || data.ok !== true) {
            return { ok: false, kind, key, id: '', message: '主机拒绝了这次提交（HTTP ' + String(res.status) + '）：' + String(data?.message ?? '') };
        }
        return { ok: true, kind, key, id: String(data.id ?? ''), message: String(data.message ?? '已提交') };
    }
    catch (error) {
        return { ok: false, kind, key, id: '', message: '连不上主机：' + String(error.message) };
    }
}
export async function pull(kind, key) {
    const state = await updateState((next) => ({ ...next.consumer }));
    if (state.url === '' || state.token === '')
        throw new Error('还没有配对：先填地址与配对码');
    const data = await remoteJson(baseUrl(state.url) + '/api/hub/asset?kind=' + encodeURIComponent(kind) + '&key=' + encodeURIComponent(key), { token: state.token });
    const asset = data.asset;
    const version = Number(asset && asset.version) || 1;
    const payload = asset && asset.payload;
    if (payload === undefined || payload === null || typeof payload !== 'object') {
        throw new Error('对端这条资产没有正文（清单里有、内容缺失），让提供方重新发布一次再拉');
    }
    let landed = '';
    if (kind === 'workflow')
        landed = await landWorkflow(payload);
    else if (kind === 'kb')
        landed = await landKb(payload);
    else
        landed = await landAgent(payload);
    await updateState((next) => {
        next.pulled = next.pulled.filter((item) => !(item.kind === kind && item.key === key));
        next.pulled.push({
            kind,
            key,
            title: String((asset && asset.title) || key),
            version,
            fingerprint: String((asset && asset.fingerprint) || ''),
            pulledAt: nowIso(),
            landed,
        });
    });
    return { ok: true, kind, key, version, landed };
}
/** 「在线」判定窗口：客户端面板开着时会每 60 秒主动测一次，留 3 分钟余量。 */
export const ONLINE_WINDOW_MS = 3 * 60 * 1000;
/** 「空闲」窗口：超过这个时间没有任何请求，就当作可能已断开。 */
export const IDLE_WINDOW_MS = 60 * 60 * 1000;
async function timedFetch(url, init) {
    const headers = {};
    if (init?.token)
        headers['authorization'] = 'Bearer ' + init.token;
    const started = Date.now();
    try {
        const res = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(6000) });
        return { res, ms: Date.now() - started, error: '' };
    }
    catch (error) {
        return { ms: Date.now() - started, error: String(error.message || error) };
    }
}
/**
 * 使用方一侧的「测试连接」：先拨 /api/hub/ping（不需要 token，验证地址与端口通不通），
 * 再拨 /api/hub/whoami（带 token，验证配对是否还有效）。两步分开报，断在哪一步一眼能看出来。
 */
export async function testPeer() {
    const state = await readState();
    const url = baseUrl(state.consumer.url);
    const checkedAt = nowIso();
    const base = {
        ok: false,
        paired: url !== '' && state.consumer.token !== '',
        url,
        reachable: false,
        latencyMs: 0,
        hub: '',
        authOk: false,
        authMessage: '',
        checkedAt,
        message: '',
    };
    if (url === '') {
        base.message = '还没有配对主机：先在「使用方」里填地址与配对码';
        await savePeerCheck(false, 0, base.message);
        return base;
    }
    const ping = await timedFetch(url + '/api/hub/ping');
    base.latencyMs = ping.ms;
    if (ping.res === undefined) {
        base.message = '连不上 ' + url + '：' + (ping.error || '没有响应') + '（检查对方的枢纽是否在监听、端口是否放行）';
        await savePeerCheck(false, ping.ms, base.message);
        return base;
    }
    if (!ping.res.ok) {
        base.message = '地址有响应，但 /api/hub/ping 返回 HTTP ' + String(ping.res.status) + '（地址可能填错，或对端不是共享枢纽）';
        await savePeerCheck(false, ping.ms, base.message);
        return base;
    }
    base.reachable = true;
    const pingData = await ping.res.json().catch(() => undefined);
    base.hub = String(pingData?.hub ?? '');
    if (state.consumer.token === '') {
        base.message = '主机可达（' + base.hub + '），但本机还没有 token：重新配对一次';
        await savePeerCheck(false, ping.ms, base.message);
        return base;
    }
    const who = await timedFetch(url + '/api/hub/whoami', { token: state.consumer.token });
    if (who.res === undefined) {
        base.authMessage = '带 token 的请求没有回应：' + (who.error || '超时');
        base.message = '主机可达，但带身份的那一步失败了：' + base.authMessage;
        await savePeerCheck(false, ping.ms, base.message);
        return base;
    }
    const whoData = await who.res.json().catch(() => undefined);
    if (!who.res.ok || whoData?.ok === false) {
        base.authMessage = String(whoData?.message ?? ('HTTP ' + String(who.res.status)));
        base.message = '主机可达，但配对已失效：' + base.authMessage;
        await savePeerCheck(false, ping.ms, base.message);
        return base;
    }
    base.authOk = true;
    base.ok = true;
    base.message = '连接正常：' + (base.hub || '对端枢纽') + ' · ' + String(ping.ms) + ' ms · 身份 ' + String(whoData?.label ?? '');
    await savePeerCheck(true, ping.ms, '');
    return base;
}
async function savePeerCheck(ok, ms, message) {
    await updateState((next) => {
        next.consumer.lastCheckAt = nowIso();
        next.consumer.lastCheckOk = ok;
        next.consumer.lastCheckMs = ms;
        next.consumer.lastCheckMessage = message;
    }).catch(() => undefined);
}
function stateOf(lastSeenAt, expired) {
    if (expired)
        return { state: 'expired', ageMinutes: -1 };
    const at = Date.parse(lastSeenAt);
    if (!Number.isFinite(at))
        return { state: 'offline', ageMinutes: -1 };
    const age = Math.max(0, Math.round((Date.now() - at) / 60000));
    if (Date.now() - at <= ONLINE_WINDOW_MS)
        return { state: 'online', ageMinutes: age };
    if (Date.now() - at <= IDLE_WINDOW_MS)
        return { state: 'idle', ageMinutes: age };
    return { state: 'offline', ageMinutes: age };
}
/**
 * 主机一侧的「测试连接」：主机不能主动拨号到同事机器（对方没有对外的服务），
 * 所以这里测的是「对方最近还连着我吗」——按最后一次通过鉴权的时间判定在线/空闲/离线。
 * 对方的使用方面板开着时会每 60 秒自动测一次，因此这里的在线状态是实时的。
 */
export async function testClients() {
    const state = await readState();
    const rows = state.tokens.map((item) => {
        const expired = (() => {
            if (item.expiresAt === undefined || item.expiresAt === '')
                return false;
            const at = Date.parse(item.expiresAt);
            return Number.isFinite(at) && at <= Date.now();
        })();
        const fresh = stateOf(item.lastSeenAt ?? '', expired);
        return {
            id: item.id,
            label: item.label,
            prefix: item.prefix,
            scopes: item.scopes,
            lastSeenAt: item.lastSeenAt ?? '',
            lastRemote: item.lastRemote ?? '',
            expiresAt: item.expiresAt ?? '',
            expired,
            state: fresh.state,
            ageMinutes: fresh.ageMinutes,
        };
    });
    const online = rows.filter((row) => row.state === 'online').length;
    const offline = rows.filter((row) => row.state === 'offline' || row.state === 'expired').length;
    return {
        ok: true,
        checkedAt: nowIso(),
        total: rows.length,
        online,
        message: rows.length === 0
            ? '还没有设备配对'
            : online > 0
                ? '在线 ' + String(online) + ' 台' + (offline > 0 ? '，离线 ' + String(offline) + ' 台' : '')
                : '当前没有在线设备' + (offline > 0 ? '（' + String(offline) + ' 台离线或已过期）' : ''),
        rows,
    };
}

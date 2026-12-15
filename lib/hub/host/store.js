import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
/** 新配对 token 的有效期，默认 30 天；可用 DSH_SUITE_HUB_TOKEN_DAYS 覆盖。 */
export function tokenTtlMs() {
    const seconds = Number(process.env['DSH_SUITE_HUB_TOKEN_SECONDS'] ?? '');
    if (Number.isFinite(seconds) && seconds > 0)
        return seconds * 1000;
    const raw = Number(process.env['DSH_SUITE_HUB_TOKEN_DAYS'] ?? '');
    const days = Number.isFinite(raw) && raw > 0 ? raw : 30;
    return days * 24 * 60 * 60 * 1000;
}
export function tokenExpired(token, now = Date.now()) {
    if (token.expiresAt === undefined || token.expiresAt === '')
        return false;
    const at = Date.parse(token.expiresAt);
    return Number.isFinite(at) && at <= now;
}
const MAX_TOKENS = 50;
const MAX_AUDIT_READ = 50;
export function stateDir() {
    const home = process.env['DSH_HOME'] || join(process.env['USERPROFILE'] || process.env['HOME'] || '.', '.dsh');
    return join(home, 'dsh-suite');
}
export function statePath() {
    return join(stateDir(), 'hub-state.json');
}
export function assetsRoot() {
    return join(stateDir(), 'hub-assets');
}
function safeKey(key) {
    return key.replace(/[^0-9A-Za-z\u4e00-\u9fa5._-]/g, '_').slice(0, 120) || '_';
}
export function assetPath(kind, key) {
    return join(assetsRoot(), kind, safeKey(key) + '.json');
}
/** 资产正文单独落盘，状态文件只留元数据（体积与敏感内容都不进 state）。 */
export async function writeAssetPayload(kind, key, payload) {
    const target = assetPath(kind, key);
    await mkdir(dirname(target), { recursive: true });
    const tmp = target + '.tmp';
    await writeFile(tmp, JSON.stringify(payload), 'utf8');
    await rename(tmp, target);
}
export async function readAssetPayload(kind, key) {
    try {
        const text = await readFile(assetPath(kind, key), 'utf8');
        const parsed = JSON.parse(text);
        return parsed;
    }
    catch {
        return undefined;
    }
}
export async function removeAssetPayload(kind, key) {
    await rm(assetPath(kind, key), { force: true });
}
export function auditPath() {
    return join(stateDir(), 'hub-audit.jsonl');
}
export function nowIso() {
    return new Date().toISOString();
}
function emptyState() {
    return {
        version: 1,
        hub: { name: '我的共享枢纽', port: 4318, bind: '127.0.0.1', enabled: true },
        tokens: [],
        assets: [],
        consumer: { url: '', token: '', label: '', lastSyncAt: '' },
        pulled: [],
        suggestions: [],
        requests: [],
        contributions: [],
        updatedAt: nowIso(),
    };
}
function str(value, fallback) {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}
/** 解析 token 的资产白名单；没给或都是空数组时返回 undefined（= 全部可读）。 */
function allowOf(value) {
    if (value === null || typeof value !== 'object')
        return undefined;
    const row = value;
    const kinds = (Array.isArray(row['kinds']) ? row['kinds'] : [])
        .filter((item) => typeof item === 'string')
        .filter((item) => item === 'workflow' || item === 'kb' || item === 'agent');
    const keys = (Array.isArray(row['keys']) ? row['keys'] : [])
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim())
        .filter((item) => item !== '');
    if (kinds.length === 0 && keys.length === 0)
        return undefined;
    return { ...(kinds.length > 0 ? { kinds } : {}), ...(keys.length > 0 ? { keys } : {}) };
}
function scopesOf(value) {
    const allowed = ['read', 'suggest', 'admin'];
    if (!Array.isArray(value))
        return ['read'];
    const picked = value.filter((item) => typeof item === 'string' && allowed.includes(item));
    return picked.length > 0 ? picked : ['read'];
}
function coerce(raw) {
    const base = emptyState();
    if (raw === null || typeof raw !== 'object')
        return base;
    const item = raw;
    const hubRaw = (item['hub'] ?? {});
    const port = Number(hubRaw['port']);
    const tokensRaw = Array.isArray(item['tokens']) ? item['tokens'] : [];
    const assetsRaw = Array.isArray(item['assets']) ? item['assets'] : [];
    return {
        version: 1,
        hub: {
            name: str(hubRaw['name'], base.hub.name),
            port: Number.isFinite(port) && port > 0 && port < 65536 ? Math.floor(port) : base.hub.port,
            bind: str(hubRaw['bind'], base.hub.bind),
            enabled: hubRaw['enabled'] !== false,
        },
        tokens: tokensRaw.map((entry) => {
            const row = (entry ?? {});
            return {
                id: str(row['id'], 'tok-unknown'),
                label: str(row['label'], '未命名设备'),
                hash: str(row['hash'], ''),
                prefix: str(row['prefix'], ''),
                scopes: scopesOf(row['scopes']),
                createdAt: str(row['createdAt'], nowIso()),
                ...(typeof row['expiresAt'] === 'string' && row['expiresAt'] !== '' ? { expiresAt: row['expiresAt'] } : {}),
                ...(typeof row['lastSeenAt'] === 'string' ? { lastSeenAt: row['lastSeenAt'] } : {}),
                ...(allowOf(row['allow']) !== undefined ? { allow: allowOf(row['allow']) } : {}),
            };
        }).slice(0, MAX_TOKENS),
        consumer: (() => {
            const raw = (item['consumer'] ?? {});
            return {
                url: str(raw['url'], ''),
                token: str(raw['token'], ''),
                label: str(raw['label'], ''),
                lastSyncAt: str(raw['lastSyncAt'], ''),
                ...(typeof raw['appliedBuiltAt'] === 'string' && raw['appliedBuiltAt'] !== '' ? { appliedBuiltAt: raw['appliedBuiltAt'] } : {}),
            };
        })(),
        pulled: (Array.isArray(item['pulled']) ? item['pulled'] : []).map((entry) => {
            const row = (entry ?? {});
            const kind = row['kind'];
            const version = Number(row['version']);
            return {
                kind: kind === 'kb' || kind === 'agent' ? kind : 'workflow',
                key: str(row['key'], 'unknown'),
                title: str(row['title'], str(row['key'], '未命名')),
                version: Number.isFinite(version) && version > 0 ? Math.floor(version) : 1,
                fingerprint: str(row['fingerprint'], ''),
                pulledAt: str(row['pulledAt'], nowIso()),
                landed: str(row['landed'], ''),
            };
        }),
        suggestions: (Array.isArray(item['suggestions']) ? item['suggestions'] : []).map((entry) => {
            const row = (entry ?? {});
            const kind = row['kind'];
            const status = row['status'];
            return {
                id: str(row['id'], 'sug-unknown'),
                at: str(row['at'], nowIso()),
                kind: kind === 'kb' || kind === 'agent' ? kind : 'workflow',
                key: str(row['key'], ''),
                title: str(row['title'], ''),
                text: str(row['text'], ''),
                from: str(row['from'], ''),
                status: status === 'accepted' || status === 'rejected' ? status : 'pending',
                ...(typeof row['approvalId'] === 'string' ? { approvalId: row['approvalId'] } : {}),
            };
        }),
        contributions: (Array.isArray(item['contributions']) ? item['contributions'] : []).map((entry) => {
            const row = (entry ?? {});
            const status = row['status'];
            const kind = row['kind'];
            return {
                id: str(row['id'], 'ct-unknown'),
                at: str(row['at'], nowIso()),
                kind: kind === 'kb' || kind === 'agent' ? kind : 'workflow',
                key: str(row['key'], ''),
                title: str(row['title'], str(row['key'], '未命名')),
                action: row['action'] === 'update' ? 'update' : 'create',
                payload: row['payload'],
                from: str(row['from'], ''),
                status: status === 'approved' || status === 'rejected' ? status : 'pending',
                ...(typeof row['approvalId'] === 'string' ? { approvalId: row['approvalId'] } : {}),
                ...(typeof row['decidedAt'] === 'string' ? { decidedAt: row['decidedAt'] } : {}),
                ...(typeof row['note'] === 'string' ? { note: row['note'] } : {}),
                ...(row['applied'] === true ? { applied: true } : {}),
                ...(typeof row['applyMessage'] === 'string' ? { applyMessage: row['applyMessage'] } : {}),
            };
        }),
        requests: (Array.isArray(item['requests']) ? item['requests'] : []).map((entry) => {
            const row = (entry ?? {});
            const status = row['status'];
            return {
                id: str(row['id'], 'req-unknown'),
                at: str(row['at'], nowIso()),
                tool: str(row['tool'], ''),
                title: str(row['title'], ''),
                detail: row['detail'],
                signature: str(row['signature'], ''),
                from: str(row['from'], ''),
                status: status === 'approved' || status === 'rejected' ? status : 'pending',
                ...(typeof row['approvalId'] === 'string' ? { approvalId: row['approvalId'] } : {}),
                ...(typeof row['decidedAt'] === 'string' ? { decidedAt: row['decidedAt'] } : {}),
                ...(typeof row['note'] === 'string' ? { note: row['note'] } : {}),
            };
        }),
        assets: assetsRaw.map((entry) => {
            const row = (entry ?? {});
            const kind = row['kind'];
            const version = Number(row['version']);
            return {
                kind: kind === 'kb' || kind === 'agent' ? kind : 'workflow',
                key: str(row['key'], 'unknown'),
                title: str(row['title'], str(row['key'], '未命名资产')),
                version: Number.isFinite(version) && version > 0 ? Math.floor(version) : 1,
                fingerprint: str(row['fingerprint'], ''),
                publishedAt: str(row['publishedAt'], nowIso()),
                ...(row['payload'] !== undefined ? { payload: row['payload'] } : {}),
            };
        }),
        updatedAt: str(item['updatedAt'], base.updatedAt),
    };
}
let cache;
export async function readState(force = false) {
    if (cache !== undefined && !force)
        return cache;
    try {
        const text = await readFile(statePath(), 'utf8');
        cache = coerce(JSON.parse(text));
    }
    catch {
        cache = emptyState();
    }
    return cache;
}
export function readCached() {
    return cache ?? emptyState();
}
export async function persist(state) {
    await mkdir(stateDir(), { recursive: true });
    const tmp = statePath() + '.tmp';
    await writeFile(tmp, JSON.stringify(state, null, 2), 'utf8');
    await rename(tmp, statePath());
    cache = state;
}
let queue = Promise.resolve();
export function updateState(mutator) {
    const run = queue.then(async () => {
        const state = await readState(true);
        const result = await mutator(state);
        state.updatedAt = nowIso();
        await persist(state);
        return result;
    });
    queue = run.catch(() => undefined);
    return run;
}
export function hashToken(token) {
    return createHash('sha256').update(token).digest('hex');
}
export function generateToken() {
    return 'hub_' + randomBytes(24).toString('hex');
}
export function generatePairingCode() {
    return String(randomInt(100000, 1000000));
}
export function verifyToken(state, token) {
    if (token === '')
        return undefined;
    const hash = hashToken(token);
    return state.tokens.find((item) => item.hash === hash && !tokenExpired(item));
}
/** 找出 token 记录，不论是否过期（用于给出「已过期」而不是「无效」的提示）。 */
export function locateToken(state, token) {
    if (token === '')
        return undefined;
    const hash = hashToken(token);
    return state.tokens.find((item) => item.hash === hash);
}
export async function audit(entry) {
    try {
        await mkdir(stateDir(), { recursive: true });
        await appendFile(auditPath(), JSON.stringify({ ...entry, at: nowIso() }) + '\n', 'utf8');
    }
    catch {
        // 审计写不进去不能挡住主流程
    }
}
export async function readAudit(limit = 20) {
    try {
        const text = await readFile(auditPath(), 'utf8');
        const lines = text.split('\n').filter((line) => line.trim() !== '');
        const tail = lines.slice(Math.max(0, lines.length - Math.min(limit, MAX_AUDIT_READ)));
        return tail.map((line) => JSON.parse(line)).reverse();
    }
    catch {
        return [];
    }
}
export function lanAddresses() {
    const out = [];
    const ifaces = networkInterfaces();
    for (const list of Object.values(ifaces)) {
        for (const item of list ?? []) {
            if (item.family === 'IPv4' && item.internal === false)
                out.push(item.address);
        }
    }
    return out;
}
export { MAX_TOKENS };

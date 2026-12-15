/**
 * 协同层状态存储。
 *
 * 为什么自管 JSON 而不走 ctx.storage：`StorageForms` 是空的（没有内置 form），
 * 只剩 kv facet，而 kv 的 descriptor 语义（name/version/tables/layout）在本机没有
 * 可参照的用法，猜错了会在升级时丢数据。审批单是小体量、强可读的状态，
 * 用「一个 JSON 文件 + tmp/rename 原子写」更可控，也方便用户直接查看与备份。
 *
 * 位置：<$DSH_HOME>/dsh-suite/collab-state.json（默认 ~/.dsh）
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
const MAX_APPROVALS = 100;
const MAX_DENIALS = 50;
export function stateDir() {
    const home = process.env['DSH_HOME']?.trim() || join(homedir(), '.dsh');
    return join(home, 'dsh-suite');
}
export function statePath() {
    return join(stateDir(), 'collab-state.json');
}
export function emptyState() {
    return {
        version: 1,
        identity: { member: '', role: '', workspace: '', exemptSessions: [] },
        scope: { roots: [] },
        security: { account: '', salt: '', hash: '', updatedAt: new Date().toISOString() },
        approvals: [],
        denials: [],
        updatedAt: new Date().toISOString(),
    };
}
function coerce(raw) {
    const base = emptyState();
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
        return base;
    const input = raw;
    const identity = input['identity'];
    if (identity !== null && typeof identity === 'object') {
        base.identity.member = typeof identity.member === 'string' ? identity.member : '';
        base.identity.role = typeof identity.role === 'string' ? identity.role : '';
        base.identity.workspace = typeof identity.workspace === 'string' ? identity.workspace : '';
        const exemptRaw = Array.isArray(identity.exemptSessions) ? identity.exemptSessions : [];
        base.identity.exemptSessions = exemptRaw.filter((item) => typeof item === 'string' && item.trim() !== '');
    }
    const scope = input['scope'];
    if (scope !== null && typeof scope === 'object' && Array.isArray(scope.roots)) {
        base.scope.roots = scope.roots.filter((item) => typeof item === 'string' && item.trim() !== '');
    }
    if (Array.isArray(input['approvals'])) {
        base.approvals = input['approvals']
            .filter((item) => item !== null && typeof item === 'object')
            .map((item) => ({
            id: String(item['id'] ?? ''),
            at: String(item['at'] ?? ''),
            kind: String(item['kind'] ?? 'request'),
            title: String(item['title'] ?? ''),
            detail: item['detail'] ?? null,
            signature: String(item['signature'] ?? ''),
            requester: { member: String(item['requester']?.member ?? ''), sessionId: String(item['requester']?.sessionId ?? '') },
            status: item['status'] === 'approved' || item['status'] === 'rejected' ? item['status'] : 'pending',
            ...(typeof item['decidedAt'] === 'string' ? { decidedAt: item['decidedAt'] } : {}),
            ...(typeof item['decidedBy'] === 'string' ? { decidedBy: item['decidedBy'] } : {}),
            ...(typeof item['note'] === 'string' ? { note: item['note'] } : {}),
        }));
    }
    if (Array.isArray(input['denials'])) {
        base.denials = input['denials']
            .filter((item) => item !== null && typeof item === 'object')
            .map((item) => ({
            at: String(item['at'] ?? ''),
            tool: String(item['tool'] ?? ''),
            code: String(item['code'] ?? ''),
            reason: String(item['reason'] ?? ''),
            sessionId: String(item['sessionId'] ?? ''),
        }));
    }
    const security = input['security'];
    if (security !== null && typeof security === 'object') {
        base.security.account = typeof security.account === 'string' ? security.account : '';
        base.security.salt = typeof security.salt === 'string' ? security.salt : '';
        base.security.hash = typeof security.hash === 'string' ? security.hash : '';
        base.security.updatedAt = typeof security.updatedAt === 'string' ? security.updatedAt : base.security.updatedAt;
        if (typeof security.lastLoginAt === 'string')
            base.security.lastLoginAt = security.lastLoginAt;
    }
    if (typeof input['updatedAt'] === 'string')
        base.updatedAt = input['updatedAt'];
    return base;
}
/** 首次启动播种的默认安全账号（用户指定）。已存在时不覆盖。 */
export const DEFAULT_SECURITY = { account: 'lian', password: '123456789' };
const SCRYPT_KEYLEN = 32;
export function hashPassword(password, salt) {
    return scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
}
export function makePasswordRecord(password) {
    const salt = randomBytes(16).toString('hex');
    return { account: DEFAULT_SECURITY.account, salt, hash: hashPassword(password, salt), updatedAt: new Date().toISOString() };
}
/** 恒定时间比较，避免按位试探。 */
export function passwordMatches(security, password) {
    if (security.salt === '' || security.hash === '')
        return false;
    const left = Buffer.from(security.hash, 'hex');
    const right = Buffer.from(hashPassword(password, security.salt), 'hex');
    if (left.length === 0 || left.length !== right.length)
        return false;
    return timingSafeEqual(left, right);
}
/** 进程内单例 + 串行写队列：避免「读-改-写」在并发工具调用里互相覆盖。 */
let cache;
/** 缓存对应的文件指纹（mtime+size）。文件被外部改过就失效，不必关开插件。 */
let cacheStamp = '';
let queue = Promise.resolve();
async function fileStamp() {
    try {
        const info = await stat(statePath());
        return String(info.mtimeMs) + ':' + String(info.size);
    }
    catch {
        return 'absent';
    }
}
/** 给还没初始化安全账号的库播下默认账号（只做一次，不覆盖已有）。 */
function ensureSecurity(base) {
    if (base.security.account !== '' && base.security.hash !== '')
        return base;
    base.security = makePasswordRecord(DEFAULT_SECURITY.password);
    return base;
}
export async function readState() {
    const stamp = await fileStamp();
    if (cache !== undefined && stamp === cacheStamp)
        return cache;
    try {
        const text = await readFile(statePath(), 'utf8');
        cache = ensureSecurity(coerce(JSON.parse(text)));
    }
    catch (error) {
        const code = error?.code;
        if (code !== 'ENOENT')
            console.warn('[dsh-suite-collab] 读取状态失败，按空状态继续：' + String(error));
        cache = ensureSecurity(emptyState());
    }
    cacheStamp = stamp;
    return cache;
}
/** 同步读缓存：供 guard（同步签名）使用，不会阻塞工具调用。 */
export function readCached() {
    return cache ?? emptyState();
}
async function persist(next) {
    next.updatedAt = new Date().toISOString();
    if (next.approvals.length > MAX_APPROVALS)
        next.approvals = next.approvals.slice(-MAX_APPROVALS);
    if (next.denials.length > MAX_DENIALS)
        next.denials = next.denials.slice(-MAX_DENIALS);
    cache = next;
    await mkdir(dirname(statePath()), { recursive: true });
    const temp = statePath() + '.tmp';
    await writeFile(temp, JSON.stringify(next, null, 2), 'utf8');
    await rename(temp, statePath());
    cacheStamp = await fileStamp();
    return next;
}
/** 串行化的读-改-写。mutator 可以直接改传入的对象。 */
export async function updateState(mutator) {
    const run = queue.then(async () => {
        const state = await readState();
        await mutator(state);
        return persist(state);
    });
    queue = run.catch(() => undefined);
    return run;
}
export function nextApprovalId() {
    const stamp = Date.now().toString(36);
    const rand = Math.random().toString(36).slice(2, 6);
    return 'ap-' + stamp + '-' + rand;
}
export { MAX_APPROVALS, MAX_DENIALS };

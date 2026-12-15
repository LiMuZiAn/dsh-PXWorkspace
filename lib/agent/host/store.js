/**
 * 预设草稿存储。
 *
 * 落盘位置：<$DSH_HOME>/dsh-suite/agent-presets.json（默认 ~/.dsh）。
 * 生成的 bundle 目录：<$DSH_HOME>/dsh-suite/agent-bundles/<id>/。
 *
 * 为什么不写 $DSH_HOME/agent-presets：那是 legacy 目录，现在没有插件读它；
 * 预设的真实形态是 bundle patch 里的一条 `@deepseek-ai/dsh-agent-preset` 声明。
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
const MAX_PRESETS = 100;
export function stateDir() {
    const home = process.env['DSH_HOME']?.trim() || join(homedir(), '.dsh');
    return join(home, 'dsh-suite');
}
export function statePath() {
    return join(stateDir(), 'agent-presets.json');
}
export function bundleRoot() {
    const override = process.env['DSH_SUITE_AGENT_BUNDLES']?.trim();
    if (override !== undefined && override !== '')
        return override;
    return join(stateDir(), 'agent-bundles');
}
export function bundleDir(id) {
    return join(bundleRoot(), id);
}
export function emptyState() {
    return { version: 1, presets: [], updatedAt: new Date().toISOString() };
}
function asString(value, fallback = '') {
    return typeof value === 'string' ? value : fallback;
}
function asNumber(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}
function coerce(raw) {
    const base = emptyState();
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
        return base;
    const input = raw;
    if (Array.isArray(input['presets'])) {
        base.presets = input['presets']
            .filter((item) => item !== null && typeof item === 'object' && !Array.isArray(item))
            .map((item) => ({
            id: asString(item['id']),
            name: asString(item['name']),
            description: asString(item['description']),
            order: asNumber(item['order'], 900),
            persona: asString(item['persona']),
            boundaries: asString(item['boundaries']),
            tools: Array.isArray(item['tools']) ? item['tools'].filter((key) => typeof key === 'string') : [],
            triggers: Array.isArray(item['triggers']) ? item['triggers'].filter((word) => typeof word === 'string' && word.trim() !== '').map((word) => word.trim()).slice(0, 12) : [],
            scope: item['scope'] === 'shared' ? 'shared' : 'private',
            createdAt: asString(item['createdAt']),
            updatedAt: asString(item['updatedAt']),
        }))
            .filter((item) => item.id !== '' && item.name !== '')
            .slice(-MAX_PRESETS);
    }
    base.updatedAt = asString(input['updatedAt'], base.updatedAt);
    return base;
}
let cache;
let queue = Promise.resolve();
export async function readState() {
    if (cache !== undefined)
        return cache;
    try {
        const text = await readFile(statePath(), 'utf8');
        cache = coerce(JSON.parse(text));
    }
    catch (error) {
        const code = error?.code;
        if (code !== 'ENOENT')
            console.warn('[dsh-suite-agent] 读取预设状态失败，按空状态继续：' + String(error));
        cache = emptyState();
    }
    return cache;
}
export function readCached() {
    return cache ?? emptyState();
}
async function persist(next) {
    next.updatedAt = new Date().toISOString();
    next.presets = next.presets.slice(-MAX_PRESETS);
    cache = next;
    const path = statePath();
    await mkdir(dirname(path), { recursive: true });
    const tmp = path + '.' + process.pid + '.' + Date.now() + '.tmp';
    await writeFile(tmp, JSON.stringify(next, null, 2), 'utf8');
    await rename(tmp, path);
    await writeSharedManifest(next);
    return next;
}
/**
 * 把「哪些预设是共享的」同步给协同层：collab 的门禁在同步判定里，不能等 HTTP，
 * 所以走一个双方约定好的文件（collab 按 mtime 缓存，不大）。
 */
async function writeSharedManifest(state) {
    try {
        const ids = state.presets.filter((item) => item.scope === 'shared').map((item) => item.id);
        const path = join(stateDir(), 'agent-shared-ids.json');
        const tmp = path + '.' + process.pid + '.' + Date.now() + '.tmp';
        await writeFile(tmp, JSON.stringify({ updatedAt: state.updatedAt, ids }, null, 2), 'utf8');
        await rename(tmp, path);
    }
    catch {
        // 写不出共享清单不影响预设本身，最多是「共享改动的审批」暂时失效
    }
}
export async function updateState(mutator) {
    const run = queue.then(async () => {
        const state = await readState();
        const result = await mutator(state);
        await persist(state);
        return result;
    });
    queue = run.catch(() => undefined);
    return run;
}
export { asNumber, asString };

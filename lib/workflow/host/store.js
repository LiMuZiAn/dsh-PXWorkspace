/**
 * 工作流注册表与运行状态存储。
 *
 * 为什么自管 JSON：与协同层同理——`StorageForms` 是空的，kv facet 的 descriptor
 * 语义没有可参照用法。注册表是小体量、强可读的状态，一个 JSON 文件足够，
 * 用户可以直接看、直接备份。
 *
 * 位置：<$DSH_HOME>/dsh-suite/workflow-state.json（默认 ~/.dsh）
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
const MAX_WORKFLOWS = 50;
const MAX_RUNS = 50;
const MAX_LOG = 200;
export function stateDir() {
    const home = process.env['DSH_HOME']?.trim() || join(homedir(), '.dsh');
    return join(home, 'dsh-suite');
}
export function statePath() {
    return join(stateDir(), 'workflow-state.json');
}
export function emptyState() {
    return { version: 1, workflows: [], runs: [], currentRunId: '', updatedAt: new Date().toISOString() };
}
function asString(value, fallback = '') {
    return typeof value === 'string' ? value : fallback;
}
function asStringList(value) {
    if (!Array.isArray(value))
        return [];
    return value.filter((item) => typeof item === 'string' && item.trim() !== '').map((item) => item.trim());
}
function coercePhase(raw) {
    if (typeof raw === 'string') {
        const title = raw.trim();
        return title === '' ? undefined : { title, detail: '', exit: '', tools: [], owner: '', requireEvidence: false, exitChecks: [] };
    }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
        return undefined;
    const input = raw;
    const title = asString(input['title']).trim();
    if (title === '')
        return undefined;
    return {
        title,
        detail: asString(input['detail']).trim(),
        exit: asString(input['exit']).trim(),
        tools: asStringList(input['tools']),
        owner: asString(input['owner']).trim(),
        requireEvidence: input['requireEvidence'] === true ||
            input['evidence'] === true ||
            asString(input['evidence']).trim().toLowerCase() === 'required' ||
            asString(input['evidence']).trim() === '必须',
        exitChecks: asStringList(input['exitChecks']).length > 0
            ? asStringList(input['exitChecks'])
            : asString(input['exitChecks']).split(/[\n；;]+/).map((item) => item.trim()).filter((item) => item !== ''),
    };
}
function coerce(raw) {
    const base = emptyState();
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
        return base;
    const input = raw;
    if (Array.isArray(input['workflows'])) {
        base.workflows = input['workflows']
            .filter((item) => item !== null && typeof item === 'object')
            .map((item) => ({
            id: asString(item['id']),
            name: asString(item['name']),
            trigger: asString(item['trigger']),
            inputs: asStringList(item['inputs']),
            phases: Array.isArray(item['phases'])
                ? item['phases'].map(coercePhase).filter((phase) => phase !== undefined)
                : [],
            scope: item['scope'] === 'shared' ? 'shared' : 'private',
            createdAt: asString(item['createdAt']),
            updatedAt: asString(item['updatedAt']),
        }))
            .filter((item) => item.id !== '' && item.name !== '');
    }
    if (Array.isArray(input['runs'])) {
        base.runs = input['runs']
            .filter((item) => item !== null && typeof item === 'object')
            .map((item) => ({
            id: asString(item['id']),
            workflowId: asString(item['workflowId']),
            workflowName: asString(item['workflowName']),
            phaseIndex: Number.isFinite(Number(item['phaseIndex'])) ? Math.max(0, Math.trunc(Number(item['phaseIndex']))) : 0,
            status: item['status'] === 'done' || item['status'] === 'aborted' ? item['status'] : 'running',
            startedAt: asString(item['startedAt']),
            updatedAt: asString(item['updatedAt']),
            ...(asString(item['startedBy']) === '' ? {} : { startedBy: asString(item['startedBy']) }),
            log: Array.isArray(item['log'])
                ? item['log']
                    .filter((entry) => entry !== null && typeof entry === 'object')
                    .map((entry) => {
                    const row = { at: asString(entry['at']), phase: asString(entry['phase']), note: asString(entry['note']) };
                    const artifacts = asStringList(entry['artifacts']);
                    if (artifacts.length > 0)
                        row.artifacts = artifacts;
                    return row;
                })
                    .slice(-MAX_LOG)
                : [],
        }))
            .filter((item) => item.id !== '');
    }
    base.currentRunId = asString(input['currentRunId']);
    base.updatedAt = asString(input['updatedAt'], base.updatedAt);
    return base;
}
/** 进程内单例 + 串行写队列：避免并发工具调用互相覆盖。 */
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
            console.warn('[dsh-suite-workflow] 读取状态失败，按空状态继续：' + String(error));
        cache = emptyState();
    }
    return cache;
}
/** 同步读缓存：给状态条这种「读一眼」的场景用。 */
export function readCached() {
    return cache ?? emptyState();
}
async function persist(next) {
    next.updatedAt = new Date().toISOString();
    next.workflows = next.workflows.slice(-MAX_WORKFLOWS);
    next.runs = next.runs.slice(-MAX_RUNS);
    cache = next;
    const path = statePath();
    await mkdir(dirname(path), { recursive: true });
    const tmp = path + '.' + process.pid + '.' + Date.now() + '.tmp';
    await writeFile(tmp, JSON.stringify(next, null, 2), 'utf8');
    await rename(tmp, path);
    return next;
}
/** 串行化的读-改-写。mutator 返回值会原样传回调用方。 */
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
export { asString, asStringList, coercePhase };

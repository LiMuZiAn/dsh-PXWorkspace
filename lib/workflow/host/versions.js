/**
 * 流程版本快照：每次注册/覆盖前把旧定义存一份，可回滚。
 *
 * 落在 $DSH_HOME/dsh-suite/workflow-versions/<workflowId>/<stamp>.json，
 * 只留最近 KEEP 份（避免无限增长）。写失败只 warn，不影响主流程。
 */
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stateDir } from './store.js';
const KEEP = 20;
export function versionsRoot() {
    return join(stateDir(), 'workflow-versions');
}
export function versionsDir(id) {
    const safe = id.replace(/[^0-9A-Za-z\u4e00-\u9fa5_-]/g, '_');
    return join(versionsRoot(), safe);
}
function stamp(now = new Date()) {
    return now.toISOString().replace(/[-:]/g, '').replace(/\./, '');
}
export async function saveVersion(workflow, reason) {
    const dir = versionsDir(workflow.id);
    const version = stamp();
    try {
        await mkdir(dir, { recursive: true });
        const target = join(dir, version + '.json');
        const tmp = target + '.tmp';
        await writeFile(tmp, JSON.stringify({ version, savedAt: new Date().toISOString(), reason, workflow }, null, 2), 'utf8');
        await rename(tmp, target);
        await prune(dir);
        return version;
    }
    catch (error) {
        console.warn('[plugin-workflow] 写版本快照失败：' + (error instanceof Error ? error.message : String(error)));
        return '';
    }
}
async function prune(dir) {
    try {
        const names = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();
        const extra = names.slice(0, Math.max(0, names.length - KEEP));
        for (const name of extra)
            await rm(join(dir, name), { force: true });
    }
    catch {
        // 清理失败不影响写入
    }
}
export async function listVersions(id) {
    const dir = versionsDir(id);
    let names = [];
    try {
        names = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort().reverse();
    }
    catch {
        return [];
    }
    const out = [];
    for (const name of names) {
        try {
            const raw = JSON.parse(await readFile(join(dir, name), 'utf8'));
            const workflow = raw.workflow ?? {};
            out.push({
                version: String(raw.version ?? name.replace(/\.json$/, '')),
                savedAt: String(raw.savedAt ?? ''),
                reason: raw.reason ?? 'update',
                phaseCount: Array.isArray(workflow.phases) ? workflow.phases.length : 0,
                name: String(workflow.name ?? ''),
            });
        }
        catch {
            // 单份坏了跳过
        }
    }
    return out;
}
export async function readVersion(id, version) {
    const safe = version.replace(/[^0-9A-Za-z]/g, '');
    if (safe === '')
        return undefined;
    try {
        const raw = JSON.parse(await readFile(join(versionsDir(id), safe + '.json'), 'utf8'));
        const workflow = raw.workflow;
        return workflow !== null && typeof workflow === 'object' ? workflow : undefined;
    }
    catch {
        return undefined;
    }
}

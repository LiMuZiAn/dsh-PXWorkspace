/**
 * 预设版本快照：每次写入（create / update / import / clone / rollback）留一份完整副本。
 *
 * 为什么要快照而不是只留流水：流水只能告诉你「改过」，改坏了回不去。
 * 快照放 `$DSH_HOME/dsh-suite/agent-versions/<id>/<时间戳>.json`，每个预设只保留最近 20 份，
 * 目录结构可读、可直接拷走，也可以作为将来服务端版本的雏形。
 */
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stateDir } from './store.js';
const KEEP = 20;
export function versionsRoot() {
    return join(stateDir(), 'agent-versions');
}
export function versionsDir(id) {
    return join(versionsRoot(), id);
}
function stamp(now) {
    // 带毫秒，否则同一秒内连续保存会互相覆盖（create 后立刻 update 就会丢一版）
    return now.toISOString().replace(/[-:]/g, '').replace(/\./, '');
}
/** 存一份快照。写失败只告警——不能让「版本存档失败」把正常保存带崩。 */
export async function saveVersion(preset, reason) {
    const now = new Date();
    const version = stamp(now);
    const dir = versionsDir(preset.id);
    try {
        await mkdir(dir, { recursive: true });
        const payload = { version, savedAt: now.toISOString(), reason, preset };
        const file = join(dir, version + '.json');
        const tmp = file + '.tmp';
        await writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8');
        await rename(tmp, file);
        await prune(dir);
        return version;
    }
    catch (error) {
        console.warn('[dsh-suite-agent] 版本快照写入失败（不影响本次保存）：' + String(error));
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
        // 清理失败无所谓，下次再清
    }
}
function coerceVersion(raw) {
    if (raw === null || typeof raw !== 'object')
        return undefined;
    const item = raw;
    if (typeof item['version'] !== 'string')
        return undefined;
    const preset = item['preset'];
    if (preset === null || typeof preset !== 'object')
        return undefined;
    return {
        version: item['version'],
        savedAt: typeof item['savedAt'] === 'string' ? item['savedAt'] : '',
        reason: (typeof item['reason'] === 'string' ? item['reason'] : 'update'),
        preset: preset,
    };
}
/** 列出某个预设的快照元信息（不含正文，正文用 readVersion 取）。最新在前。 */
export async function listVersions(id) {
    const dir = versionsDir(id);
    let names = [];
    try {
        names = (await readdir(dir)).filter((name) => name.endsWith('.json'));
    }
    catch {
        return [];
    }
    const out = [];
    for (const name of names.sort().reverse()) {
        try {
            const parsed = coerceVersion(JSON.parse(await readFile(join(dir, name), 'utf8')));
            if (!parsed)
                continue;
            out.push({
                version: parsed.version,
                savedAt: parsed.savedAt,
                reason: parsed.reason,
                personaLength: typeof parsed.preset.persona === 'string' ? parsed.preset.persona.length : 0,
                tools: Array.isArray(parsed.preset.tools) ? parsed.preset.tools : [],
            });
        }
        catch {
            // 坏文件跳过
        }
    }
    return out;
}
export async function readVersion(id, version) {
    const safe = version.replace(/[^0-9A-Za-z]/g, '');
    if (safe === '')
        return undefined;
    try {
        return coerceVersion(JSON.parse(await readFile(join(versionsDir(id), safe + '.json'), 'utf8')));
    }
    catch {
        return undefined;
    }
}
/** 与当前草稿逐字段比，返回变了哪些字段（只给字段名与一眼能看的摘要）。 */
export function diffPreset(current, target) {
    const fields = ['name', 'description', 'order', 'persona', 'boundaries', 'tools', 'scope'];
    const out = [];
    for (const field of fields) {
        const now = current[field];
        const then = target[field];
        const nowText = Array.isArray(now) ? now.join('、') : String(now ?? '');
        const thenText = Array.isArray(then) ? then.join('、') : String(then ?? '');
        if (nowText !== thenText)
            out.push({ field: String(field), before: nowText, after: thenText });
    }
    return out;
}

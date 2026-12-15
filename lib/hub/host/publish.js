import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { nowIso, removeAssetPayload, stateDir, updateState, writeAssetPayload, } from './store.js';
function stable(value) {
    if (value === null || typeof value !== 'object')
        return JSON.stringify(value);
    if (Array.isArray(value))
        return '[' + value.map(stable).join(',') + ']';
    const row = value;
    const keys = Object.keys(row).sort();
    return '{' + keys.map((key) => JSON.stringify(key) + ':' + stable(row[key])).join(',') + '}';
}
export function fingerprintOf(payload) {
    return createHash('sha256').update(stable(payload)).digest('hex').slice(0, 32);
}
async function readJson(path) {
    try {
        const text = await readFile(path, 'utf8');
        const parsed = JSON.parse(text);
        return parsed !== null && typeof parsed === 'object' ? parsed : undefined;
    }
    catch {
        return undefined;
    }
}
function workflowPath() {
    return join(stateDir(), 'workflow-state.json');
}
function kbConfigPath() {
    return join(stateDir(), 'kb-config.json');
}
function agentPath() {
    return join(stateDir(), 'agent-presets.json');
}
export async function listPublishable() {
    const workflows = [];
    const kb = [];
    const agents = [];
    const wf = await readJson(workflowPath());
    const wfRows = Array.isArray(wf?.['workflows']) ? wf?.['workflows'] : [];
    for (const row of wfRows) {
        const id = typeof row['id'] === 'string' ? row['id'] : '';
        if (id === '')
            continue;
        const phases = Array.isArray(row['phases']) ? row['phases'].length : 0;
        workflows.push({ kind: 'workflow', key: id, title: typeof row['name'] === 'string' ? row['name'] : id, detail: String(phases) + ' 阶段' });
    }
    const kbCfg = await readJson(kbConfigPath());
    const root = typeof kbCfg?.['root'] === 'string' ? kbCfg['root'] : '';
    if (root !== '') {
        const counts = new Map();
        async function walk(dir, depth) {
            if (depth > 3)
                return;
            let entries;
            try {
                entries = await readdir(dir, { withFileTypes: true });
            }
            catch {
                return;
            }
            for (const entry of entries) {
                if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '_archive')
                    continue;
                const full = join(dir, entry.name);
                if (entry.isDirectory()) {
                    await walk(full, depth + 1);
                    continue;
                }
                if (!entry.name.endsWith('.md') || entry.name === '索引.md')
                    continue;
                const rel = full.slice(root.length).replace(/^[\\/]+/, '').replace(/\\/g, '/');
                const parts = rel.split('/');
                const category = parts.length > 1 ? parts[0] : '未分类';
                counts.set(category, (counts.get(category) ?? 0) + 1);
            }
        }
        await walk(root, 0);
        for (const [category, count] of counts) {
            kb.push({ kind: 'kb', key: category, title: '知识库 · ' + category, detail: String(count) + ' 篇' });
        }
        if (counts.size === 0)
            kb.push({ kind: 'kb', key: '未分类', title: '知识库 · 未分类', detail: '0 篇' });
    }
    const ag = await readJson(agentPath());
    const agRows = Array.isArray(ag?.['presets']) ? ag?.['presets'] : [];
    for (const row of agRows) {
        const id = typeof row['id'] === 'string' ? row['id'] : '';
        if (id === '')
            continue;
        const tools = Array.isArray(row['tools']) ? row['tools'].length : 0;
        agents.push({ kind: 'agent', key: id, title: typeof row['name'] === 'string' ? row['name'] : id, detail: String(tools) + ' 个工具包' });
    }
    return { workflows, kb, agents, kbRoot: root };
}
async function workflowPayload(key) {
    const wf = await readJson(workflowPath());
    const rows = Array.isArray(wf?.['workflows']) ? wf?.['workflows'] : [];
    const row = rows.find((item) => item['id'] === key);
    if (row === undefined)
        return undefined;
    const title = typeof row['name'] === 'string' ? row['name'] : key;
    return {
        title,
        payload: {
            name: row['name'],
            trigger: row['trigger'],
            inputs: row['inputs'],
            phases: row['phases'],
            scope: row['scope'] === 'shared' ? 'shared' : 'private',
        },
    };
}
async function kbPayload(category) {
    const kbCfg = await readJson(kbConfigPath());
    const root = typeof kbCfg?.['root'] === 'string' ? kbCfg['root'] : '';
    if (root === '')
        return undefined;
    const entries = [];
    async function walk(dir, depth) {
        if (depth > 3)
            return;
        let list;
        try {
            list = await readdir(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of list) {
            if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '_archive')
                continue;
            const full = join(dir, entry.name);
            if (entry.isDirectory()) {
                await walk(full, depth + 1);
                continue;
            }
            if (!entry.name.endsWith('.md') || entry.name === '索引.md')
                continue;
            const rel = full.slice(root.length).replace(/^[\\/]+/, '').replace(/\\/g, '/');
            const parts = rel.split('/');
            const hitCategory = parts.length > 1 ? parts[0] : '未分类';
            if (hitCategory !== category)
                continue;
            const info = await stat(full);
            if (info.size > 512_000)
                continue;
            const text = await readFile(full, 'utf8');
            entries.push({ path: rel, text: text.slice(0, 512_000) });
        }
    }
    await walk(root, 0);
    return { title: '知识库 · ' + category, payload: { category, entries } };
}
async function agentPayload(key) {
    const ag = await readJson(agentPath());
    const rows = Array.isArray(ag?.['presets']) ? ag?.['presets'] : [];
    const row = rows.find((item) => item['id'] === key);
    if (row === undefined)
        return undefined;
    return {
        title: typeof row['name'] === 'string' ? row['name'] : key,
        payload: {
            id: row['id'],
            name: row['name'],
            description: row['description'],
            order: row['order'],
            persona: row['persona'],
            boundaries: row['boundaries'],
            tools: row['tools'],
            scope: row['scope'] === 'shared' ? 'shared' : 'private',
        },
    };
}
/** 只取出某个本地资产的内容（不登记、不升版本）——上行贡献要用它。 */
export async function buildAsset(kind, key) {
    return kind === 'workflow' ? await workflowPayload(key) : kind === 'kb' ? await kbPayload(key) : await agentPayload(key);
}
export async function publish(kind, keys) {
    const out = [];
    for (const key of keys) {
        const source = await buildAsset(kind, key);
        if (source === undefined) {
            out.push({ ok: false, kind, key, version: 0, fingerprint: '' });
            continue;
        }
        const fingerprint = fingerprintOf(source.payload);
        const version = await updateState((state) => {
            const existing = state.assets.find((item) => item.kind === kind && item.key === key);
            const previous = existing === undefined ? 0 : existing.version;
            const same = existing !== undefined && existing.fingerprint === fingerprint;
            const nextVersion = same ? existing.version : previous + 1;
            // 正文写盘，状态文件只留元数据：状态文件不再随资产体积膨胀，也不含知识库正文与提示词。
            const record = {
                kind,
                key,
                title: source.title,
                version: nextVersion,
                fingerprint,
                publishedAt: nowIso(),
            };
            state.assets = state.assets.filter((item) => !(item.kind === kind && item.key === key));
            state.assets.push(record);
            return nextVersion;
        });
        try {
            await writeAssetPayload(kind, key, source.payload);
        }
        catch (error) {
            console.warn('[plugin-hub] 资产正文落盘失败：' + String(error));
        }
        out.push({ ok: true, kind, key, version, fingerprint });
    }
    return out;
}
export async function unpublish(kind, key) {
    await removeAssetPayload(kind, key).catch(() => undefined);
    return updateState((state) => {
        const before = state.assets.length;
        state.assets = state.assets.filter((item) => !(item.kind === kind && item.key === key));
        return before !== state.assets.length;
    });
}

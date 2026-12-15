/**
 * 上行成果落地：把同事上传的智能体 / 工作流 / 知识库分类写进主机的主库。
 *
 * 为什么走本机 HTTP 而不是 import：五个包各自独立安装，跨包 import 会 MODULE_NOT_FOUND。
 * 知识库例外——条目是 markdown 文件，直接写库根再让 kb 重建索引，能完整保留 front matter。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, normalize, sep } from 'node:path';
import { homeDir } from './payload.js';
import { publish } from './publish.js';
import { localOrigin } from './consumer.js';
async function local(path, body) {
    const origin = localOrigin();
    if (origin === '')
        return undefined;
    try {
        const res = await fetch(origin + path, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(20000),
        });
        const text = await res.text();
        try {
            return JSON.parse(text);
        }
        catch {
            return { ok: false, message: text.slice(0, 200) };
        }
    }
    catch (error) {
        return { ok: false, message: String(error.message) };
    }
}
async function kbRoot() {
    try {
        const raw = await readFile(join(homeDir(), 'dsh-suite', 'kb-config.json'), 'utf8');
        const parsed = JSON.parse(raw);
        return {
            root: typeof parsed['root'] === 'string' ? parsed['root'] : '',
            permissions: typeof parsed['permissions'] === 'string' ? parsed['permissions'] : '',
        };
    }
    catch {
        return { root: '', permissions: '' };
    }
}
function safeRel(value) {
    if (typeof value !== 'string' || value.trim() === '')
        return undefined;
    const rel = normalize(value.trim()).replace(/^([/\\])+/, '').split(sep).join('/');
    if (rel === '' || rel.startsWith('..') || isAbsolute(rel))
        return undefined;
    return rel;
}
export async function applyContribution(record) {
    const payload = (record.payload ?? {});
    let message = '';
    if (record.kind === 'agent') {
        const res = await local('/api/dsh-suite-agent/import', { payload: { presets: [payload] }, mode: 'overwrite' });
        if (res === undefined)
            return { ok: false, message: '本机接口没有响应（API_PREFIX 未就绪）' };
        if (res.ok !== true)
            return { ok: false, message: String(res.message ?? '智能体导入失败') };
        const imported = Array.isArray(res.imported) ? res.imported.length : 0;
        message = '已写入主库 ' + String(imported) + ' 个智能体（草稿），安装到宿主请用 suite_agent_install';
    }
    else if (record.kind === 'workflow') {
        const res = await local('/api/dsh-suite-workflow/create', {
            name: payload['name'],
            trigger: payload['trigger'],
            inputs: payload['inputs'],
            phases: payload['phases'],
            scope: payload['scope'],
            replace: true,
        });
        if (res === undefined)
            return { ok: false, message: '本机接口没有响应（API_PREFIX 未就绪）' };
        if (res.ok !== true)
            return { ok: false, message: String(res.message ?? '工作流写入失败') };
        message = '已写入主库工作流「' + String(payload['name'] ?? record.key) + '」';
    }
    else {
        const config = await kbRoot();
        if (config.root === '')
            return { ok: false, message: '主机没有绑定知识库（kb-config.json 缺 root）' };
        if (config.permissions === 'readonly')
            return { ok: false, message: '主机的知识库是只读模式，不能写入' };
        const entries = Array.isArray(payload['entries']) ? payload['entries'] : [];
        if (entries.length === 0)
            return { ok: false, message: '这次提交里没有知识库条目' };
        let written = 0;
        const skipped = [];
        for (const entry of entries) {
            const rel = safeRel(entry['path']);
            const text = typeof entry['text'] === 'string' ? entry['text'] : '';
            if (rel === undefined || text === '') {
                skipped.push(String(entry['path'] ?? '（无路径）'));
                continue;
            }
            const target = join(config.root, rel);
            await mkdir(dirname(target), { recursive: true });
            await writeFile(target, text, 'utf8');
            written += 1;
        }
        const reindex = await local('/api/dsh-suite-kb/reindex', {});
        if (reindex !== undefined && reindex.ok !== true) {
            return { ok: false, message: '条目已写盘（' + String(written) + ' 条），但重建索引失败：' + String(reindex.message ?? '') };
        }
        message = '已写入主库 ' + String(written) + ' 条知识库条目' + (skipped.length > 0 ? '（跳过 ' + String(skipped.length) + ' 条路径不合法的）' : '');
    }
    let version;
    try {
        const published = await publish(record.kind, [record.key]);
        const first = published[0];
        if (first !== undefined && first.ok) {
            version = first.version;
            message += '；已重新发布 v' + String(first.version) + '（同事端 sync 会看到）';
        }
    }
    catch (error) {
        message += '；重新发布失败：' + String(error.message);
    }
    return { ok: true, message, ...(version === undefined ? {} : { version }) };
}

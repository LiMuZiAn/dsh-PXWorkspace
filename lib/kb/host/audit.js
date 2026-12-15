/**
 * 审计流水：知识库的每次写入（建库、入库、更新、归档、改配置）都追加一行 JSON。
 * 落盘 $DSH_HOME/dsh-suite/kb-audit.jsonl，只追加不改写，方便导出给外部看。
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
const MAX_KEEP = 2000;
export function auditPath() {
    const home = process.env.DSH_HOME && process.env.DSH_HOME.trim() !== '' ? process.env.DSH_HOME : join(homedir(), '.dsh');
    return join(home, 'dsh-suite', 'kb-audit.jsonl');
}
export async function appendAudit(record) {
    const line = JSON.stringify({ at: new Date().toISOString(), ...record });
    try {
        await mkdir(dirname(auditPath()), { recursive: true });
        await appendFile(auditPath(), line + '\n', 'utf8');
    }
    catch {
        // 审计写失败不能挡住业务写入
    }
}
export async function readAudit(limit = 50) {
    let text = '';
    try {
        text = await readFile(auditPath(), 'utf8');
    }
    catch {
        return [];
    }
    const lines = text.split('\n').filter((line) => line.trim() !== '');
    const tail = lines.slice(-Math.min(Math.max(limit, 1), MAX_KEEP));
    const out = [];
    for (const line of tail) {
        try {
            const item = JSON.parse(line);
            out.push({
                at: typeof item.at === 'string' ? item.at : '',
                action: typeof item.action === 'string' ? item.action : '',
                path: typeof item.path === 'string' ? item.path : '',
                title: typeof item.title === 'string' ? item.title : '',
                ok: item.ok === true,
                note: typeof item.note === 'string' ? item.note : '',
            });
        }
        catch {
            // 跳过坏行
        }
    }
    return out.reverse();
}
export async function exportAuditCsv(limit = 500) {
    const rows = await readAudit(limit);
    const cell = (value) => '"' + value.replace(/"/g, '""') + '"';
    const header = ['时间', '动作', '路径', '标题', '结果', '说明'].map(cell).join(',');
    const body = rows.map((row) => [row.at, row.action, row.path, row.title, row.ok ? '成功' : '失败', row.note].map(cell).join(','));
    return { csv: [header, ...body].join('\r\n') + '\r\n', rows: rows.length };
}

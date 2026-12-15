/**
 * 预设变更历史：追加式 JSONL，只增不改。
 *
 * 为什么单独一条流水而不是塞进 agent-presets.json：
 * 1. 状态文件是「当前真相」，历史是「怎么变成这样的」，两者读取频率和体积都不同；
 * 2. 追加写不需要读整个状态、不会因为竞态丢记录；
 * 3. 将来要搬到服务端（hub / 公网 API）时，JSONL 可以原样入库，不用改写结构。
 */
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stateDir } from './store.js';
const MAX_READ = 200;
export function historyPath() {
    return join(stateDir(), 'agent-history.jsonl');
}
/** 写一条历史。失败只告警，绝不让「历史写不进去」把业务操作带崩。 */
export async function appendEvent(event) {
    try {
        const file = historyPath();
        await mkdir(stateDir(), { recursive: true });
        await appendFile(file, JSON.stringify(event) + '\n', 'utf8');
    }
    catch (error) {
        console.warn('[dsh-suite-agent] 变更历史写入失败（不影响本次操作）：' + String(error));
    }
}
function coerceEvent(value) {
    if (value === null || typeof value !== 'object')
        return undefined;
    const item = value;
    const action = typeof item['action'] === 'string' ? item['action'] : '';
    if (action === '')
        return undefined;
    // 只放有值的键：历史条目会原样返回给模型工具，undefined 会让 JSON 输出不合法
    const event = {
        at: typeof item['at'] === 'string' ? item['at'] : '',
        action: action,
        id: typeof item['id'] === 'string' ? item['id'] : '',
        name: typeof item['name'] === 'string' ? item['name'] : '',
    };
    if (typeof item['scope'] === 'string' && item['scope'] !== '')
        event.scope = item['scope'];
    if (Array.isArray(item['tools'])) {
        const tools = item['tools'].filter((tool) => typeof tool === 'string');
        if (tools.length > 0)
            event.tools = tools;
    }
    if (typeof item['note'] === 'string' && item['note'] !== '')
        event.note = item['note'];
    return event;
}
/** 读最近 limit 条（最新的在前）。文件不存在时返回空数组，不报错。 */
export async function readHistory(limit = 50) {
    const capped = Math.min(Math.max(1, Math.floor(limit) || 50), MAX_READ);
    let raw = '';
    try {
        raw = await readFile(historyPath(), 'utf8');
    }
    catch {
        return [];
    }
    const events = [];
    for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (trimmed === '')
            continue;
        try {
            const parsed = coerceEvent(JSON.parse(trimmed));
            if (parsed)
                events.push(parsed);
        }
        catch {
            // 单行坏了不影响其余记录
        }
    }
    return events.reverse().slice(0, capped);
}

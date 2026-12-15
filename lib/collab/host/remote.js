/**
 * 跨机审批（同事端这一半）。
 *
 * 场景：同事在自己机器上装了同一套插件，并在「共享枢纽 → 使用方」配对到了主机。
 * 这时他要新建/修改智能体、工作流、知识库，必须先拿到主机的批准——
 * 所以这里把「本地门禁放行」升级成「远程审批放行」：
 *   1. 用工具名 + 参数签名去主机查：批准过 → 放行
 *   2. 查不到 → 提交一条申请（主机侧落成一张协同审批单），并且拒绝这次调用
 *   3. 主机批准后，同事用**完全相同的参数**重试 → 签名一致 → 命中批准 → 放行
 *
 * 配置来源不新开文件：直接读同机的 hub-state.json 里「使用方」那段（url + token），
 * 这样「配对了」就等于「开了远程审批」，不会出现两套开关互相打架。
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
/** 这些工具在「已配对主机」的机器上必须走远程审批。 */
export const REMOTE_GATED_TOOLS = new Set([
    'agent_create',
    'suite_agent_create',
    'suite_agent_update',
    'suite_agent_remove',
    'suite_agent_remove_many',
    'suite_agent_clone',
    'suite_agent_import',
    'suite_agent_reorder',
    'suite_agent_install',
    'suite_agent_uninstall',
    'workflow_create',
    'workflow_remove',
    'workflow_import',
    'workflow_rollback',
    'kb_create',
    'kb_add',
    'kb_update',
    'kb_archive',
    'kb_restore',
    'kb_delete',
    'kb_import',
    'kb_rename_category',
]);
const TOOL_LABEL = {
    agent_create: '创建智能体预设(agent_create)',
    suite_agent_create: '新增智能体',
    suite_agent_update: '修改智能体',
    suite_agent_remove: '删除智能体',
    suite_agent_remove_many: '批量删除智能体',
    suite_agent_clone: '复制智能体',
    suite_agent_import: '导入智能体',
    suite_agent_reorder: '调整智能体顺序',
    suite_agent_install: '安装智能体到宿主',
    suite_agent_uninstall: '卸载智能体',
    workflow_create: '新建或覆盖工作流',
    workflow_remove: '删除工作流',
    workflow_import: '导入工作流',
    workflow_rollback: '回滚工作流',
    kb_create: '新建知识库',
    kb_add: '写入知识条目',
    kb_update: '修改知识条目',
    kb_archive: '归档知识条目',
    kb_restore: '恢复知识条目',
    kb_delete: '删除知识条目',
    kb_import: '导入知识库',
    kb_rename_category: '重命名知识库分类',
};
export function toolLabel(tool) {
    return TOOL_LABEL[tool] ?? tool;
}
function homeDir() {
    return process.env['DSH_HOME'] ?? join(homedir(), '.dsh');
}
let cache = { raw: '', consumer: undefined };
/** 读同机 hub 的「使用方」配置；没配对或文件不在就返回 undefined（= 不开远程审批）。 */
export function remoteConsumer() {
    const path = join(homeDir(), 'dsh-suite', 'hub-state.json');
    try {
        // 文件很小，直接按内容当指纹：外部一改立刻生效，也不受 mtime 秒级精度影响。
        const text = readFileSync(path, 'utf8');
        if (cache.raw === text)
            return cache.consumer;
        const raw = JSON.parse(text);
        const block = (raw['consumer'] ?? {});
        const url = typeof block['url'] === 'string' ? block['url'].trim().replace(/\/+$/, '') : '';
        const token = typeof block['token'] === 'string' ? block['token'].trim() : '';
        const label = typeof block['label'] === 'string' ? block['label'].trim() : '';
        const consumer = url !== '' && token !== '' ? { url, token, label } : undefined;
        cache = { raw: text, consumer };
        return consumer;
    }
    catch {
        cache = { raw: '', consumer: undefined };
        return undefined;
    }
}
async function call(consumer, path, init) {
    try {
        const res = await fetch(consumer.url + path, {
            method: init?.method ?? 'GET',
            headers: {
                'content-type': 'application/json',
                authorization: 'Bearer ' + consumer.token,
            },
            body: init?.body === undefined ? undefined : JSON.stringify(init.body ?? {}),
            signal: AbortSignal.timeout(6000),
        });
        const text = await res.text();
        let data = undefined;
        try {
            data = JSON.parse(text);
        }
        catch {
            data = undefined;
        }
        if (!res.ok) {
            const message = typeof data?.message === 'string' ? data.message : 'HTTP ' + String(res.status);
            return { ok: false, error: message, network: false };
        }
        return { ok: true, data };
    }
    catch (error) {
        return { ok: false, error: String(error.message), network: true };
    }
}
/** 查主机对「这个工具 + 这组参数」的裁决。 */
export async function lookupRemote(tool, signature) {
    const consumer = remoteConsumer();
    if (consumer === undefined)
        return { status: 'unknown' };
    const query = '?tool=' + encodeURIComponent(tool) + '&signature=' + encodeURIComponent(signature);
    const res = await call(consumer, '/api/hub/approvals' + query);
    if (!res.ok) {
        if (res.network)
            return { status: 'unknown', unreachable: true, message: res.error };
        return { status: 'unknown', message: res.error };
    }
    const status = String(res.data?.status ?? 'unknown');
    const normalized = status === 'approved' || status === 'rejected' || status === 'pending' ? status : 'unknown';
    return {
        status: normalized,
        id: typeof res.data?.id === 'string' ? res.data.id : undefined,
        approvalId: typeof res.data?.approvalId === 'string' ? res.data.approvalId : undefined,
        decidedAt: typeof res.data?.decidedAt === 'string' ? res.data.decidedAt : undefined,
    };
}
/** 把这次调用提交成主机侧的一条申请。 */
export async function requestRemote(input) {
    const consumer = remoteConsumer();
    if (consumer === undefined)
        return { ok: false, message: '没有配对到主机' };
    const res = await call(consumer, '/api/hub/request', {
        method: 'POST',
        body: {
            tool: input.tool,
            signature: input.signature,
            title: toolLabel(input.tool) + '（' + input.member + '）',
            detail: input.detail,
        },
    });
    if (!res.ok)
        return { ok: false, message: res.error };
    const request = res.data?.request ?? {};
    return {
        ok: true,
        id: typeof request.id === 'string' ? request.id : undefined,
        approvalId: typeof res.data?.approvalId === 'string' ? res.data.approvalId : undefined,
        message: typeof res.data?.message === 'string' ? res.data.message : '已提交远程审批',
    };
}
/** 本机回环地址（自己和自己配对）不该触发远程审批。 */
function isLoopbackHost(url) {
    try {
        const host = new URL(url).hostname.toLowerCase();
        return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '0.0.0.0';
    }
    catch {
        return false;
    }
}
/**
 * 是否启用「远程审批」：
 *   - 必须配对到了主机（consumer 有 url + token）
 *   - 主机不是本机回环（自己连自己不用审批）
 *   - 本机角色不是 owner（owner 是自己资产的所有者，不需要请示别人）
 */
/**
 * 对端（同事）机器的写操作是否要回主机审批。
 *
 * 只要连的是局域网里的主机，就一律要审批——不看本机角色，
 * 否则同事用默认安全账号登录一次就自己把闸门关掉了。
 * 只有连回环（主机就在本机、自己在测）时才按角色放行。
 */
export function remoteGateActive(_role) {
    const consumer = remoteConsumer();
    if (consumer === undefined)
        return false;
    return !isLoopbackHost(consumer.url);
}
export function remoteSummary() {
    const consumer = remoteConsumer();
    return {
        paired: consumer !== undefined,
        url: consumer?.url ?? '',
        label: consumer?.label ?? '',
        gated: REMOTE_GATED_TOOLS.size,
    };
}

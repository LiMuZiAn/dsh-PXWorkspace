import { localOrigin } from './consumer.js';
/**
 * 与同机的 dsh-suite-collab 通信。
 *
 * 为什么不直接 import 它的模块：五个包各自独立安装（install_bundle 只装单目录），
 * 跨包 import 在 profile 里会 MODULE_NOT_FOUND。走本机 HTTP 是唯一稳的路径，
 * 而 /api/* 不需要 Web 鉴权 cookie（实测 200）。
 */
async function call(path, init) {
    const origin = localOrigin();
    if (origin === '')
        return undefined;
    try {
        const res = await fetch(origin + path, {
            method: init?.method || 'GET',
            headers: { 'content-type': 'application/json' },
            body: init?.body === undefined ? undefined : JSON.stringify(init.body),
            signal: AbortSignal.timeout(8000),
        });
        const text = await res.text();
        try {
            return JSON.parse(text);
        }
        catch {
            return undefined;
        }
    }
    catch {
        return undefined;
    }
}
export async function collabRole() {
    const state = await call('/api/dsh-suite-collab/state');
    const raw = String(state?.identity?.role ?? '').trim().toLowerCase();
    if (raw === 'owner')
        return 'owner';
    if (raw === 'member')
        return 'member';
    return 'unconfigured';
}
export async function collabRequest(input) {
    const res = await call('/api/dsh-suite-collab/request', {
        method: 'POST',
        body: {
            kind: input.kind,
            title: input.title,
            detail: input.detail,
            signature: input.signature,
            member: input.requester?.member,
            sessionId: input.requester?.sessionId,
        },
    });
    const id = res?.approval?.id;
    return typeof id === 'string' ? id : undefined;
}
export async function collabDecide(id, action, note) {
    if (id === '')
        return false;
    const res = await call('/api/dsh-suite-collab/decide', { method: 'POST', body: { id, action, note } });
    return res?.ok === true;
}
/** 查某张审批单当前状态（同事端在别处批准时，用来同步 requests 的 status）。 */
export async function collabStatus(approvalId) {
    if (approvalId === '')
        return 'unknown';
    const state = await call('/api/dsh-suite-collab/state');
    const rows = [];
    if (Array.isArray(state?.approvals?.pending))
        rows.push(...state.approvals.pending);
    if (Array.isArray(state?.approvals?.recent))
        rows.push(...state.approvals.recent);
    const hit = rows.find((row) => row && row.id === approvalId);
    if (hit === undefined)
        return 'unknown';
    const status = String(hit.status ?? '');
    if (status === 'approved' || status === 'rejected')
        return status;
    return 'pending';
}
/** 按「工具 + 签名」找已批准的审批单（同事端重试时用同一签名的审批结果）。 */
export async function collabApproved(tool, signature) {
    const state = await call('/api/dsh-suite-collab/state');
    const rows = Array.isArray(state?.approvals?.recent) ? state.approvals.recent : [];
    return rows.some((row) => row && row.status === 'approved' && row.kind === tool && row.signature === signature);
}

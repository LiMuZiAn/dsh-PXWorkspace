/**
 * 协同层的操作面：配置身份与范围、登记待审批、裁决、抓快照。
 * HTTP 路由与工具注册都只调这一层，避免两套实现漂移。
 */
import { randomUUID } from 'node:crypto';
import { normalizeRole, signatureOf } from './policy.js';
import { DEFAULT_SECURITY, nextApprovalId, passwordMatches, readState, statePath, updateState } from './store.js';
export function snapshot(state) {
    const counts = { pending: 0, approved: 0, rejected: 0 };
    for (const item of state.approvals) {
        if (item.status === 'pending')
            counts.pending += 1;
        else if (item.status === 'approved')
            counts.approved += 1;
        else
            counts.rejected += 1;
    }
    const pending = state.approvals.filter((item) => item.status === 'pending');
    const decided = state.approvals.filter((item) => item.status !== 'pending').slice(-20).reverse();
    return {
        identity: {
            member: state.identity.member,
            role: normalizeRole(state.identity.role),
            rawRole: state.identity.role,
            workspace: state.identity.workspace,
            exemptSessions: state.identity.exemptSessions.slice(),
        },
        scope: { roots: state.scope.roots },
        security: { account: state.security.account, lastLoginAt: state.security.lastLoginAt ?? '' },
        approvals: { pending: pending.slice().reverse(), recent: decided, counts },
        denials: state.denials.slice(-20).reverse(),
        updatedAt: state.updatedAt,
        statePath: statePath(),
    };
}
export function parseRoots(value) {
    if (value === undefined)
        return undefined;
    const raw = Array.isArray(value) ? value : value.split(/[\n,;]+/);
    const roots = raw.map((item) => item.trim()).filter((item) => item !== '');
    return Array.from(new Set(roots));
}
export async function configure(input) {
    const next = await updateState((state) => {
        if (input.member !== undefined)
            state.identity.member = String(input.member).trim();
        if (input.role !== undefined)
            state.identity.role = String(input.role).trim();
        if (input.workspace !== undefined)
            state.identity.workspace = String(input.workspace).trim();
        const roots = parseRoots(input.roots);
        if (roots !== undefined)
            state.scope.roots = roots;
        if (input.exemptSessions !== undefined) {
            const raw = input.exemptSessions;
            const list = Array.isArray(raw)
                ? raw
                : typeof raw === 'string'
                    ? raw.split(/[,\s\n]+/)
                    : [];
            state.identity.exemptSessions = list
                .filter((item) => typeof item === 'string')
                .map((item) => item.trim())
                .filter((item) => item !== '');
        }
        if (state.identity.role !== '')
            state.identity.role = normalizeRole(state.identity.role) === 'unconfigured' ? '' : String(state.identity.role).trim();
    });
    return snapshot(next);
}
/**
 * 安全账号登录：对上了就把角色置为 owner（最高权限，能改工作区所有者的东西）。
 *
 * 这是「切成共享成员后改不回来」的回归通道：不用关开插件，也不用改文件。
 * 账号名与密码都不进快照，只回一个「登录了、什么时候登的」。
 */
export async function login(input) {
    const account = String(input.account ?? '').trim();
    const password = String(input.password ?? '');
    const state = await readState();
    const expected = state.security.account === '' ? DEFAULT_SECURITY.account : state.security.account;
    if (account !== expected)
        throw new Error('账号或密码不对');
    if (!passwordMatches(state.security, password))
        throw new Error('账号或密码不对');
    const now = new Date().toISOString();
    const next = await updateState((draft) => {
        draft.identity.role = 'owner';
        draft.security.lastLoginAt = now;
    });
    return snapshot(next);
}
/** 登出：只清掉登录时间，不动角色（角色改不改由人显式决定）。 */
export async function logout() {
    const next = await updateState((draft) => {
        delete draft.security.lastLoginAt;
    });
    return snapshot(next);
}
export async function requestApproval(input) {
    const signature = input.signature ?? signatureOf(input.kind ?? 'request', input.detail ?? input.title);
    let created;
    const next = await updateState((state) => {
        const existing = state.approvals.find((item) => item.signature === signature && item.status === 'pending');
        if (existing !== undefined) {
            created = existing;
            return;
        }
        const record = {
            id: nextApprovalId(),
            at: new Date().toISOString(),
            kind: (input.kind ?? 'request').trim(),
            title: input.title.trim() || (input.kind ?? 'request'),
            detail: input.detail ?? null,
            signature,
            requester: {
                member: input.requester?.member?.trim() || state.identity.member,
                sessionId: input.requester?.sessionId ?? '',
            },
            status: 'pending',
        };
        state.approvals.push(record);
        created = record;
    });
    if (created === undefined)
        throw new Error('审批单登记失败');
    return { approval: created, snapshot: snapshot(next) };
}
export async function decide(input) {
    const next = await updateState((state) => {
        const record = state.approvals.find((item) => item.id === input.id);
        if (record === undefined)
            throw new Error('找不到审批单：' + input.id);
        if (record.status !== 'pending')
            throw new Error('该审批单已处理：' + record.status);
        record.status = input.action === 'approve' ? 'approved' : 'rejected';
        record.decidedAt = new Date().toISOString();
        record.decidedBy = input.by?.trim() || state.identity.member || 'owner';
        if (input.note !== undefined)
            record.note = String(input.note);
    });
    return snapshot(next);
}
export async function recordDenial(entry) {
    try {
        await updateState((state) => {
            state.denials.push({ at: new Date().toISOString(), ...entry });
        });
    }
    catch (error) {
        console.warn('[dsh-suite-collab] 写拒绝日志失败：' + String(error));
    }
}
/** 只清掉「已裁决」的审批单（approved / rejected），待审批的一律保留。 */
/** 维护用：清空全部审批单（含待审批）。演练/测试收尾时用，正常流程请用裁决。 */
export async function purgeApprovals() {
    const state = await readState();
    const removed = state.approvals.length;
    await updateState((next) => {
        next.approvals = [];
    });
    return { removed };
}
export async function clearDecided() {
    return snapshot(await updateState((state) => {
        state.approvals = state.approvals.filter((item) => item.status === 'pending');
    }));
}
export async function clearDenials() {
    return snapshot(await updateState((state) => {
        state.denials = [];
    }));
}
/** 启动时把磁盘状态读进缓存，让同步的 guard 立刻拿到真实角色。 */
export async function warmCache() {
    return readState();
}
export function newRequestId() {
    return randomUUID();
}
export function auditRows(state) {
    const rows = [];
    for (const item of state.approvals) {
        rows.push({
            type: 'approval',
            at: item.at,
            id: item.id,
            kind: item.kind,
            title: item.title,
            status: item.status,
            member: item.requester.member,
            decidedBy: item.decidedBy ?? '',
            note: item.note ?? '',
        });
    }
    for (const item of state.denials) {
        rows.push({
            type: 'denial',
            at: item.at,
            id: item.tool,
            kind: item.code,
            title: item.reason,
            status: 'denied',
            member: item.sessionId,
            decidedBy: '',
            note: '',
        });
    }
    return rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
function csvCell(value) {
    return '"' + String(value ?? '').replace(/"/g, '""') + '"';
}
/** 导出 CSV（带 BOM，Excel 打开中文不乱码）。 */
export function auditCsv(state) {
    const head = ['类型', '时间', '标识', '工具/类型', '标题/原因', '状态', '申请人', '裁决人', '备注'];
    const lines = [head.map(csvCell).join(',')];
    for (const row of auditRows(state)) {
        lines.push([row.type === 'approval' ? '审批' : '拒绝', row.at, row.id, row.kind, row.title, row.status, row.member, row.decidedBy, row.note].map(csvCell).join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

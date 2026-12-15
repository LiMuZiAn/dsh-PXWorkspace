import { type Role } from './policy.js';
import { type ApprovalRecord, type CollabState } from './store.js';
export interface ConfigureInput {
    member?: string;
    role?: string;
    workspace?: string;
    roots?: string[] | string;
    /** 这些会话始终按所有者放行（本机调试用）。 */
    exemptSessions?: string[] | string;
}
export interface Snapshot {
    identity: {
        member: string;
        role: Role;
        rawRole: string;
        workspace: string;
        exemptSessions: string[];
    };
    scope: {
        roots: string[];
    };
    security: {
        account: string;
        lastLoginAt: string;
    };
    approvals: {
        pending: ApprovalRecord[];
        recent: ApprovalRecord[];
        counts: {
            pending: number;
            approved: number;
            rejected: number;
        };
    };
    denials: CollabState['denials'];
    updatedAt: string;
    statePath: string;
}
export declare function snapshot(state: CollabState): Snapshot;
export declare function parseRoots(value: string[] | string | undefined): string[] | undefined;
export declare function configure(input: ConfigureInput): Promise<Snapshot>;
export interface LoginInput {
    account?: string;
    password?: string;
}
/**
 * 安全账号登录：对上了就把角色置为 owner（最高权限，能改工作区所有者的东西）。
 *
 * 这是「切成共享成员后改不回来」的回归通道：不用关开插件，也不用改文件。
 * 账号名与密码都不进快照，只回一个「登录了、什么时候登的」。
 */
export declare function login(input: LoginInput): Promise<Snapshot>;
/** 登出：只清掉登录时间，不动角色（角色改不改由人显式决定）。 */
export declare function logout(): Promise<Snapshot>;
export interface RequestInput {
    kind?: string;
    title: string;
    detail?: unknown;
    signature?: string;
    requester?: {
        member?: string;
        sessionId?: string;
    };
}
export declare function requestApproval(input: RequestInput): Promise<{
    approval: ApprovalRecord;
    snapshot: Snapshot;
}>;
export declare function decide(input: {
    id: string;
    action: 'approve' | 'reject';
    note?: string;
    by?: string;
}): Promise<Snapshot>;
export declare function recordDenial(entry: {
    tool: string;
    code: string;
    reason: string;
    sessionId: string;
}): Promise<void>;
/** 只清掉「已裁决」的审批单（approved / rejected），待审批的一律保留。 */
/** 维护用：清空全部审批单（含待审批）。演练/测试收尾时用，正常流程请用裁决。 */
export declare function purgeApprovals(): Promise<{
    removed: number;
}>;
export declare function clearDecided(): Promise<Snapshot>;
export declare function clearDenials(): Promise<Snapshot>;
/** 启动时把磁盘状态读进缓存，让同步的 guard 立刻拿到真实角色。 */
export declare function warmCache(): Promise<CollabState>;
export declare function newRequestId(): string;
/** 审计行：把审批单与拒绝日志摊平成一维记录，便于导出 CSV / 入库。 */
export interface AuditRow {
    type: 'approval' | 'denial';
    at: string;
    id: string;
    kind: string;
    title: string;
    status: string;
    member: string;
    decidedBy: string;
    note: string;
}
export declare function auditRows(state: CollabState): AuditRow[];
/** 导出 CSV（带 BOM，Excel 打开中文不乱码）。 */
export declare function auditCsv(state: CollabState): string;

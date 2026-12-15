export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export interface ApprovalRecord {
    id: string;
    at: string;
    kind: string;
    title: string;
    detail: unknown;
    signature: string;
    requester: {
        member: string;
        sessionId: string;
    };
    status: ApprovalStatus;
    decidedAt?: string;
    decidedBy?: string;
    note?: string;
}
export interface DenialRecord {
    at: string;
    tool: string;
    code: string;
    reason: string;
    sessionId: string;
}
/**
 * 安全账号：拿到最高权限的后门，但密码只存 scrypt 派生值，不存明文。
 *
 * 为什么需要它：角色一旦被切成「共享成员」，面板里就改不回来了（改角色本身是
 * 所有者保留操作），只能去关开插件。安全账号给了一条「不需要动插件」的回归路径：
 * 输对账号密码就把角色置回 owner。
 */
export interface CollabSecurity {
    /** 账号名；空字符串表示还没初始化，首次读取时自动播种。 */
    account: string;
    /** 密码盐（hex）。 */
    salt: string;
    /** scrypt(password, salt) 的 hex。 */
    hash: string;
    updatedAt: string;
    lastLoginAt?: string;
}
export interface CollabState {
    version: 1;
    identity: {
        member: string;
        role: string;
        workspace: string;
        /** 这些会话始终按所有者放行（本机调试用；留空表示不豁免）。 */
        exemptSessions: string[];
    };
    scope: {
        roots: string[];
    };
    security: CollabSecurity;
    approvals: ApprovalRecord[];
    denials: DenialRecord[];
    updatedAt: string;
}
declare const MAX_APPROVALS = 100;
declare const MAX_DENIALS = 50;
export declare function stateDir(): string;
export declare function statePath(): string;
export declare function emptyState(): CollabState;
/** 首次启动播种的默认安全账号（用户指定）。已存在时不覆盖。 */
export declare const DEFAULT_SECURITY: {
    readonly account: "lian";
    readonly password: "123456789";
};
export declare function hashPassword(password: string, salt: string): string;
export declare function makePasswordRecord(password: string): CollabSecurity;
/** 恒定时间比较，避免按位试探。 */
export declare function passwordMatches(security: CollabSecurity, password: string): boolean;
export declare function readState(): Promise<CollabState>;
/** 同步读缓存：供 guard（同步签名）使用，不会阻塞工具调用。 */
export declare function readCached(): CollabState;
/** 串行化的读-改-写。mutator 可以直接改传入的对象。 */
export declare function updateState(mutator: (state: CollabState) => void | Promise<void>): Promise<CollabState>;
export declare function nextApprovalId(): string;
export { MAX_APPROVALS, MAX_DENIALS };

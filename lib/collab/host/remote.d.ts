export interface RemoteConsumer {
    url: string;
    token: string;
    label: string;
}
export interface RemoteLookup {
    status: 'approved' | 'rejected' | 'pending' | 'unknown';
    id?: string;
    approvalId?: string;
    decidedAt?: string;
    /** 主机连不上：调用方应当放行并记日志，而不是把同事锁死。 */
    unreachable?: boolean;
    message?: string;
}
/** 这些工具在「已配对主机」的机器上必须走远程审批。 */
export declare const REMOTE_GATED_TOOLS: Set<string>;
export declare function toolLabel(tool: string): string;
/** 读同机 hub 的「使用方」配置；没配对或文件不在就返回 undefined（= 不开远程审批）。 */
export declare function remoteConsumer(): RemoteConsumer | undefined;
/** 查主机对「这个工具 + 这组参数」的裁决。 */
export declare function lookupRemote(tool: string, signature: string): Promise<RemoteLookup>;
/** 把这次调用提交成主机侧的一条申请。 */
export declare function requestRemote(input: {
    tool: string;
    signature: string;
    detail: unknown;
    member: string;
}): Promise<{
    ok: boolean;
    id?: string;
    approvalId?: string;
    message: string;
}>;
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
export declare function remoteGateActive(_role?: string): boolean;
export interface RemoteSummary {
    paired: boolean;
    url: string;
    label: string;
    gated: number;
}
export declare function remoteSummary(): RemoteSummary;

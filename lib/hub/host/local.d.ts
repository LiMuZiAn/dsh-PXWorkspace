export declare function collabRole(): Promise<'owner' | 'member' | 'unconfigured'>;
export declare function collabRequest(input: {
    kind: string;
    title: string;
    detail: unknown;
    signature?: string;
    requester?: {
        member?: string;
        sessionId?: string;
    };
}): Promise<string | undefined>;
export declare function collabDecide(id: string, action: 'approve' | 'reject', note?: string): Promise<boolean>;
/** 查某张审批单当前状态（同事端在别处批准时，用来同步 requests 的 status）。 */
export declare function collabStatus(approvalId: string): Promise<'pending' | 'approved' | 'rejected' | 'unknown'>;
/** 按「工具 + 签名」找已批准的审批单（同事端重试时用同一签名的审批结果）。 */
export declare function collabApproved(tool: string, signature: string): Promise<boolean>;

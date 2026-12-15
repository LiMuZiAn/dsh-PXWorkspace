export type HubScope = 'read' | 'suggest' | 'admin';
export type AssetKind = 'workflow' | 'kb' | 'agent';
export interface HubToken {
    id: string;
    label: string;
    hash: string;
    prefix: string;
    scopes: HubScope[];
    createdAt: string;
    /** 到期时间（ISO）。空表示老 token（升级前的记录），按「未设期限」处理。 */
    expiresAt?: string;
    lastSeenAt?: string;
    /** 最近一次通过 token 鉴权的来源地址（对方 IP），用来判断「是谁连上来的」。 */
    lastRemote?: string;
    /** 资产授权白名单：不给就是全部可读；给了就只能看到并拉取这些。 */
    allow?: {
        kinds?: AssetKind[];
        keys?: string[];
    };
}
/** 新配对 token 的有效期，默认 30 天；可用 DSH_SUITE_HUB_TOKEN_DAYS 覆盖。 */
export declare function tokenTtlMs(): number;
export declare function tokenExpired(token: HubToken, now?: number): boolean;
export interface PublishedAsset {
    kind: AssetKind;
    key: string;
    title: string;
    version: number;
    fingerprint: string;
    publishedAt: string;
    /** 发布时的完整内容；拉取端拿到它落地。 */
    payload?: unknown;
}
export interface ConsumerConfig {
    url: string;
    token: string;
    label: string;
    lastSyncAt: string;
    /** 上次从主机更新插件成功后，主机清单的 builtAt；用来判断「同名版本但内容变了」。 */
    appliedBuiltAt?: string;
    /** 上一次「测试连接」的时间与结果，面板据此显示「上次测是什么时候」。 */
    lastCheckAt?: string;
    lastCheckOk?: boolean;
    lastCheckMs?: number;
    /** 上一次「测试连接」失败的原因（成功时为空串）。 */
    lastCheckMessage?: string;
}
export interface PulledAsset {
    kind: AssetKind;
    key: string;
    title: string;
    version: number;
    fingerprint: string;
    pulledAt: string;
    landed: string;
}
export interface SuggestionRecord {
    id: string;
    at: string;
    kind: AssetKind;
    key: string;
    title: string;
    text: string;
    from: string;
    status: 'pending' | 'accepted' | 'rejected';
    approvalId?: string;
}
/** 同事提交的远程写操作申请：批准后他重试同样的调用才会放行（签名一致才算同一次）。 */
export interface HubRequest {
    id: string;
    at: string;
    tool: string;
    title: string;
    detail: unknown;
    signature: string;
    from: string;
    status: 'pending' | 'approved' | 'rejected';
    approvalId?: string;
    decidedAt?: string;
    note?: string;
}
/** 同事上传的「成果」（智能体 / 工作流 / 知识库分类），批准后写进主库。 */
export interface ContributionRecord {
    id: string;
    at: string;
    kind: AssetKind;
    key: string;
    title: string;
    action: 'create' | 'update';
    payload: unknown;
    from: string;
    status: 'pending' | 'approved' | 'rejected';
    approvalId?: string;
    decidedAt?: string;
    note?: string;
    applied?: boolean;
    applyMessage?: string;
}
export interface HubState {
    version: 1;
    hub: {
        name: string;
        port: number;
        bind: string;
        enabled: boolean;
    };
    tokens: HubToken[];
    assets: PublishedAsset[];
    consumer: ConsumerConfig;
    pulled: PulledAsset[];
    suggestions: SuggestionRecord[];
    requests: HubRequest[];
    contributions: ContributionRecord[];
    updatedAt: string;
}
declare const MAX_TOKENS = 50;
export declare function stateDir(): string;
export declare function statePath(): string;
export declare function assetsRoot(): string;
export declare function assetPath(kind: AssetKind, key: string): string;
/** 资产正文单独落盘，状态文件只留元数据（体积与敏感内容都不进 state）。 */
export declare function writeAssetPayload(kind: AssetKind, key: string, payload: unknown): Promise<void>;
export declare function readAssetPayload(kind: AssetKind, key: string): Promise<unknown>;
export declare function removeAssetPayload(kind: AssetKind, key: string): Promise<void>;
export declare function auditPath(): string;
export declare function nowIso(): string;
export declare function readState(force?: boolean): Promise<HubState>;
export declare function readCached(): HubState;
export declare function persist(state: HubState): Promise<void>;
export declare function updateState<T>(mutator: (state: HubState) => T | Promise<T>): Promise<T>;
export declare function hashToken(token: string): string;
export declare function generateToken(): string;
export declare function generatePairingCode(): string;
export declare function verifyToken(state: HubState, token: string): HubToken | undefined;
/** 找出 token 记录，不论是否过期（用于给出「已过期」而不是「无效」的提示）。 */
export declare function locateToken(state: HubState, token: string): HubToken | undefined;
export interface AuditEntry {
    at?: string;
    event: string;
    token?: string;
    label?: string;
    remote?: string;
    detail?: string;
}
export declare function audit(entry: AuditEntry): Promise<void>;
export declare function readAudit(limit?: number): Promise<AuditEntry[]>;
export declare function lanAddresses(): string[];
export { MAX_TOKENS };

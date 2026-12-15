import { type AssetKind } from './store.js';
export declare function setLocalOrigin(origin: string): void;
export declare function localOrigin(): string;
export interface ConnectResult {
    ok: boolean;
    label: string;
    scopes: string[];
    url: string;
}
export declare function connect(input: {
    url?: unknown;
    code?: unknown;
    label?: unknown;
}): Promise<ConnectResult>;
export declare function disconnect(): Promise<void>;
export interface RemoteAsset {
    kind: AssetKind;
    key: string;
    title: string;
    version: number;
    fingerprint: string;
}
/** 待取内容：本地没有（pulledVersion 为 null，算「新增」）或本地版本更低（算「更新」）。 */
export interface PendingAsset {
    kind: AssetKind;
    key: string;
    title: string;
    version: number;
    pulledVersion: number | null;
}
export interface SyncResult {
    hub: string;
    assets: RemoteAsset[];
    updates: {
        kind: AssetKind;
        key: string;
        title: string;
        version: number;
        pulledVersion: number;
    }[];
    pending: PendingAsset[];
}
export declare function getLastSync(): {
    at: string;
    hub: string;
    pending: PendingAsset[];
} | null;
export declare function sync(): Promise<SyncResult>;
export interface PullAllResult {
    ok: boolean;
    hub: string;
    total: number;
    pulled: Array<{
        kind: AssetKind;
        key: string;
        version: number;
        landed: string;
    }>;
    unchanged: Array<{
        kind: AssetKind;
        key: string;
        version: number;
    }>;
    failed: Array<{
        kind: AssetKind;
        key: string;
        reason: string;
    }>;
}
/**
 * 一键拉全部：先 sync 拿清单，再把「本地没有」或「本地版本更低」的逐条拉下来。
 * 一条失败不影响其它条（失败进 failed，附原因）；返回的三组数字面板直接拿去展示。
 */
export declare function pullAll(): Promise<PullAllResult>;
/** 共享库目录：默认 $DSH_HOME/dsh-suite/shared-kb，可用 DSH_SUITE_HUB_KB 覆盖。 */
export declare function sharedKbRoot(): string;
export interface ContributeResult {
    ok: boolean;
    kind: AssetKind;
    key: string;
    id: string;
    message: string;
}
/**
 * 把本机的一份成果（智能体 / 工作流 / 知识库分类）提交到主机的待审队列。
 * 主机批准后才会真的写进主库——同事端不直接改主库。
 */
export declare function contribute(kind: AssetKind, key: string): Promise<ContributeResult>;
export interface PullResult {
    ok: boolean;
    kind: AssetKind;
    key: string;
    version: number;
    landed: string;
}
export declare function pull(kind: AssetKind, key: string): Promise<PullResult>;
/** 「在线」判定窗口：客户端面板开着时会每 60 秒主动测一次，留 3 分钟余量。 */
export declare const ONLINE_WINDOW_MS: number;
/** 「空闲」窗口：超过这个时间没有任何请求，就当作可能已断开。 */
export declare const IDLE_WINDOW_MS: number;
export interface PeerCheck {
    ok: boolean;
    paired: boolean;
    url: string;
    reachable: boolean;
    latencyMs: number;
    hub: string;
    authOk: boolean;
    authMessage: string;
    checkedAt: string;
    message: string;
}
/**
 * 使用方一侧的「测试连接」：先拨 /api/hub/ping（不需要 token，验证地址与端口通不通），
 * 再拨 /api/hub/whoami（带 token，验证配对是否还有效）。两步分开报，断在哪一步一眼能看出来。
 */
export declare function testPeer(): Promise<PeerCheck>;
export interface ClientRow {
    id: string;
    label: string;
    prefix: string;
    scopes: string[];
    lastSeenAt: string;
    lastRemote: string;
    expiresAt: string;
    expired: boolean;
    state: 'online' | 'idle' | 'offline' | 'expired';
    ageMinutes: number;
}
export interface ClientsCheck {
    ok: boolean;
    checkedAt: string;
    total: number;
    online: number;
    message: string;
    rows: ClientRow[];
}
/**
 * 主机一侧的「测试连接」：主机不能主动拨号到同事机器（对方没有对外的服务），
 * 所以这里测的是「对方最近还连着我吗」——按最后一次通过鉴权的时间判定在线/空闲/离线。
 * 对方的使用方面板开着时会每 60 秒自动测一次，因此这里的在线状态是实时的。
 */
export declare function testClients(): Promise<ClientsCheck>;

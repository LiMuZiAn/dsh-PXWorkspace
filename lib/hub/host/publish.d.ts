import { type AssetKind } from './store.js';
export declare function fingerprintOf(payload: unknown): string;
export interface PublishableItem {
    kind: AssetKind;
    key: string;
    title: string;
    detail: string;
}
export declare function listPublishable(): Promise<{
    workflows: PublishableItem[];
    kb: PublishableItem[];
    agents: PublishableItem[];
    kbRoot: string;
}>;
/** 只取出某个本地资产的内容（不登记、不升版本）——上行贡献要用它。 */
export declare function buildAsset(kind: AssetKind, key: string): Promise<{
    title: string;
    payload: unknown;
} | undefined>;
export interface PublishResult {
    ok: boolean;
    kind: AssetKind;
    key: string;
    version: number;
    fingerprint: string;
}
export declare function publish(kind: AssetKind, keys: string[]): Promise<PublishResult[]>;
export declare function unpublish(kind: AssetKind, key: string): Promise<boolean>;

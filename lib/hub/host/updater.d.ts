import { homeDir } from './payload.js';
export interface PluginUpdateStatus {
    remoteVersion: string;
    localVersion: string;
    builtAt: string;
    files: number;
    updateAvailable: boolean;
    payloadDir: string;
    installRoot: string;
    missing: boolean;
    /** 本机 package.json 的三段 semver（pnpm 只认这个），展示用。 */
    localSemver: string;
    source: 'host' | 'local';
    hubUrl: string;
    /** 本机与清单指纹不一致的文件数：0 就是「已经是最新」，不用再点更新。 */
    pendingFiles: number;
    /** 向主机要清单失败时的原因（配对正常才填）；没失败就是空串。 */
    remoteError: string;
}
export declare function checkUpdate(): Promise<PluginUpdateStatus>;
export interface ApplyResult {
    ok: boolean;
    version: string;
    written: number;
    unchanged: number;
    failed: Array<{
        pkg: string;
        path: string;
        reason: string;
    }>;
    installRoot: string;
    restartRequired: boolean;
    message: string;
}
export declare function applyUpdate(origin: string): Promise<ApplyResult>;
export { homeDir };

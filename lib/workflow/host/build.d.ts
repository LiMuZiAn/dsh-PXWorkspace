export interface BuildStatus {
    loaded: string;
    onDisk: string;
    stale: boolean;
}
export declare function buildStatus(): BuildStatus;

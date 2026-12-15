/** 由 index.ts 在 webServer 就位后注入本机 DSH 地址。 */
export declare function setRemoteOrigin(value: string): void;
/** 需要主机批准时抛错；判定不了（没配对 / 连不上）就不挡人。 */
export declare function guardRemote(tool: string, args: unknown): Promise<void>;

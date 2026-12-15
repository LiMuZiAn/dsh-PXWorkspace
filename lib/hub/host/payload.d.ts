export interface PayloadFile {
    pkg: string;
    path: string;
    size: number;
    sha256: string;
}
export interface PayloadManifest {
    version: string;
    builtAt: string;
    packages: number;
    files: PayloadFile[];
}
export declare function homeDir(): string;
export declare function payloadRoot(): string;
/** 本插件的安装根（.../node_modules/dsh-suite-hub）。 */
export declare function selfPackageRoot(): string;
export declare function readPayloadManifest(): Promise<PayloadManifest | undefined>;
export declare function readPayloadFile(pkg: string, rel: string): Promise<{
    ok: true;
    body: Buffer;
} | {
    ok: false;
    message: string;
}>;

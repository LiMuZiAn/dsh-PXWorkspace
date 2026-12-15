export interface GateResult {
    allow: boolean;
    code: string;
    message: string;
    approvalId?: string;
}
export declare function remoteGate(tool: string, args: unknown, member: string): Promise<GateResult>;

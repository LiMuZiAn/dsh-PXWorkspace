export interface PairingTicket {
    code: string;
    expiresAt: string;
    label: string;
    allow?: {
        kinds?: string[];
        keys?: string[];
    };
}
export interface HubRuntime {
    status(): {
        running: boolean;
        port: number;
        bind: string;
    };
    start(): Promise<{
        port: number;
        bind: string;
    }>;
    stop(): Promise<void>;
    createPairing(label: string, allow?: {
        kinds?: unknown;
        keys?: unknown;
    }): Promise<PairingTicket>;
}
export declare function createRuntime(): HubRuntime;

export interface AuditRecord {
    at: string;
    action: string;
    path: string;
    title: string;
    ok: boolean;
    note: string;
}
export declare function auditPath(): string;
export declare function appendAudit(record: Omit<AuditRecord, 'at'>): Promise<void>;
export declare function readAudit(limit?: number): Promise<AuditRecord[]>;
export declare function exportAuditCsv(limit?: number): Promise<{
    csv: string;
    rows: number;
}>;

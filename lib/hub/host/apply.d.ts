import type { ContributionRecord } from './store.js';
export interface ApplyOutcome {
    ok: boolean;
    message: string;
    version?: number;
}
export declare function applyContribution(record: ContributionRecord): Promise<ApplyOutcome>;

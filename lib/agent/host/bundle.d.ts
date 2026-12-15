import type { AgentPresetDraft } from './store.js';
export declare const PRESET_PLUGIN = "@deepseek-ai/dsh-agent-preset";
export declare const PERSONA_PLUGIN = "@deepseek-ai/dsh-persona";
export declare function personaText(draft: AgentPresetDraft): string;
export declare function renderPackageJson(draft: AgentPresetDraft): string;
export declare function renderPatch(draft: AgentPresetDraft): string;
export interface WrittenBundle {
    dir: string;
    files: string[];
}
export declare function writeBundle(draft: AgentPresetDraft): Promise<WrittenBundle>;
export declare function installHint(dir: string): string;

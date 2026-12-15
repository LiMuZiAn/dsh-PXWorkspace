/**
 * 基线模板：从零写提示词最容易漏掉「不负责什么」和「交付格式」，
 * 所以给三份能直接改的骨架（只读审查 / 协调派活 / 单一工种执行）。
 */
export interface PresetTemplate {
    key: string;
    label: string;
    note: string;
    preset: {
        name: string;
        description: string;
        persona: string;
        boundaries: string;
        tools: string[];
        order: number;
    };
}
export declare const TEMPLATES: PresetTemplate[];
export declare function listTemplates(): PresetTemplate[];
export declare function loadTemplate(key: unknown): PresetTemplate;

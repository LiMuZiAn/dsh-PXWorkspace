export declare const SUITE_NAMESPACE: "dsh-suite";
export declare const PLUGIN: "dsh-suite-kb";
/** 四个包的 id 表，协同层路由时用全集。 */
export declare const PLUGIN_ID: {
    readonly collab: "dsh-suite-collab";
    readonly kb: "dsh-suite-kb";
    readonly workflow: "dsh-suite-workflow";
    readonly agent: "dsh-suite-agent";
    readonly hub: "dsh-suite-hub";
};
/** 本包对外的工具名。 */
export declare const TOOL_NAMES: readonly ["kb_index", "kb_consult", "kb_add", "kb_design", "kb_create", "kb_update", "kb_archive", "kb_audit", "kb_restore", "kb_delete", "kb_export", "kb_import", "kb_rename_category"];
/** 左侧入口排序。 */
export declare const PANEL_ORDER: 41;
export declare function apiPath(id: string, sub?: string): string;
export declare function clientApiPath(id: string, sub?: string): string;

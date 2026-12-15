export declare const SUITE_NAMESPACE: "dsh-suite";
export declare const PLUGIN: "dsh-suite-workflow";
/** 四个包的 id 表，协同层路由时用全集。 */
export declare const PLUGIN_ID: {
    readonly collab: "dsh-suite-collab";
    readonly kb: "dsh-suite-kb";
    readonly workflow: "dsh-suite-workflow";
    readonly agent: "dsh-suite-agent";
    readonly hub: "dsh-suite-hub";
};
/** 本包对外的工具名。 */
export declare const TOOL_NAMES: readonly ["workflow_design", "workflow_create", "workflow_list", "workflow_start", "workflow_advance", "workflow_skip", "workflow_back", "workflow_abort", "workflow_remove", "workflow_status", "workflow_run", "workflow_clone", "workflow_export", "workflow_import", "workflow_templates", "workflow_versions", "workflow_rollback", "workflow_route", "workflow_stats"];
/** 左侧入口排序。 */
export declare const PANEL_ORDER: 42;
export declare function apiPath(id: string, sub?: string): string;
export declare function clientApiPath(id: string, sub?: string): string;

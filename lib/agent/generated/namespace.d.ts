export declare const SUITE_NAMESPACE: "dsh-suite";
export declare const PLUGIN: "dsh-suite-agent";
/** 四个包的 id 表，协同层路由时用全集。 */
export declare const PLUGIN_ID: {
    readonly collab: "dsh-suite-collab";
    readonly kb: "dsh-suite-kb";
    readonly workflow: "dsh-suite-workflow";
    readonly agent: "dsh-suite-agent";
    readonly hub: "dsh-suite-hub";
};
/** 本包对外的工具名。 */
export declare const TOOL_NAMES: readonly ["suite_agent_design", "suite_agent_create", "suite_agent_update", "suite_agent_list", "suite_agent_catalog", "suite_agent_remove", "suite_agent_check", "suite_agent_export", "suite_agent_import", "suite_agent_history", "suite_agent_remove_many", "suite_agent_clone", "suite_agent_conflicts", "suite_agent_lint", "suite_agent_versions", "suite_agent_rollback", "suite_agent_install", "suite_agent_uninstall", "suite_agent_runtime", "suite_agent_refresh_catalog", "suite_agent_route", "suite_agent_templates"];
/** 左侧入口排序。 */
export declare const PANEL_ORDER: 43;
export declare function apiPath(id: string, sub?: string): string;
export declare function clientApiPath(id: string, sub?: string): string;

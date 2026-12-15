export declare const SUITE_NAMESPACE: "dsh-suite";
export declare const PLUGIN: "dsh-suite-collab";
/** 四个包的 id 表，协同层路由时用全集。 */
export declare const PLUGIN_ID: {
    readonly collab: "dsh-suite-collab";
    readonly kb: "dsh-suite-kb";
    readonly workflow: "dsh-suite-workflow";
    readonly agent: "dsh-suite-agent";
    readonly hub: "dsh-suite-hub";
};
/** 本包对外的工具名。 */
export declare const TOOL_NAMES: readonly ["suite_collab_status", "suite_collab_configure", "suite_collab_login", "suite_collab_logout", "suite_collab_request", "suite_collab_decide", "suite_collab_clear_denials", "suite_collab_clear_approvals", "suite_collab_audit"];
/** 左侧入口排序。 */
export declare const PANEL_ORDER: 40;
export declare function apiPath(id: string, sub?: string): string;
export declare function clientApiPath(id: string, sub?: string): string;

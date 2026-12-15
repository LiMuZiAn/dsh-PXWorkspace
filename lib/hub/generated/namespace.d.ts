export declare const SUITE_NAMESPACE: "dsh-suite";
export declare const PLUGIN: "dsh-suite-hub";
/** 四个包的 id 表，协同层路由时用全集。 */
export declare const PLUGIN_ID: {
    readonly collab: "dsh-suite-collab";
    readonly kb: "dsh-suite-kb";
    readonly workflow: "dsh-suite-workflow";
    readonly agent: "dsh-suite-agent";
    readonly hub: "dsh-suite-hub";
};
/** 本包对外的工具名。 */
export declare const TOOL_NAMES: readonly ["suite_hub_status", "suite_hub_configure", "suite_hub_pair", "suite_hub_tokens", "suite_hub_revoke", "suite_hub_publishable", "suite_hub_publish", "suite_hub_connect", "suite_hub_remote", "suite_hub_pull", "suite_hub_pull_all", "suite_hub_suggestions"];
/** 左侧入口排序。 */
export declare const PANEL_ORDER: 44;
export declare function apiPath(id: string, sub?: string): string;
export declare function clientApiPath(id: string, sub?: string): string;

/**
 * 宿主能力桥：安装/卸载预设、读宿主运行时事实。
 *
 * 放在单独模块里，是因为 tools 与 routes 都要用，而这两者都不该 import index.ts。
 * 由 index.ts 在 apply 时注入真正的实现；没有 pluginManager 服务时退回「给命令」。
 */
export interface AgentBridge {
    /** 把预设的 bundle 目录装进当前 profile（rebuild=true 时先按最新草稿重写 bundle）。 */
    install(id: string, rebuild: boolean): Promise<string>;
    /** 从 profile 卸载预设（保留草稿与版本快照）。 */
    uninstall(id: string): Promise<string>;
    /** 宿主运行时事实：已加载的预设 id 与当前会话的预设。 */
    runtime(): Promise<{
        loaded: string[];
        current: string | null;
        canManage: boolean;
        installed?: string[];
        sessionPresetKnown?: boolean;
    }>;
}
export declare const NO_BRIDGE: AgentBridge;
export declare function setBridge(bridge: AgentBridge): void;
export declare function getBridge(): AgentBridge;

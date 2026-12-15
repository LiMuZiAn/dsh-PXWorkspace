export const NO_BRIDGE = {
    async install(id) {
        return '宿主没有 pluginManager 服务，无法直接安装。请手动执行：plugin_manager → install_bundle，target = ' + id;
    },
    async uninstall(id) {
        return '宿主没有 pluginManager 服务，无法直接卸载。请手动执行：plugin_manager → remove_bundle，target = @local/dsh-preset-' + id;
    },
    async runtime() {
        return { loaded: [], current: null, canManage: false };
    },
};
// 为什么放在 globalThis：插件重新加载时，HTTP 路由可能仍由「上一份模块」的闭包提供服务
// （重复注册同一条 (kind,path) 会被宿主拒绝，旧 handler 继续活着）。
// 模块级变量在那种情况下是旧的、读不到新桥；globalThis 上的槽位由两份模块共享。
const SLOT = Symbol.for('dsh.suite.agent.bridge');
export function setBridge(bridge) {
    ;
    globalThis[SLOT] = bridge;
}
export function getBridge() {
    const current = globalThis[SLOT];
    return current === undefined ? NO_BRIDGE : current;
}

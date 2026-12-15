/**
 * dsh-suite-agent — Host 半
 *
 * 提供：suite_agent_design（校验）/ suite_agent_create（生成可安装 bundle）/
 * suite_agent_list / suite_agent_catalog / suite_agent_remove，以及面板用的 HTTP 面。
 *
 * 产物形态：$DSH_HOME/dsh-suite/agent-bundles/<id>/{package.json,cordis.patch.yml}，
 * patch 里 insert 一条 `@deepseek-ai/dsh-agent-preset` 声明。安装交给 plugin_manager，
 * 本插件不自己跑包管理、不改 profile。
 */
import { PLUGIN, SUITE_NAMESPACE, TOOL_NAMES, apiPath } from './generated/namespace.js';
import { registerTools } from './host/tools.js';
import { setBridge } from './host/bridge.js';
import { createHandler } from './host/routes.js';
import { existsSync } from 'node:fs';
import { bundleDir } from './host/store.js';
import { installedIds, update } from './host/service.js';
import { setRemoteOrigin } from './host/remoteGuard.js';
export const name = PLUGIN;
export const inject = [];
export const Config = await createConfig();
async function createConfig() {
    const z = await loadSchemastery();
    if (z === undefined) {
        console.warn('[' + PLUGIN + '] @deepseek-ai/schemastery 解析失败：插件详情页没有配置区');
        return undefined;
    }
    return z.object({
        bundlesRoot: z.string().default('').description('bundle 输出目录；留空用 $DSH_HOME/dsh-suite/agent-bundles').volatile(),
    });
}
async function loadSchemastery() {
    try {
        const mod = await import('@deepseek-ai/schemastery');
        return mod.default;
    }
    catch {
        return undefined;
    }
}
const API_PREFIX = apiPath(PLUGIN).replace(/\/state$/, '');
export function apply(ctx, config) {
    const bundlesRoot = typeof config?.bundlesRoot === 'string' ? config.bundlesRoot.trim() : '';
    if (bundlesRoot !== '') {
        process.env['DSH_SUITE_AGENT_BUNDLES'] = bundlesRoot;
        console.info('[' + PLUGIN + '] bundle 输出目录：' + bundlesRoot);
    }
    ctx.inject(['tools'], (services) => {
        const tools = services.tools;
        if (tools === undefined) {
            console.warn('[' + PLUGIN + '] tools 未就位，智能体工具未注册');
            return;
        }
        // 服务不一定在 inject 白名单里，先看作用域上直接挂的，再退回 ctx.get(name)
        const pick = (name) => {
            const direct = services[name];
            if (direct !== undefined)
                return direct;
            try {
                return services.get?.(name);
            }
            catch {
                return undefined;
            }
        };
        const manager = pick('pluginManager');
        const presets = pick('agentPresets');
        const bridge = {
            // 安装走宿主的 pluginManager 服务，而不是把命令丢给调用方去手敲
            async install(id, rebuild) {
                if (rebuild)
                    await update({ id });
                const dir = bundleDir(id);
                if (!existsSync(dir))
                    throw new Error('bundle 目录不存在：' + dir + '（先 create 或重写）');
                if (manager === undefined)
                    return '已生成 bundle，但宿主没有 pluginManager 服务；请手动 install_bundle：' + dir;
                const result = await manager.installBundle(dir);
                const stage = String(result?.application ?? result?.stage ?? '已提交');
                return '已安装（' + stage + '）→ ' + dir;
            },
            async uninstall(id) {
                const name = '@local/dsh-preset-' + id;
                if (manager === undefined)
                    return '宿主没有 pluginManager 服务；请手动 remove_bundle：' + name;
                const result = await manager.removeBundle(name);
                const stage = String(result?.application ?? result?.stage ?? '已提交');
                return '已卸载（' + stage + '）· 草稿、bundle 目录与版本快照保留';
            },
            async runtime() {
                let loaded = [];
                let current = null;
                try {
                    const list = presets === undefined ? [] : await presets.list();
                    loaded = list.map((item) => String(item.id ?? '')).filter((id) => id !== '');
                }
                catch {
                    loaded = [];
                }
                const diag = {
                    manager: manager === undefined ? 'undefined' : typeof manager,
                    presets: presets === undefined ? 'undefined' : typeof presets,
                    getter: typeof services.get,
                    keys: Object.keys(services).slice(0, 12),
                };
                try {
                    const initiator = services.agents?.currentInitiator?.();
                    if (initiator !== undefined && presets?.presetForSession !== undefined)
                        current = presets.presetForSession(initiator);
                }
                catch {
                    current = null;
                }
                let installed = [];
                try {
                    installed = [...(await installedIds())].sort();
                }
                catch {
                    installed = [];
                }
                return { loaded, current, canManage: manager !== undefined, installed, sessionPresetKnown: current !== null, diag };
            },
        };
        setBridge(bridge);
        services.effect(() => registerTools(tools, bridge));
        console.info('[' + PLUGIN + '] 已注册工具：' + TOOL_NAMES.join(' / '));
    });
    ctx.inject(['webServer'], (services) => {
        const webServer = services.webServer;
        if (webServer === undefined) {
            console.warn('[' + PLUGIN + '] webServer 未就位，HTTP 面未注册');
            return;
        }
        const origin = webServer.getOrigin
            ? String(webServer.getOrigin())
            : '';
        setRemoteOrigin(origin);
        services.effect(() => webServer.register({ kind: 'prefix', path: API_PREFIX, handler: createHandler(API_PREFIX) }));
        console.info('[' + PLUGIN + '] 已注册 ' + API_PREFIX);
    });
}
export { SUITE_NAMESPACE };

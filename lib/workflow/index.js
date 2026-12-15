/**
 * dsh-suite-workflow — Host 半
 *
 * 提供：workflow_design（只出草案）/ workflow_create（注册）/ workflow_list /
 * workflow_start / workflow_advance / workflow_abort / workflow_status，
 * 以及给看板和对话状态条用的 HTTP 面。
 *
 * 注册表与运行状态落在 $DSH_HOME/dsh-suite/workflow-state.json（原子写）。
 * 共享流程的注册会被协同层门禁拦下，owner 批准后重试同参数生效。
 */
import { PLUGIN, SUITE_NAMESPACE, TOOL_NAMES, apiPath } from './generated/namespace.js';
import { registerTools } from './host/tools.js';
import { createHandler } from './host/routes.js';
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
        registryRoot: z.string().default('').description('流程注册表目录；留空用 $DSH_HOME/dsh-suite').volatile(),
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
    const registryRoot = typeof config?.registryRoot === 'string' ? config.registryRoot.trim() : '';
    if (registryRoot !== '') {
        process.env['DSH_SUITE_WORKFLOW_ROOT'] = registryRoot;
        console.info('[' + PLUGIN + '] 注册表目录：' + registryRoot);
    }
    ctx.inject(['tools'], (services) => {
        const tools = services.tools;
        if (tools === undefined) {
            console.warn('[' + PLUGIN + '] tools 未就位，工作流工具未注册');
            return;
        }
        services.effect(() => registerTools(tools));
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

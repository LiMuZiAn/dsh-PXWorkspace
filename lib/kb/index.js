/**
 * dsh-suite-kb — Host 半
 *
 * 提供：知识库索引/咨询/入库工具（kb_index / kb_consult / kb_add）、
 * 结构设计与建库（kb_design / kb_create），以及给看板用的 HTTP 面。
 *
 * 库实体是磁盘上的 markdown 目录（人可读、可 git），配置落在
 * $DSH_HOME/dsh-suite/kb-config.json。共享库的写入受协同层门禁约束。
 */
import { PLUGIN, SUITE_NAMESPACE, TOOL_NAMES, apiPath } from './generated/namespace.js';
import { registerTools } from './host/tools.js';
import { createHandler } from './host/routes.js';
import { readConfig } from './host/kb.js';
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
        name: z.string().default('').description('知识库名称（留空则用磁盘配置）').volatile(),
        root: z.string().default('').description('库根绝对路径；留空则未绑定').volatile(),
        permissions: z.string().default('private').description('private / shared / readonly').volatile(),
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
    void seedFromConfig(config).catch((error) => {
        console.warn('[' + PLUGIN + '] 配置播种失败：' + (error instanceof Error ? error.message : String(error)));
    });
    ctx.inject(['tools'], (services) => {
        const tools = services.tools;
        if (tools === undefined) {
            console.warn('[' + PLUGIN + '] tools 未就位，知识库工具未注册');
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
/** 插件详情页的 Config 只在磁盘配置为空时参与播种，避免覆盖看板里改过的设置。 */
async function seedFromConfig(config) {
    const current = await readConfig(true);
    if (current.root !== '' || current.name !== '')
        return;
    const root = typeof config?.root === 'string' ? config.root.trim() : '';
    if (root === '')
        return;
    const { updateConfig } = await import('./host/service.js');
    await updateConfig({
        name: typeof config?.name === 'string' ? config.name : '',
        root,
        permissions: config?.permissions === 'shared' || config?.permissions === 'readonly'
            ? config.permissions
            : 'private',
    });
    console.info('[' + PLUGIN + '] 已从插件配置播种知识库：' + root);
}
export { SUITE_NAMESPACE };

import { setLocalOrigin } from './host/consumer.js';
import { createRuntime } from './host/server.js';
import { createHandler } from './host/routes.js';
import { registerTools } from './host/tools.js';
import { readState, updateState } from './host/store.js';
import { apiPath, PLUGIN } from './generated/namespace.js';
export const name = PLUGIN;
export const inject = [];
async function createConfig() {
    try {
        const mod = (await import('@deepseek-ai/schemastery'));
        const Schema = mod.Schema;
        if (Schema === undefined)
            return undefined;
        return Schema.object({
            hubName: { type: 'string', default: '' },
            port: { type: 'number', default: 0 },
            bind: { type: 'string', default: '' },
            autoStart: { type: 'boolean', default: true },
        });
    }
    catch (error) {
        console.warn('@deepseek-ai/schemastery 解析失败：插件详情页没有配置区（' + String(error.message) + '）');
        return undefined;
    }
}
export const Config = await createConfig();
const API_PREFIX = apiPath(PLUGIN).replace(/\/state$/, '');
export function apply(ctx, config) {
    const runtime = createRuntime();
    void (async () => {
        const state = await readState();
        let dirty = false;
        const wantName = typeof config['hubName'] === 'string' ? config['hubName'].trim() : '';
        if (wantName !== '' && state.hub.name === '我的共享枢纽') {
            state.hub.name = wantName;
            dirty = true;
        }
        if (typeof config['port'] === 'number' && config['port'] > 0 && state.hub.port === 4318) {
            state.hub.port = config['port'];
            dirty = true;
        }
        const wantBind = typeof config['bind'] === 'string' ? config['bind'].trim() : '';
        if (wantBind !== '' && state.hub.bind === '127.0.0.1') {
            state.hub.bind = wantBind;
            dirty = true;
        }
        if (dirty)
            await updateState(() => undefined);
        if (state.hub.enabled && config['autoStart'] !== false) {
            try {
                const started = await runtime.start();
                console.log('[dsh-suite-hub] 监听 ' + started.bind + ':' + String(started.port));
            }
            catch (error) {
                console.warn('[dsh-suite-hub] 启动监听失败：' + String(error.message));
            }
        }
    })().catch((error) => {
        console.warn('[dsh-suite-hub] 初始化失败：' + String(error.message));
    });
    ctx.inject(['webServer'], (services) => {
        const webServer = services.webServer;
        try {
            const origin = typeof webServer?.getOrigin === 'function' ? webServer.getOrigin() : '';
            if (typeof origin === 'string' && origin !== '')
                setLocalOrigin(origin);
        }
        catch {
            /* 拿不到就退回 DSH_WEB_URL */
        }
        if (webServer === undefined) {
            console.warn('[dsh-suite-hub] webServer 未就位，面板接口未注册');
            return;
        }
        services.effect(() => webServer.register({ kind: 'prefix', path: API_PREFIX, handler: createHandler(API_PREFIX, runtime) }));
    });
    ctx.inject(['tools'], (services) => {
        const tools = services.tools;
        if (tools === undefined) {
            console.warn('[dsh-suite-hub] tools 未就位，共享枢纽工具未注册');
            return;
        }
        services.effect(() => {
            const disposers = registerTools(tools, runtime, API_PREFIX);
            return () => {
                for (const dispose of disposers)
                    dispose();
            };
        });
    });
    ctx.effect(() => () => {
        void runtime.stop();
    });
}
export default { name, inject, Config, apply };

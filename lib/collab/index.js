/**
 * dsh-suite-collab — Host 半（权限门禁 + 审批流）
 *
 * 三块职责：
 *   1. 门禁：在工具分发层注册 ToolGuard，按「角色 × 目标范围 × 动作」判定，越权写直接拒绝
 *   2. 审批：共享资产创建被拦下时自动登记「待审批草稿」，所有者批准后同一调用重试即放行
 *   3. 观测：/api/dsh-suite-collab/* 给浏览器半的审批看板读写
 */
import { PLUGIN, SUITE_NAMESPACE, apiPath } from './generated/namespace.js';
import { evaluate, signatureOf } from './host/policy.js';
import { REMOTE_GATED_TOOLS, lookupRemote, remoteConsumer, remoteGateActive, requestRemote, toolLabel } from './host/remote.js';
import { readCached, readState } from './host/store.js';
import { configure, recordDenial, requestApproval } from './host/service.js';
import { createHandler } from './host/routes.js';
import { registerTools } from './host/tools.js';
export const name = PLUGIN;
/** 硬依赖留空；用 apply 内的 ctx.inject 软注入，某个服务缺席时只丢对应能力，不拖垮 entry。 */
export const inject = [];
export const Config = await createConfig();
async function createConfig() {
    const z = await loadSchemastery();
    if (z === undefined) {
        console.warn('[' + PLUGIN + '] @deepseek-ai/schemastery 解析失败：插件详情页没有配置区');
        return undefined;
    }
    return z.object({
        memberName: z.string().default('').description('本机成员署名，写共享层时使用').volatile(),
        memberRole: z.string().default('').description('owner=工作区所有者 / member=共享成员；留空则门禁不生效').volatile(),
        workspaceScope: z.string().default('').description('本工作区可写范围；多个用换行或逗号分隔').volatile(),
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
    const settings = { ...config };
    // 先热缓存，再注册任何依赖角色的东西：guard 是同步的，缓存没就绪时它会误判成「未配置」。
    void seedFromConfig(settings).catch((error) => {
        console.warn('[dsh-suite-collab] 初始化状态失败：' + String(error));
    });
    ctx.inject(['tools'], (services) => {
        const tools = services.tools;
        if (tools === undefined) {
            console.warn('[' + PLUGIN + '] tools 未就位，越权拦截与协同工具均未注册');
            return;
        }
        services.effect(() => tools.guard((exec) => {
            const state = readCached();
            const verdict = evaluate(exec, state);
            if (verdict.allow)
                return undefined;
            const sessionId = exec.agent?.id ?? '';
            // 拒绝是同步的，登记是异步的：先拒绝，再补写审批单/日志（写失败不影响这次拒绝）。
            if (verdict.draft !== undefined) {
                const draft = verdict.draft;
                void requestApproval({
                    kind: draft.kind,
                    title: draft.title,
                    detail: draft.detail,
                    signature: draft.signature,
                    requester: { member: state.identity.member, sessionId },
                }).catch((error) => console.warn('[' + PLUGIN + '] 登记待审批草稿失败：' + String(error)));
            }
            void recordDenial({ tool: exec.name, code: verdict.code, reason: verdict.reason ?? '', sessionId });
            return verdict.reason ?? '该调用被协同层门禁拒绝';
        }));
        // 跨机审批：配对到主机的机器上，新建/修改智能体·工作流·知识库要先拿到主机批准。
        // 这条走异步事件而不是同步 guard——要发 HTTP，同步守卫做不到。
        services.effect(() => ctx.on('tools/pre-execute', async (exec, next) => {
            const name = typeof exec?.name === 'string' ? exec.name : '';
            if (!REMOTE_GATED_TOOLS.has(name))
                return next();
            const state = readCached();
            if (!remoteGateActive(state.identity.role))
                return next();
            const consumer = remoteConsumer();
            if (consumer === undefined)
                return next();
            const signature = signatureOf(name, exec.arguments);
            try {
                const lookup = await lookupRemote(name, signature);
                if (lookup.status === 'approved')
                    return next();
                if (lookup.unreachable === true) {
                    console.warn('[' + PLUGIN + '] 连不上主机 ' + consumer.url + '，这次放行：' + String(lookup.message));
                    return next();
                }
                if (lookup.status === 'pending') {
                    return {
                        kind: 'deny',
                        reason: '这次「' + toolLabel(name) + '」已经提交到主机审批（' + String(lookup.id ?? '待处理') + '），主机还没批。' +
                            '批准后用完全相同的参数重试就会放行；改参数等于重新申请。',
                    };
                }
                if (lookup.status === 'rejected') {
                    return {
                        kind: 'deny',
                        reason: '主机驳回了这次「' + toolLabel(name) + '」（' + String(lookup.id ?? '') + '）。要改方案，或用完全相同的参数重新申请。',
                    };
                }
                const created = await requestRemote({
                    tool: name,
                    signature,
                    detail: exec.arguments ?? null,
                    member: state.identity.member === '' ? '本机成员' : state.identity.member,
                });
                if (!created.ok) {
                    return { kind: 'deny', reason: '提交远程审批失败：' + created.message };
                }
                return {
                    kind: 'deny',
                    reason: '已把「' + toolLabel(name) + '」提交到主机审批（' + String(created.id ?? created.approvalId ?? '') + '）。' +
                        '等主机批准后，用完全相同的参数重试即放行。',
                };
            }
            catch (error) {
                console.warn('[' + PLUGIN + '] 远程审批检查异常，这次放行：' + String(error));
                return next();
            }
        }));
        services.effect(() => registerTools(tools));
        console.info('[' + PLUGIN + '] 门禁与 5 个协同工具已注册');
    });
    ctx.inject(['webServer'], (services) => {
        const webServer = services.webServer;
        if (webServer === undefined) {
            console.warn('[' + PLUGIN + '] webServer 未就位，审批看板接口未注册');
            return;
        }
        services.effect(() => webServer.register({
            kind: 'prefix',
            path: API_PREFIX,
            handler: createHandler(API_PREFIX),
        }));
        console.info('[' + PLUGIN + '] 已注册 ' + API_PREFIX + '/*');
    });
}
/** 插件配置只做「首次播种」：用户已经在面板里改过的值不会被配置覆盖。 */
async function seedFromConfig(settings) {
    const state = await readState();
    const role = typeof settings['memberRole'] === 'string' ? settings['memberRole'].trim() : '';
    const member = typeof settings['memberName'] === 'string' ? settings['memberName'].trim() : '';
    const scope = typeof settings['workspaceScope'] === 'string' ? settings['workspaceScope'].trim() : '';
    const untouched = state.identity.role === '' && state.identity.member === '' && state.scope.roots.length === 0;
    if (!untouched)
        return;
    if (role === '' && member === '' && scope === '') {
        console.info('[' + PLUGIN + '] 角色未配置：门禁不生效，等待在审批看板里确认身份');
        return;
    }
    await configure({ role: role === '' ? undefined : role, member: member === '' ? undefined : member, roots: scope === '' ? undefined : scope });
    console.info('[' + PLUGIN + '] 已从插件配置播种身份：' + (role || member || scope));
}
export { SUITE_NAMESPACE };

/**
 * 本套件用到的 DSH 服务面（最小声明）。
 *
 * 为什么不直接 import cordis 类型：插件的内联包目录里没有 cordis 依赖，
 * 静态 import 解析不到会让整个 Host entry 加载失败。这里只声明用到的方法，
 * 真实签名以本机 `cordis_inspect_query` 的 Service 契约与 cordis 包为准。
 */
export type Disposer = () => void;
/** 工具调用的执行快照（Host 侧 ToolExecution 的最小子集）。 */
export interface ToolExecution {
    name: string;
    arguments?: unknown;
    agent?: {
        id: string;
    };
    signal?: AbortSignal;
}
export interface ToolOutputDefinition {
    schema: Record<string, unknown>;
    render(args: unknown, value: any): Array<{
        type: 'text';
        text: string;
    }>;
}
export interface ToolDefinition {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    output: ToolOutputDefinition;
    execute(args: any, exec?: any): Promise<unknown>;
}
export interface ToolsService {
    /** 工具分发层拦截：返回字符串 = 拒绝并回给模型的原因；返回 undefined = 放行。 */
    guard(check: (exec: ToolExecution) => string | undefined): Disposer;
    register(definition: ToolDefinition): Disposer;
}
/** Node 的 IncomingMessage / ServerResponse 最小子集（避免静态依赖 @types/node）。 */
export interface HttpRequest {
    method?: string;
    url?: string;
    on(event: 'data', listener: (chunk: unknown) => void): void;
    on(event: 'end', listener: () => void): void;
    on(event: 'error', listener: (error: unknown) => void): void;
    destroy(): void;
}
export interface HttpResponse {
    writeHead(status: number, headers?: Record<string, string>): void;
    end(body?: string): void;
}
export interface WebRoute {
    kind: 'exact' | 'prefix';
    path: string;
    handler(req: HttpRequest, res: HttpResponse): void | Promise<void>;
}
export interface WebServerService {
    register(route: WebRoute): Disposer;
}
/** ctx.inject(keys, cb) 的第二个参数：命中的服务 + effect 注册器。 */
export interface Services {
    effect(setup: () => Disposer | void): Disposer;
    readonly tools?: ToolsService;
    readonly webServer?: WebServerService;
}
/** tools/pre-execute（waterfall）的裁决结果：缺省 next() 表示交棒给后面的守卫。 */
export type PreToolDecision = {
    kind: 'allow';
} | {
    kind: 'deny';
    reason: string;
};
export interface DshContext {
    inject(keys: string[], setup: (services: Services) => void): void;
    effect(setup: () => Disposer | void): Disposer;
    /** 事件必须挂在这里，不能用 ctx.effect 包（它是事件监听，不是一个 disposer）。 */
    on(event: 'tools/pre-execute', listener: (exec: ToolExecution, next: () => Promise<PreToolDecision>) => Promise<PreToolDecision>): Disposer;
}
export interface PluginConfig {
    [key: string]: unknown;
}

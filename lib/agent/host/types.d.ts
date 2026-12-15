/**
 * 本套件用到的 DSH 服务面（最小声明）。
 *
 * 为什么不直接 import cordis 类型：插件的内联包目录里没有 cordis 依赖，
 * 静态 import 解析不到会让整个 Host entry 加载失败。这里只声明用到的方法，
 * 真实签名以本机 `cordis_inspect_query` 的 Service 契约与 cordis 包为准。
 */
export type Disposer = () => void;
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
    guard(check: (exec: ToolExecution) => string | undefined): Disposer;
    register(definition: ToolDefinition): Disposer;
}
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
export interface PluginManagerService {
    installBundle(spec: string): Promise<unknown>;
    removeBundle(name: string): Promise<unknown>;
    setBundleEnabled?(name: string, enabled: boolean): Promise<unknown>;
}
export interface AgentPresetEntry {
    id?: string;
    name?: string;
}
export interface AgentPresetsService {
    list(): Promise<AgentPresetEntry[]>;
    presetForSession?(session: unknown): string | null;
}
export interface Services {
    effect(setup: () => Disposer | void): Disposer;
    readonly tools?: ToolsService;
    readonly webServer?: WebServerService;
    readonly pluginManager?: PluginManagerService;
    readonly agentPresets?: AgentPresetsService;
}
export interface DshContext {
    inject(keys: string[], setup: (services: Services) => void): void;
    effect(setup: () => Disposer | void): Disposer;
}
export interface PluginConfig {
    [key: string]: unknown;
}

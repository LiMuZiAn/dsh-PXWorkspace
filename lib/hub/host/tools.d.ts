import type { ToolsService } from './types.js';
import type { HubRuntime } from './server.js';
export declare function registerTools(tools: ToolsService, runtime: HubRuntime, apiPrefix: string): Array<() => void>;

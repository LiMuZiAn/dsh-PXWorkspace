import type { HttpRequest, HttpResponse } from './types.js';
import type { HubRuntime } from './server.js';
export declare function snapshot(runtime: HubRuntime): Promise<Record<string, unknown>>;
export declare function createHandler(prefix: string, runtime: HubRuntime): (req: HttpRequest, res: HttpResponse) => Promise<void>;

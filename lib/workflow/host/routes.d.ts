import type { HttpRequest, HttpResponse } from './types.js';
export declare function createHandler(prefix: string): (req: HttpRequest, res: HttpResponse) => Promise<void>;

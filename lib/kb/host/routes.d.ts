/**
 * HTTP 面：知识库面板用。一条 prefix 路由（/api/dsh-suite-kb）+ 子路径分发。
 */ import type { HttpRequest, HttpResponse } from './types.js';
export declare function createHandler(prefix: string): (req: HttpRequest, res: HttpResponse) => Promise<void>;

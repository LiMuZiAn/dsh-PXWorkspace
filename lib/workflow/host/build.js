/**
 * 构建指纹：宿主里跑的这份代码，和磁盘上现在这份，是不是同一份。
 *
 * 为什么需要：宿主对同一个 (kind:'prefix', path) 的重复注册会拒绝，旧 handler 继续服务；
 * 插件「关再开」也不保证换掉所有已注册的 handler。结果就是——你改了代码、rebuild 了，
 * 面板和接口却还是旧的，而且没有任何提示。这里把「载入时的落盘时间」留住，
 * 每次请求再 stat 一次，就能明确告诉界面「宿主里跑的是旧代码，重载插件后生效」。
 */
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const SELF = fileURLToPath(import.meta.url);
function stamp() {
    try {
        return new Date(statSync(SELF).mtimeMs).toISOString();
    }
    catch {
        return '';
    }
}
const LOADED = stamp();
export function buildStatus() {
    const onDisk = stamp();
    return { loaded: LOADED, onDisk, stale: LOADED !== '' && onDisk !== '' && onDisk !== LOADED };
}

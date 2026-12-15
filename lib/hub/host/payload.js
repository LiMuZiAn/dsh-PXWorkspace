/**
 * 插件下发：主机把编译后的五个包摊在 $DSH_HOME/dsh-suite/plugin-payload/，
 * 同事端按清单逐个文件拉取、写回本机插件目录，实现「不重装，只更新」。
 *
 * 不打包成 zip 的原因：Node 没有内置 zip 写入；按文件还能做逐文件失败汇报，
 * 某个 js 被占用时只是这一条失败，其余照常更新。
 */
import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const ALLOWED = /^dsh-suite-(collab|kb|workflow|agent|hub)$/;
export function homeDir() {
    return process.env['DSH_HOME'] ?? join(homedir(), '.dsh');
}
export function payloadRoot() {
    return join(homeDir(), 'dsh-suite', 'plugin-payload');
}
/** 本插件的安装根（.../node_modules/dsh-suite-hub）。 */
export function selfPackageRoot() {
    return join(dirname(fileURLToPath(import.meta.url)), '..', '..');
}
export async function readPayloadManifest() {
    try {
        const raw = await readFile(join(payloadRoot(), 'payload.json'), 'utf8');
        const parsed = JSON.parse(raw);
        if (typeof parsed?.version !== 'string' || !Array.isArray(parsed?.files))
            return undefined;
        return parsed;
    }
    catch {
        return undefined;
    }
}
export async function readPayloadFile(pkg, rel) {
    if (!ALLOWED.test(pkg))
        return { ok: false, message: '未知的包名：' + pkg };
    const safe = normalize(rel).replace(/\\/g, '/');
    if (safe.startsWith('..') || safe.startsWith('/') || safe.includes('../')) {
        return { ok: false, message: '非法路径：' + rel };
    }
    try {
        const full = join(payloadRoot(), pkg, safe);
        const info = await stat(full);
        if (!info.isFile())
            return { ok: false, message: '不是文件：' + rel };
        return { ok: true, body: await readFile(full) };
    }
    catch {
        return { ok: false, message: '下发目录里没有这个文件：' + pkg + '/' + rel };
    }
}

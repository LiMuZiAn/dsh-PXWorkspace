/**
 * 资产脱敏：把「提供方这台机器」的绝对路径换成占位符。
 *
 * 为什么需要：知识库条目的正文、工作流的阶段详情、预设的提示词里，
 * 都可能写着 `C:\Users\LiAn\...`、`D:\UnityREG\虚拟仿真开发\知识库` 这类本机路径。
 * 这些内容会原样发给局域网里的同事——路径本身不敏感，但会把
 * 「谁的机器、什么目录结构」暴露出去，而且同事照着这个路径找不到东西。
 *
 * 这里只做一件事：把已知的本机路径前缀替换成 `<producer-home>` / `<producer-kb>` 之类的占位符，
 * 同事看到的是「这是提供方机器上的路径」，而不是一条会误导人的死链。
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
export const HOME_MARK = '<producer-home>';
export const KB_MARK = '<producer-kb>';
export const ROOT_MARK = '<producer-path>';
function homeDir() {
    const raw = process.env['DSH_HOME'];
    return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : join(homedir(), '.dsh');
}
/** 需要被替换的前缀，长的放前面（否则 `C:\Users\LiAn` 会先吃掉 `C:\Users\LiAn\.dsh`）。 */
function prefixes() {
    const list = [];
    const kb = process.env['DSH_SUITE_HUB_KB'];
    if (typeof kb === 'string' && kb.trim() !== '')
        list.push({ from: kb.trim(), to: KB_MARK });
    list.push({ from: homeDir(), to: HOME_MARK });
    list.push({ from: homedir(), to: HOME_MARK });
    const profile = process.env['DSH_PROFILE_DIR'];
    if (typeof profile === 'string' && profile.trim() !== '')
        list.push({ from: profile.trim(), to: ROOT_MARK });
    return list.sort((a, b) => b.from.length - a.from.length);
}
function escape(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
let pattern;
let patternKey = '';
function regex() {
    const key = prefixes().map((item) => item.from).join('\u0000');
    if (pattern !== undefined && patternKey === key)
        return pattern;
    const parts = prefixes().map((item) => escape(item.from).replace(/\\\\/g, '[\\\\/]'));
    // 路径后面紧跟的名字保留下来（方便同事看懂这是「哪个文件」），只替换前缀。
    pattern = new RegExp('(?:' + parts.join('|') + ')(?=[\\\\/]|$)', 'gi');
    patternKey = key;
    return pattern;
}
export function redactText(text) {
    if (text === '')
        return text;
    let out = text;
    for (const item of prefixes()) {
        if (item.from === '')
            continue;
        const literal = new RegExp(escape(item.from).replace(/\\\\/g, '[\\\\/]'), 'gi');
        out = out.replace(literal, item.to);
    }
    return out;
}
export function redactDeep(value, depth = 0) {
    if (depth > 8)
        return value;
    if (typeof value === 'string')
        return redactText(value);
    if (Array.isArray(value))
        return value.map((item) => redactDeep(item, depth + 1));
    if (value !== null && typeof value === 'object') {
        const out = {};
        for (const [key, inner] of Object.entries(value))
            out[key] = redactDeep(inner, depth + 1);
        return out;
    }
    return value;
}
/** 有没有真的替换过（用来在响应里标 `redacted`）。 */
export function containsLocalPath(value, depth = 0) {
    if (depth > 8)
        return false;
    if (typeof value === 'string') {
        const before = value;
        if (redactText(before) !== before)
            return true;
        return value.length > 0 && regex().test(value);
    }
    if (Array.isArray(value))
        return value.some((item) => containsLocalPath(item, depth + 1));
    if (value !== null && typeof value === 'object') {
        return Object.values(value).some((inner) => containsLocalPath(inner, depth + 1));
    }
    return false;
}

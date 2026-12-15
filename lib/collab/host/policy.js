/**
 * 权限门禁的判定核心（纯函数，便于单测与复述）。
 *
 * 输入：一次待执行的工具调用 + 当前协同状态；输出：放行，或一句拒绝原因。
 * Cordis 的工具门禁是「同步、单调拒绝」的 —— `guard(fn)` 里 `fn` 返回字符串即拒绝，
 * 返回 undefined 即放行，且没有任何回调能事后翻案。所以判定必须只依赖同步可得的信息：
 * 工具名 + 参数 + 已缓存的协同状态。异步的登记（写审批单/写拒绝日志）在拒绝之后补做。
 */
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
/** 写类工具：参数里带目标路径，必须落在授权范围内。 */
export const WRITE_TOOLS = new Set([
    'write',
    'edit',
    'ops_write_file',
    'ops_edit_file',
    'ops_remove',
    'ops_move',
    'ops_copy',
    'ops_replace',
    'apply_patch',
]);
/** 自由命令类工具：命令文本里若出现授权范围外的绝对路径，一并拒绝。 */
export const FREE_FORM_TOOLS = new Set(['bash', 'ops_bash', 'run_code']);
/** 自由命令里允许的只读/无副作用形式：含这些且没有绝对路径时可放行。 */
const ABSOLUTE_PATH = /(?:^|[\s"'=(])(?:[A-Za-z]:[\\/][^\s"';|&)]*|\/(?:c|d|e|f)\/M?[^\s"';|&)]*)/g;
/**
 * 共享资产创建：共享成员只能先建「待审批草稿」。
 * 名字必须跟各插件实际注册的一致——`agent_create` 是宿主内置工具，我们自己的是 `suite_agent_create`。
 */
export const SHARED_CREATE_TOOLS = new Set(['kb_create', 'workflow_create', 'suite_agent_create', 'agent_create']);
/** 改知识库内容的工具：库被标成 shared 时，这些都要走审批。 */
export const KB_WRITE_TOOLS = new Set([
    'kb_add',
    'kb_update',
    'kb_archive',
    'kb_restore',
    'kb_delete',
    'kb_import',
    'kb_rename_category',
]);
/**
 * 设计阶段工具：只出草案、不写盘，所以带共享标记也不拦。
 * 拦在这里没有意义（草稿不落盘），真正的关口是紧随其后的 create。
 */
export const DESIGN_ONLY_TOOLS = new Set(['kb_design', 'workflow_design', 'suite_agent_design']);
/**
 * 智能体预设的「改写」类工具：目标预设已经是共享资产时，改/删/复制/导入/排序同样要走审批。
 * 只写操作在名单里；只读（list/status/versions/history/catalog/check/preview/lint）不在。
 */
export const AGENT_WRITE_TOOLS = new Set([
    'suite_agent_update',
    'suite_agent_remove',
    'suite_agent_remove_many',
    'suite_agent_clone',
    'suite_agent_import',
    'suite_agent_reorder',
    'suite_agent_install',
    'suite_agent_uninstall',
]);
/**
 * 共享预设清单：由 plugin-agent 每次写盘时顺手导出到 agent-shared-ids.json。
 * 走文件而不是跨包 import —— profile 里各插件是独立目录，跨包 import 会 MODULE_NOT_FOUND。
 */
let sharedIdsCache = { at: 0, ids: new Set(), path: '' };
function agentSharedIds() {
    // 与 plugin-agent 的 store.ts 同一套目录规则：优先 DSH_HOME，回退 ~/.dsh
    const home = process.env['DSH_HOME'] && process.env['DSH_HOME'] !== '' ? process.env['DSH_HOME'] : join(homedir(), '.dsh');
    const path = join(home, 'dsh-suite', 'agent-shared-ids.json');
    try {
        const stat = statSync(path);
        if (sharedIdsCache.path === path && stat.mtimeMs <= sharedIdsCache.at)
            return sharedIdsCache.ids;
        const parsed = JSON.parse(readFileSync(path, 'utf8'));
        const list = parsed !== null && typeof parsed === 'object' ? parsed.ids : undefined;
        const ids = new Set(Array.isArray(list) ? list.filter((item) => typeof item === 'string') : []);
        sharedIdsCache = { at: stat.mtimeMs, ids, path };
        return ids;
    }
    catch {
        sharedIdsCache = { at: Date.now(), ids: new Set(), path };
        return sharedIdsCache.ids;
    }
}
let kbScopeCache = { at: 0, path: '', permissions: '', root: '' };
/**
 * 知识库库的权限标记（kb-config.json 的 permissions）。
 * 只有 'shared' 才需要审批；readonly 由 kb 自己拒绝写，private 是本地库。
 */
function kbScope() {
    const home = process.env['DSH_HOME'] && process.env['DSH_HOME'] !== '' ? process.env['DSH_HOME'] : join(homedir(), '.dsh');
    const path = join(home, 'dsh-suite', 'kb-config.json');
    try {
        const stat = statSync(path);
        // mtime 精度可能到秒：同一秒内从 shared 改回 private 会读到旧值，所以连 size 一起当指纹。
        const stamp = stat.mtimeMs + stat.size;
        if (kbScopeCache.path === path && kbScopeCache.at === stamp)
            return kbScopeCache;
        const parsed = JSON.parse(readFileSync(path, 'utf8'));
        const record = parsed !== null && typeof parsed === 'object' ? parsed : {};
        const permissions = typeof record['permissions'] === 'string' ? record['permissions'].trim().toLowerCase() : '';
        const root = typeof record['root'] === 'string' ? record['root'] : '';
        kbScopeCache = { at: stamp, path, permissions, root };
        return kbScopeCache;
    }
    catch {
        kbScopeCache = { at: Date.now(), path, permissions: '', root: '' };
        return kbScopeCache;
    }
}
/** 从工具参数里捞「这次要动的预设 id」。 */
function agentTargets(args) {
    const out = [];
    const push = (value) => {
        if (typeof value === 'string' && value.trim() !== '')
            out.push(value.trim());
        else if (Array.isArray(value))
            for (const item of value)
                push(item);
    };
    if (args !== null && typeof args === 'object') {
        const record = args;
        push(record['id']);
        push(record['ids']);
        push(record['keys']);
        push(record['from']);
        push(record['to']);
        const presets = record['presets'];
        if (Array.isArray(presets)) {
            for (const item of presets) {
                if (item !== null && typeof item === 'object')
                    push(item['id']);
            }
        }
        const payload = record['payload'];
        if (payload !== undefined)
            push(agentTargets(payload));
    }
    return out;
}
/** 显式的范围字段名：这些键上出现 shared/team/public 之类的值就算共享资产。 */
const SHARED_SCOPE_KEYS = ['scope', 'permissions', 'visibility', 'sharing', 'audience'];
const SHARED_SCOPE_VALUE = /^(shared|team|public|global|共享|团队|全局)$/i;
/** 所有者保留操作：审批请求、中断回合、删除/发布共享资源。 */
export const OWNER_RESERVED_TOOLS = new Set([
    'interrupt_agent',
    'plugin_manager',
    'suite_collab_decide',
    'suite_collab_clear_approvals',
    'suite_collab_configure',
]);
const SHARED_MARK = /^(global|shared|team|public|共享|团队|全局)$/i;
const PATH_KEYS = ['path', 'file_path', 'filePath', 'target', 'destination', 'dest', 'source', 'from', 'to'];
const PATH_LIST_KEYS = ['paths', 'files', 'targets', 'sources'];
export function normalizeRole(raw) {
    const value = raw.trim().toLowerCase();
    if (value === 'owner' || value === '所有者' || value === '工作区所有者')
        return 'owner';
    if (value === 'member' || value === '共享成员' || value === '成员')
        return 'member';
    return 'unconfigured';
}
function normalizePath(value) {
    const normalized = resolve(value).replace(/\\/g, '/').replace(/\/+$/, '');
    return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}
export /**
 * 自由命令的静态加固规则：
 *  - 只写盘符（cd D:）等于切到另一个盘，不做路径匹配就绕过了绝对路径检查；
 *  - ~ / $HOME / %USERPROFILE% 展开后一定在授权范围外；
 *  - -EncodedCommand / -enc 把命令内容藏成 base64，路径完全不可见；
 *  - 带 .. 的相对路径配重定向/删除/移动，可能爬出授权目录。
 */ function freeFormHardening(command, roots) {
    const text = command.trim();
    if (text === '')
        return undefined;
    const insideText = roots.length > 0 ? roots.join('、') : '（未配置）';
    const reject = (code, detail) => ({
        allow: false,
        code,
        reason: detail + '授权范围当前为：' + insideText + '。请改成带 path 的文件工具，或把操作限制在授权范围内的绝对路径上。',
    });
    // 只拦 PowerShell 的编码命令参数（-ec / -enc / -EncodedCommand）。
    // 早先连单独的 e 参数也算，导致 node 的求值参数、echo "-e" 被误判，
    // 连改代码的 shell 都被自己的门禁挡回去。
    if (/\B-{1,2}(?:ec|enc|encodedcommand)\b/i.test(text)) {
        return reject('free-form-encoded', '共享成员不能用 base64/编码命令（-EncodedCommand / -enc）：路径不可见，无法判断是否越界。');
    }
    if (/(?:^|[\s;&|("\'])(?:cd|pushd|set-location|sl)\s+[a-z]:\s*(?:$|[;&|)])/im.test(text)) {
        return reject('free-form-drive-switch', '共享成员不能只写盘符切换目录（如 cd D:），这会绕过授权范围判断。');
    }
    if (/(?:^|[^a-z0-9_])(?:~\/|~\\|\$env:userprofile|\$home\b|%userprofile%|%homedrive%|%homepath%)/i.test(text)) {
        return reject('free-form-home', '共享成员不能用 ~ / $HOME / %USERPROFILE% 这类家目录展开：展开后一定在授权范围外。');
    }
    // 变量拼接：写操作的目标/重定向目标是变量（$X、${X}、%X%）时，静态扫描看不到真实路径。
    const writeToVariable = /(?:>>?\s*\$|>>?\s*"\$|>>?\s*%|\b(?:tee|cp|copy|mv|move|install|ln|touch|mkdir|rm|del)\b[^;&|]*\s(?:\$\{?\w|%\w+%|"\$))/i.test(text) ||
        /(?:>>?\s*\S*\$\{)/i.test(text);
    if (writeToVariable) {
        return reject('free-form-dynamic-target', '共享成员不能把写操作的目标拼成变量（如 > $OUT、cp a $DEST）：变量展开后看不到真实路径，没法判断是否越界。');
    }
    // UNC 路径（\\server\share / //server/share）指向网络位置，静态判断不出归属。
    if (/(?:^|[\s"'`=(])(?:\\\\[^\s"'`]+|\/\/[^\s"'`]+)/.test(text)) {
        return reject('free-form-unc', '共享成员不能用 UNC 网络路径（\\\\server\\share）：那不在本机授权范围内，也无从校验权限。');
    }
    // 把命令内容再拼一层（iex / Invoke-Expression / ScriptBlock::Create）等于绕过静态扫描。
    if (/\b(?:iex|invoke-expression)\b|\[scriptblock\]\s*::\s*create/i.test(text)) {
        return reject('free-form-invoke', '共享成员不能动态执行拼接出来的命令（iex / Invoke-Expression / ScriptBlock::Create）。');
    }
    // 下载器把内容写到磁盘：-o / -O / -OutFile / Start-BitsTransfer。
    if (/\b(?:curl|wget|iwr|invoke-webrequest|start-bitstransfer)\b[^;&|]*(?:\s-o\s|\s--output\s|\s-O\s|\s-outfile\s)/i.test(text)) {
        return reject('free-form-download', '共享成员不能用下载器往磁盘写文件（curl -o / wget -O / -OutFile）：目标路径可以是外挂配置里的任意位置。');
    }
    // 工作目录本身当路径用（%CD% / $PWD / $OLDPWD）：展开后看不到真实位置。
    if (/(?:^|[\s"'=(])(?:%cd%|\$pwd\b|\$\{pwd\}|\$oldpwd\b|\$\{oldpwd\})/i.test(text)) {
        return reject('free-form-cwd', '共享成员不能把当前目录当路径用（%CD% / $PWD）：展开后看不到真实位置。');
    }
    // 软链接 / 目录映射可以把授权范围外的目录挂进来。
    if (/\b(?:subst|mklink)\b|new-item[^;&|]*-itemtype\s+(?:symboliclink|junction|hardlink)/i.test(text)) {
        return reject('free-form-link', '共享成员不能建软链接/目录映射（subst / mklink / New-Item -ItemType SymbolicLink）：那等于把范围外的目录挂进授权区。');
    }
    const writes = /(?:>>?\s*\S|\btee\b|\bmkdir\b|\brmdir\b|\brm\b|\bdel\b|\bmv\b|\bcp\b|\bcopy\b|\bmove\b|\btruncate\b)/i.test(text);
    if (writes && /(?:^|[\s"'`=(]).\.(?:[\\/]|$)/.test(text)) {
        return reject('free-form-traversal', '共享成员不能在自由命令里用 .. 相对路径做写操作：拼接后可能爬出授权目录。');
    }
    return undefined;
}
function inScope(target, roots) {
    if (roots.length === 0)
        return false;
    const path = normalizePath(target);
    return roots.some((root) => {
        if (root.trim() === '')
            return false;
        const base = normalizePath(root);
        return path === base || path.startsWith(base + '/');
    });
}
/** 从工具参数里尽量捞出「要写到哪里」。捞不到就不是路径型写操作。 */
export function extractPaths(args) {
    if (args === null || typeof args !== 'object')
        return [];
    const record = args;
    const found = [];
    for (const key of PATH_KEYS) {
        const value = record[key];
        if (typeof value === 'string' && value.trim() !== '')
            found.push(value);
    }
    for (const key of PATH_LIST_KEYS) {
        const value = record[key];
        if (!Array.isArray(value))
            continue;
        for (const item of value) {
            if (typeof item === 'string' && item.trim() !== '')
                found.push(item);
            else if (item !== null && typeof item === 'object') {
                const entry = item;
                for (const pathKey of ['path', 'file_path', 'filePath']) {
                    const inner = entry[pathKey];
                    if (typeof inner === 'string' && inner.trim() !== '')
                        found.push(inner);
                }
            }
        }
    }
    return Array.from(new Set(found));
}
/** 收集参数里所有字符串（含嵌套），用于扫描命令文本。 */
function collectStrings(value, depth = 0, out = []) {
    if (depth > 4 || value === null)
        return out;
    if (typeof value === 'string') {
        out.push(value);
        return out;
    }
    if (Array.isArray(value)) {
        for (const item of value)
            collectStrings(item, depth + 1, out);
        return out;
    }
    if (typeof value === 'object') {
        for (const item of Object.values(value))
            collectStrings(item, depth + 1, out);
    }
    return out;
}
/** 命令文本里出现的绝对路径（Windows 盘符与 MSYS /c/ 形式）。 */
export function extractCommandPaths(args) {
    const found = [];
    for (const text of collectStrings(args)) {
        ABSOLUTE_PATH.lastIndex = 0;
        let hit = ABSOLUTE_PATH.exec(text);
        while (hit !== null) {
            const raw = (hit[0] ?? '').trim().replace(/^["'=(]+/, '');
            const cleaned = raw.replace(/[),.;]+$/, '');
            if (cleaned !== '')
                found.push(cleaned);
            hit = ABSOLUTE_PATH.exec(text);
        }
    }
    return Array.from(new Set(found));
}
/** plugin_manager 的只读动作（列出/查询）对共享成员放行。 */
export function isReadOnlyPluginAction(args) {
    if (args === null || typeof args !== 'object')
        return false;
    const action = args.action;
    return typeof action === 'string' && /^(list|get|show|inspect)/i.test(action);
}
/** 共享范围标记：出现在任意一层参数值里（字符串或数组元素）就算。 */ export function findSharedMark(args) {
    const seen = new Set();
    function walk(value, depth) {
        if (depth > 3 || value === null || typeof value !== 'object')
            return undefined;
        if (seen.has(value))
            return undefined;
        seen.add(value);
        for (const [key, inner] of Object.entries(value)) {
            // 显式范围字段优先：`scope: 'team-kb'` 这类带前缀的值也算共享。
            if (SHARED_SCOPE_KEYS.includes(key) && typeof inner === 'string' && SHARED_SCOPE_VALUE.test(inner.trim())) {
                return inner;
            }
            if (typeof inner === 'string' && SHARED_MARK.test(inner.trim()))
                return inner;
            if (Array.isArray(inner)) {
                for (const item of inner) {
                    if (typeof item === 'string' && SHARED_MARK.test(item.trim()))
                        return item;
                }
            }
            const nested = walk(inner, depth + 1);
            if (nested !== undefined)
                return nested;
        }
        return undefined;
    }
    return walk(args, 0);
}
export function sharedGate(tool, args, mark, state) {
    const signature = signatureOf(tool, args);
    if (state.approvals.some((item) => item.signature === signature && item.status === 'approved')) {
        return { allow: true, code: 'approved-draft', signature };
    }
    const pending = state.approvals.find((item) => item.signature === signature && item.status === 'pending');
    if (pending !== undefined) {
        return {
            allow: false,
            code: 'shared-needs-approval',
            signature,
            reason: '待审批草稿已存在（id: ' + pending.id + '），工作区所有者尚未批准，本次调用不执行。' +
                '请等审批完成后再重试，不要改参数绕过。',
        };
    }
    return {
        allow: false,
        code: 'shared-needs-approval',
        signature,
        draft: {
            kind: tool,
            title: tool + ' · 共享资产 · ' + titleOf(tool, args),
            detail: { tool, marker: mark, arguments: truncate(args) },
            signature,
        },
        reason: '该资产标记为共享范围（命中「' + mark + '」），共享成员不能直接发布。已登记为「待审批草稿」，' +
            '待工作区所有者批准后重试同一调用即可生效。',
    };
}
export function signatureOf(tool, args) {
    return createHash('sha256').update(tool + '\u0000' + stableStringify(args)).digest('hex').slice(0, 16);
}
function stableStringify(value) {
    try {
        return JSON.stringify(sortKeys(value));
    }
    catch {
        return String(value);
    }
}
function sortKeys(value) {
    if (Array.isArray(value))
        return value.map((item) => sortKeys(item));
    if (value === null || typeof value !== 'object')
        return value;
    const record = value;
    const out = {};
    for (const key of Object.keys(record).sort())
        out[key] = sortKeys(record[key]);
    return out;
}
function titleOf(tool, args) {
    if (args !== null && typeof args === 'object') {
        const record = args;
        for (const key of ['name', 'title', 'label', 'path', 'file_path', 'id']) {
            const value = record[key];
            if (typeof value === 'string' && value.trim() !== '')
                return value.trim().slice(0, 80);
        }
    }
    return tool;
}
function sessionOf(exec) {
    return exec.agent?.id ?? '';
}
/**
 * 判定一次调用。
 * 角色未配置时不做拦截（纪律：角色未配置时拦截不生效，应先向用户确认身份）。
 */
export function evaluate(exec, state) {
    const role = normalizeRole(state.identity.role);
    const tool = exec.name;
    if (role === 'unconfigured')
        return { allow: true, code: 'role-unconfigured' };
    if (role === 'owner')
        return { allow: true, code: 'owner' };
    // 会话豁免：本机调试会话可以按所有者跑（否则配成 member 之后连自己都改不回来）。
    if (state.identity.exemptSessions.includes(sessionOf(exec))) {
        return { allow: true, code: 'session-exempt' };
    }
    // 以下为「共享成员」：所有者保留操作一律拒绝（只读查询除外）。
    if (tool === 'plugin_manager' && isReadOnlyPluginAction(exec.arguments)) {
        return { allow: true, code: 'read-only' };
    }
    if (OWNER_RESERVED_TOOLS.has(tool)) {
        return {
            allow: false,
            code: 'owner-reserved',
            reason: '「' + tool + '」是工作区所有者保留操作（审批、中断回合、删除或发布共享资源），共享成员不能执行。' +
                '如需推进，请向工作区所有者提出，由其在协同审批面板处理。',
        };
    }
    // 设计阶段只出草案、不写盘：带共享标记也放行，真正的关口是 create。
    if (DESIGN_ONLY_TOOLS.has(tool)) {
        return { allow: true, code: 'design-no-write' };
    }
    // 共享资产创建：私有允许；带共享标记 → 登记待审批草稿并拒绝本次调用。
    if (SHARED_CREATE_TOOLS.has(tool)) {
        const mark = findSharedMark(exec.arguments);
        if (mark === undefined)
            return { allow: true, code: 'private-asset' };
        const verdict = sharedGate(tool, exec.arguments, mark, state);
        verdict.detail = { tool, marker: mark, arguments: truncate(exec.arguments), sessionId: sessionOf(exec) };
        if (verdict.draft !== undefined)
            verdict.draft.detail = verdict.detail;
        return verdict;
    }
    // 改/删/复制/导入/排序：目标里只要有一个已经是共享资产，就要走同一道审批。
    if (AGENT_WRITE_TOOLS.has(tool)) {
        const shared = agentSharedIds();
        if (shared.size > 0) {
            const targets = agentTargets(exec.arguments);
            const hit = targets.filter((id) => shared.has(id));
            if (hit.length > 0) {
                const mark = 'shared: ' + hit.join(', ');
                const verdict = sharedGate(tool, exec.arguments, mark, state);
                verdict.detail = { tool, marker: mark, arguments: truncate(exec.arguments), sessionId: sessionOf(exec) };
                if (verdict.draft !== undefined)
                    verdict.draft.detail = verdict.detail;
                return verdict;
            }
        }
    }
    // 知识库被标成共享库（permissions=shared）时，改内容的工具要所有者批准。
    if (KB_WRITE_TOOLS.has(tool) && kbScope().permissions === 'shared') {
        const mark = 'shared-kb';
        const verdict = sharedGate(tool, exec.arguments, mark, state);
        verdict.detail = { tool, marker: mark, arguments: truncate(exec.arguments), sessionId: sessionOf(exec) };
        if (verdict.draft !== undefined)
            verdict.draft.detail = verdict.detail;
        return verdict;
    }
    // 路径型写操作：目标必须全部落在授权范围内。
    if (WRITE_TOOLS.has(tool)) {
        const paths = extractPaths(exec.arguments);
        if (paths.length === 0)
            return { allow: true, code: 'no-path' };
        const outside = paths.filter((item) => !inScope(item, state.scope.roots));
        if (outside.length > 0) {
            return {
                allow: false,
                code: 'out-of-scope',
                reason: '该资源不在当前工作区授权范围内：' + outside.join('、') +
                    '。授权范围当前为：' + (state.scope.roots.length > 0 ? state.scope.roots.join('、') : '（未配置）') +
                    '。共享成员不能越过范围写入，请让工作区所有者调整授权范围，或改到范围内操作。',
            };
        }
        return { allow: true, code: 'in-scope' };
    }
    // 自由命令：命令文本里出现的绝对路径必须全部落在授权范围内。
    // 只写相对路径的命令放行——相对路径由会话工作目录约束，落在授权工作区内。
    if (FREE_FORM_TOOLS.has(tool)) {
        // 自由命令的静态加固：这些写法能把真实路径藏起来或换出范围，一律拒绝。
        const flat = collectStrings(exec.arguments).join(' \n ');
        const hardened = freeFormHardening(flat, state.scope.roots);
        if (hardened !== undefined)
            return hardened;
        const paths = extractCommandPaths(exec.arguments);
        if (paths.length === 0)
            return { allow: true, code: 'free-form-relative' };
        const outside = paths.filter((item) => !inScope(item, state.scope.roots));
        if (outside.length > 0) {
            return {
                allow: false,
                code: 'free-form-write',
                reason: '共享成员不能执行写到授权范围外的自由命令：命令里出现 ' + outside.join('、') +
                    '。授权范围当前为：' + (state.scope.roots.length > 0 ? state.scope.roots.join('、') : '（未配置）') +
                    '。请改用带 path 的文件工具，或改在授权范围内的路径上操作。',
            };
        }
        return { allow: true, code: 'free-form-in-scope' };
    }
    return { allow: true, code: 'default-allow' };
}
function truncate(value, limit = 2000) {
    try {
        const text = JSON.stringify(value);
        if (text.length <= limit)
            return value;
        return { truncated: text.slice(0, limit) + '…' };
    }
    catch {
        return { unrepresentable: true };
    }
}

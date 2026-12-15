/** 工具包依赖：key → 必须同时勾上其中任意一个。 */
export const TOOL_DEPENDENCIES = {
    jobs: ['bash', 'pwsh'],
    'working-directory': ['fs', 'fs-search'],
    subagent: ['todo', 'jobs', 'workflow'],
};
/** 提示词里提到这些词，却没有任何执行/读写工具时的告警。 */
const EXEC_WORDS = ['运行', '执行', '跑一遍', '命令行', '终端', 'bash', '脚本', '编译', '构建', 'git ', 'npm ', 'dotnet ', 'ffprobe'];
const READ_WORDS = ['读文件', '看文件', '读取文件', '扫描目录', '遍历', '搜索代码', 'grep', '看代码', '核对文件', '表格里', 'xlsx', 'docx', '打开表格'];
const WEB_WORDS = ['上网', '查文档', '搜索资料', '网上', '参考链接', '官方文档'];
const DELIVERY_WORDS = ['输出', '交付', '报告', '格式', '给出', '返回', '写成', '产出', '清单', '表格'];
const BOUNDARY_WORDS = ['不负责', '不做', '不要', '不得', '禁止', '不碰', '不写', '不改', '不执行', '不替', '只做'];
const PARTNER_WORDS = ['配合', '协作', '交给', '报给', '等大李', '审核', '对接', '找小王', '找小薛'];
function hasAny(text, words) {
    const lower = text.toLowerCase();
    for (const word of words) {
        if (lower.indexOf(word.toLowerCase()) >= 0)
            return word;
    }
    return undefined;
}
/** 体检一个预设草稿（可以是还没落盘的），返回问题清单。 */
export function lintPreset(preset) {
    const issues = [];
    const persona = String(preset.persona ?? '');
    const boundaries = String(preset.boundaries ?? '');
    const tools = Array.isArray(preset.tools) ? preset.tools : [];
    const whole = persona + '\n' + boundaries + '\n' + String(preset.description ?? '');
    // 1. 工具包依赖
    for (const [tool, needs] of Object.entries(TOOL_DEPENDENCIES)) {
        if (tools.indexOf(tool) < 0)
            continue;
        if (!needs.some((need) => tools.indexOf(need) >= 0)) {
            issues.push({
                level: 'error',
                code: 'dep-missing',
                field: 'tools',
                message: '挂了 ' + tool + ' 但没挂它依赖的 ' + needs.join(' 或 '),
                hint: '要么补上依赖包，要么去掉 ' + tool + '（不然它在这份配置里啥也干不了）',
            });
        }
    }
    // 2. 提示词与工具是否自相矛盾
    const execWord = hasAny(persona, EXEC_WORDS);
    if (execWord !== undefined && !tools.some((tool) => tool === 'bash' || tool === 'pwsh')) {
        issues.push({
            level: 'error',
            code: 'tool-mismatch-exec',
            field: 'tools',
            message: '提示词里写了「' + execWord + '」，但没挂 bash / pwsh',
            hint: '这个角色会被要求跑命令却跑不了；补 bash，或把提示词里那一段改成「交给开发执行」',
        });
    }
    const readWord = hasAny(persona, READ_WORDS);
    if (readWord !== undefined && tools.indexOf('fs') < 0 && tools.indexOf('fs-search') < 0) {
        issues.push({
            level: 'error',
            code: 'tool-mismatch-read',
            field: 'tools',
            message: '提示词里写了「' + readWord + '」，但没挂 fs / fs-search',
            hint: '它会被要求看文件却打不开；补 fs（读文件）或 fs-search（搜内容）',
        });
    }
    const webWord = hasAny(persona, WEB_WORDS);
    if (webWord !== undefined && tools.indexOf('web') < 0) {
        issues.push({
            level: 'warn',
            code: 'tool-mismatch-web',
            field: 'tools',
            message: '提示词里写了「' + webWord + '」，但没挂 web',
            hint: '补 web，或者把「查资料」改成「让大李查了给我」',
        });
    }
    // 3. 提示词本身的质量
    if (persona.trim().length < 120) {
        issues.push({
            level: 'warn',
            code: 'persona-short',
            field: 'persona',
            message: '提示词只有 ' + persona.trim().length + ' 字，通常写不清一个角色',
            hint: '至少写清：你是谁 / 负责什么 / 怎么算做完（三句话就够）',
        });
    }
    if (hasAny(whole, DELIVERY_WORDS) === undefined) {
        issues.push({
            level: 'warn',
            code: 'no-delivery',
            field: 'persona',
            message: '没写「交付成什么样」',
            hint: '补一句：交付时给什么（清单 / 表格 / 报告 / diff），写在哪里',
        });
    }
    if (boundaries.trim() === '' && hasAny(persona, BOUNDARY_WORDS) === undefined) {
        issues.push({
            level: 'warn',
            code: 'no-boundary',
            field: 'boundaries',
            message: '没写「不负责什么」',
            hint: '写 2–3 条越界提醒，能明显减少它替别人做决定',
        });
    }
    if (hasAny(whole, PARTNER_WORDS) === undefined) {
        issues.push({
            level: 'info',
            code: 'no-partner',
            field: 'persona',
            message: '没写和谁配合、交付给谁看',
            hint: '团队协作时补一句「完成后交大李审核」或「找小张要测试事实」',
        });
    }
    // 4. 排序重复（同一 order 会让列表顺序随机）
    if (!Number.isFinite(preset.order)) {
        issues.push({ level: 'warn', code: 'order-invalid', field: 'order', message: 'order 不是数字', hint: '填 0–9999 的整数，默认 900' });
    }
    return issues;
}
export function summarizeLint(issues) {
    return {
        errors: issues.filter((item) => item.level === 'error').length,
        warns: issues.filter((item) => item.level === 'warn').length,
        infos: issues.filter((item) => item.level === 'info').length,
    };
}

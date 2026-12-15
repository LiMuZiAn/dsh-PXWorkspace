import { auditTrail, addEntry, archiveEntry, consultKb, create, deleteEntry, design, exportLibrary, importLibrary, renameCategory, restoreEntry, summary, updateEntry } from './service.js';
import { readConfig } from './kb.js';
const RESULT_SCHEMA = {
    type: 'object',
    properties: {
        ok: { type: 'boolean' },
        message: { type: 'string' },
        detail: { type: 'object', additionalProperties: true },
    },
    required: ['ok', 'message'],
    additionalProperties: true,
};
function textOutput() {
    return {
        schema: RESULT_SCHEMA,
        render(_args, value) {
            return [{ type: 'text', text: String(value?.message ?? '') }];
        },
    };
}
/** 审计时间统一显示成本地时间（落盘是 UTC ISO，直接截断会差 8 小时）。 */
function formatAt(at) {
    const date = new Date(at);
    if (Number.isNaN(date.getTime()))
        return at;
    const pad = (value) => String(value).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}
function str(value) {
    return typeof value === 'string' ? value.trim() : '';
}
export function registerTools(tools) {
    const disposers = [];
    const skipped = [];
    /**
     * 逐个工具注册：某个名字被别的插件占了（tools.register 会抛错），只跳过它，
     * 不能让异常冒泡——否则外层的 effect 会回滚，连已注册成功的工具一起撤销。
     */
    const safeRegister = (definition) => {
        try {
            return tools.register(definition);
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            skipped.push({ tool: definition.name, message });
            console.warn('[plugin-kb] 工具名被占用，已跳过：' + definition.name + '（' + message + '）');
            return () => { };
        }
    };
    disposers.push(safeRegister({
        name: 'kb_index',
        description: '读取知识库目录：库名、简介、绑定根目录、条目数、分类与标签分布，以及最近条目清单（含路径）。只读。咨询前先调它看分区，不要直接全文检索。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const view = await summary(120);
            if (!view.bound) {
                return {
                    ok: false,
                    message: '知识库尚未绑定根目录。当前配置：' +
                        (view.config.root || '（空）') +
                        '。请先在知识库设置里填写库根，或调用 kb_design + kb_create 建库。',
                    detail: view,
                };
            }
            const lines = [
                '知识库：' + (view.config.name || '（未命名）'),
                '简介：' + (view.config.description || '（未填写）'),
                '根目录：' + view.config.root + '（' + view.config.permissions + '）',
                '条目：' + view.counts.entries + ' 篇 · 分类 ' + view.counts.categories + ' · 标签 ' + view.counts.tags,
                '',
                '分类：' + view.categories.map((item) => item.name + '(' + item.entries + ')').join('、'),
            ];
            if (view.tags.length > 0)
                lines.push('标签：' + view.tags.slice(0, 12).map((item) => item.name).join('、'));
            lines.push('', '条目清单：');
            for (const entry of view.entries.slice(0, 60)) {
                lines.push('- [' + entry.category + '] ' + entry.title + ' — `' + entry.path + '`');
            }
            if (view.entries.length > 60)
                lines.push('… 还有 ' + (view.entries.length - 60) + ' 篇，用 kb_consult 检索');
            return { ok: true, message: lines.join('\n'), detail: view };
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_consult',
        description: '按关键词检索知识库条目（标题权重 6 / 标签 4 / 分类 2 / 正文 1），返回命中条目的路径、分类、标签与摘要。只读，不改任何文件。',
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: '关键词或问题；留空则按分类顺序返回前几条' },
                limit: { type: 'number', description: '返回条数上限，默认 5，最大 20' },
            },
            required: ['query'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const query = str(args?.query);
            const result = await consultKb(query, Number(args?.limit) || 5);
            if (!result.bound) {
                return { ok: false, message: '知识库尚未绑定根目录，无法检索。', detail: result };
            }
            if (result.hits.length === 0) {
                return { ok: true, message: '没有命中「' + (query || '（空）') + '」的条目。可换关键词，或先用 kb_index 看有哪些分类。', detail: result };
            }
            const lines = ['命中 ' + result.hits.length + ' 条（库：' + result.root + '）：', ''];
            for (const hit of result.hits) {
                lines.push('### ' + hit.title + '（' + hit.category + '）');
                lines.push('路径：`' + hit.path + '`  标签：' + (hit.tags.join(' / ') || '无') + '  得分：' + hit.score);
                lines.push(hit.snippet);
                lines.push('');
            }
            return { ok: true, message: lines.join('\n'), detail: result };
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_add',
        description: '写入或追加知识库条目。upsert=新建/覆盖正文（保留 created），append=在条目末尾追加小节；写入后自动重建索引。只写库根内的路径。',
        parameters: {
            type: 'object',
            properties: {
                title: { type: 'string', description: '条目标题' },
                content: { type: 'string', description: '正文 markdown（不含 front matter）' },
                category: { type: 'string', description: '分类；缺省 未分类' },
                tags: { type: 'array', items: { type: 'string' }, description: '标签' },
                path: { type: 'string', description: '条目相对路径（如 交互/射线检测.md）；缺省按 分类/标题.md 生成' },
                mode: { type: 'string', enum: ['upsert', 'append'], description: '默认 upsert' },
            },
            required: ['title', 'content'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await addEntry({
                    title: str(args?.title),
                    content: typeof args?.content === 'string' ? args.content : '',
                    category: str(args?.category),
                    tags: Array.isArray(args?.tags) ? args.tags.filter((item) => typeof item === 'string') : [],
                    path: str(args?.path) || undefined,
                    mode: args?.mode === 'append' ? 'append' : 'upsert',
                });
                return {
                    ok: true,
                    message: (result.created ? '已新建条目 ' : '已更新条目 ') +
                        '`' + result.path + '`，索引已重建（当前 ' + result.entries + ' 篇）。',
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_design',
        description: '生成知识库结构草案（只出草案、不写盘）：库名、简介、根目录、分类目录树、标签体系、权限、目录布局与条目模板，并检查冲突。确认后再调 kb_create。',
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: '知识库名称' },
                description: { type: 'string', description: '一句话简介：存什么、给谁用' },
                root: { type: 'string', description: '拟建库的绝对路径（只用于检查占用，不写盘）' },
                categories: { type: 'array', items: { type: 'string' }, description: '一级分类目录' },
                tags: { type: 'array', items: { type: 'string' }, description: '标签体系（5-10 个）' },
                permissions: { type: 'string', enum: ['private', 'shared', 'readonly'], description: '默认 private' },
            },
            required: ['name'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const plan = await design({
                    name: str(args?.name),
                    description: str(args?.description),
                    root: str(args?.root),
                    categories: Array.isArray(args?.categories) ? args.categories : [],
                    tags: Array.isArray(args?.tags) ? args.tags : [],
                    permissions: args?.permissions,
                });
                const lines = [
                    '知识库草案：' + plan.name,
                    '简介：' + plan.description,
                    '根目录：' + (plan.root || '（未指定）'),
                    '权限：' + plan.permissions,
                    '分类：' + plan.categories.join('、'),
                    '标签：' + (plan.tags.join('、') || '（未设定）'),
                    '',
                    '目录布局：',
                    ...plan.layout,
                    '',
                    '条目模板：',
                    '```markdown',
                    plan.template,
                    '```',
                ];
                if (plan.conflicts.length > 0) {
                    lines.push('', '冲突：');
                    for (const item of plan.conflicts)
                        lines.push('- ' + item);
                }
                lines.push('', plan.note);
                return { ok: plan.conflicts.length === 0, message: lines.join('\n'), detail: plan };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_create',
        description: '按已确认的草案建库：创建库根、分类目录、写配置与索引文件。已存在的库若含条目默认拒绝（force=true 才覆盖，先备份）。共享库需协同层审批后重试。',
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: '知识库名称' },
                description: { type: 'string', description: '一句话简介' },
                root: { type: 'string', description: '库根绝对路径（必填）' },
                categories: { type: 'array', items: { type: 'string' }, description: '一级分类目录' },
                tags: { type: 'array', items: { type: 'string' }, description: '标签体系' },
                permissions: { type: 'string', enum: ['private', 'shared', 'readonly'], description: '默认 private' },
                force: { type: 'boolean', description: '库内已有条目时是否强制初始化（默认 false）' },
            },
            required: ['name', 'root'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await create({
                    name: str(args?.name),
                    description: str(args?.description),
                    root: str(args?.root),
                    categories: Array.isArray(args?.categories) ? args.categories : [],
                    tags: Array.isArray(args?.tags) ? args.tags : [],
                    permissions: args?.permissions,
                    force: args?.force === true,
                });
                await readConfig(true);
                return {
                    ok: true,
                    message: '已建库「' + result.config.name + '」于 ' + result.config.root + '：创建 ' + result.created.length + ' 项，当前 ' + result.entries + ' 篇条目。',
                    detail: { config: result.config, created: result.created, entries: result.entries },
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_update',
        description: '更新已有条目：改标题/分类/标签/正文，或搬到新路径（moveTo）。不传 content 时保留原正文，append 可续写。目标是已有知识被修正或被取代时使用。',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: '条目相对路径（与 title 二选一，优先）' },
                title: { type: 'string', description: '条目标题（用于定位，也可同时作为新标题）' },
                category: { type: 'string', description: '新分类' },
                tags: { type: 'array', items: { type: 'string' }, description: '新标签（不传则保留）' },
                content: { type: 'string', description: '新的完整正文（不传则保留原文）' },
                append: { type: 'string', description: '追加到正文末尾的小节' },
                moveTo: { type: 'string', description: '搬到新路径（相对库根，如 交互/射线检测.md）' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await updateEntry({
                    path: str(args?.path),
                    title: str(args?.title),
                    category: str(args?.category),
                    tags: Array.isArray(args?.tags) ? args.tags : undefined,
                    content: typeof args?.content === 'string' ? args.content : undefined,
                    append: typeof args?.append === 'string' ? args.append : undefined,
                    moveTo: str(args?.moveTo),
                });
                return {
                    ok: true,
                    message: '已更新 ' + (result.movedFrom !== undefined ? result.movedFrom + ' → ' : '') + result.path + '，当前 ' + result.entries + ' 篇。',
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_archive',
        description: '归档条目：整篇搬到库根下的 _archive/，不进索引、不参与咨询，原文不改。适合被新知识取代的旧条目；确认不再需要才用，删除类操作要先问人。',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: '条目相对路径（与 title 二选一，优先）' },
                title: { type: 'string', description: '条目标题' },
                category: { type: 'string', description: '分类（标题重名时用于区分）' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await archiveEntry({
                    path: str(args?.path),
                    title: str(args?.title),
                    category: str(args?.category),
                });
                return {
                    ok: true,
                    message: '已归档 ' + result.from + ' → ' + result.to + '，当前 ' + result.entries + ' 篇。',
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_audit',
        description: '查看知识库的写入流水（最近 N 条）：谁在什么时候做了 add/update/archive/create。审计用，只读。',
        parameters: {
            type: 'object',
            properties: { limit: { type: 'number', description: '最多返回多少条，默认 30，上限 200' } },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const limit = Number(args?.limit) > 0 ? Math.min(Number(args.limit), 200) : 30;
                const rows = await auditTrail(limit);
                if (rows.length === 0)
                    return { ok: true, message: '暂无写入流水。', detail: { rows: [] } };
                const lines = rows.map((row) => {
                    const when = formatAt(row.at);
                    return when + '  ' + row.action + '  ' + row.path + (row.note === '' ? '' : '（' + row.note + '）');
                });
                return { ok: true, message: '最近 ' + rows.length + ' 条写入：\n' + lines.join('\n'), detail: { rows } };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_restore',
        description: '从 _archive/ 恢复一篇条目回原分类目录（目标已存在则拒绝，不覆盖）。恢复后自动重建索引。',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: '归档区里的相对路径，如 _archive/架构/两半结构.md' },
                title: { type: 'string', description: '或按标题定位（仅当归档区里唯一定位得到时）' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await restoreEntry({ path: str(args?.path), title: str(args?.title) });
                return {
                    ok: true,
                    message: '已恢复 ' + result.from + ' → ' + result.to + '，当前 ' + result.entries + ' 篇。',
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_delete',
        description: '彻底删除一篇条目（不可恢复）。必须传 confirm: true；更推荐先用 kb_archive 归档。删除后自动重建索引并记审计。',
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: '条目相对路径' },
                title: { type: 'string', description: '或按标题定位' },
                category: { type: 'string', description: '标题重名时用于区分' },
                confirm: { type: 'boolean', description: '必须显式为 true，表示确认不可恢复删除' },
            },
            required: ['confirm'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await deleteEntry({
                    path: str(args?.path),
                    title: str(args?.title),
                    category: str(args?.category),
                    confirm: args?.confirm === true,
                });
                return {
                    ok: true,
                    message: '已删除「' + result.title + '」（' + result.path + '），当前 ' + result.entries + ' 篇。',
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_export',
        description: '把整库导出成一份 JSON（每条含 path/title/category/tags/text）。用于备份、换机器、或交给 hub 共享；不改变库内容。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            try {
                const bundle = await exportLibrary();
                return {
                    ok: true,
                    message: '已导出 ' + String(bundle.entries.length) + ' 篇（' + bundle.name + '）',
                    detail: bundle,
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_import',
        description: '把 kb_export 导出的 JSON 导进当前库。payload 可以是 {entries:[...]}、数组或 JSON 字符串；mode=skip（默认，已存在就跳过）或 overwrite（覆盖同路径）。',
        parameters: {
            type: 'object',
            properties: {
                payload: { description: '{entries:[...]}、数组或 JSON 字符串' },
                mode: { type: 'string', enum: ['skip', 'overwrite'], description: '同名条目策略，默认 skip' },
            },
            required: ['payload'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await importLibrary({ payload: args?.payload, mode: str(args?.mode) });
                const parts = ['导入 ' + String(result.imported.length) + ' 篇'];
                if (result.skipped.length > 0)
                    parts.push('跳过 ' + String(result.skipped.length) + ' 篇（已存在）');
                if (result.failed.length > 0)
                    parts.push('失败 ' + String(result.failed.length) + ' 篇');
                return {
                    ok: result.failed.length === 0,
                    message: parts.join('，'),
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'kb_rename_category',
        description: '重命名或合并分类：把 from 分类下的所有条目搬到 to 分类（同时改写 front matter 里的 category），然后重建索引。',
        parameters: {
            type: 'object',
            properties: {
                from: { type: 'string', description: '原分类名' },
                to: { type: 'string', description: '新分类名' },
            },
            required: ['from', 'to'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await renameCategory({ from: args?.from, to: args?.to });
                return {
                    ok: true,
                    message: '已把「' + result.from + '」的 ' + String(result.moved) + ' 篇搬到「' + result.to + '」',
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: error instanceof Error ? error.message : String(error) };
            }
        },
    }));
    return () => {
        for (const dispose of disposers)
            dispose();
    };
}

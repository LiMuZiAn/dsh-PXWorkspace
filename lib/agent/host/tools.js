import { readState } from './store.js';
import { NO_BRIDGE } from './bridge.js';
import { catalog, clonePreset, conflictsOf, create, design, diagnose, exportPresets, historySnapshot, importPresets, lintOnly, matchRoute, previewPatch, refreshCatalog, remove, removeMany, reorderPresets, rollbackPreset, snapshot, templates, update, versionsOf } from './service.js';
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
function message(error) {
    return error instanceof Error ? error.message : String(error);
}
export function registerTools(tools, bridge = NO_BRIDGE) {
    const disposers = [];
    const skipped = [];
    const safeRegister = (definition) => {
        try {
            return tools.register(definition);
        }
        catch (error) {
            skipped.push(definition.name);
            console.warn('[plugin-agent] 工具名被占用，已跳过：' + definition.name + '（' + message(error) + '）');
            return () => { };
        }
    };
    disposers.push(safeRegister({
        name: 'suite_agent_refresh_catalog',
        description: '从本机 profile 的 package.json 里扫出真实安装的工具插件包，补进工具目录并落盘。装了新工具包之后用它刷新目录；传 prune: true 会清掉「profile 里已经不存在的推断条目」（内置 13 条与任何预设在用的都保留）。',
        parameters: {
            type: 'object',
            properties: {
                prune: { type: 'boolean', description: '清掉已经不在 profile 里、也没被任何预设使用的推断条目' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await refreshCatalog({ prune: args?.prune === true });
                const lines = [
                    '✅ 目录已刷新：共 ' + String(data.total) + ' 个工具包（新增 ' + String(data.added.length) + ' 个）',
                    '来源：' + data.source,
                    '落盘：' + data.path,
                ];
                if (data.added.length > 0)
                    lines.push('新增：' + data.added.join('、'));
                if (data.removed.length > 0)
                    lines.push('清理：' + data.removed.join('、'));
                return { ok: true, message: lines.join('\n'), detail: data };
            }
            catch (error) {
                return { ok: false, message: '刷新失败：' + (error instanceof Error ? error.message : String(error)) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_route',
        description: '按触发词给一句话建议派给谁：读所有预设的 triggers 打分，返回前几个候选（命中触发词 +3、命中名字 +2）。只读。',
        parameters: {
            type: 'object',
            properties: {
                text: { type: 'string', description: '要派活的那句话或任务描述' },
                limit: { type: 'number', description: '返回几个候选，默认 3' },
            },
            required: ['text'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const text = typeof args?.text === 'string' ? args.text.trim() : '';
            if (text === '')
                return { ok: false, message: '缺少 text：把要派的那句话传进来' };
            const state = await readState();
            const limit = Number.isFinite(Number(args?.limit)) ? Math.max(1, Math.min(10, Math.trunc(Number(args.limit)))) : 3;
            const hits = matchRoute(state.presets, text, limit);
            const lines = hits.map((hit, index) => String(index + 1) + '. ' + hit.name + '（' + hit.id + '）· 得分 ' + String(hit.score) + (hit.hits.length > 0 ? ' · 命中：' + hit.hits.join('、') : ' · 没有命中触发词，按 order 兜底'));
            return { ok: true, message: (lines.length > 0 ? lines.join('\n') : '还没有任何预设') + '\n（只是建议：真正派活仍要由你按三要素写清输入边界、输出格式、完成判据）', detail: { text, hits } };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_design',
        description: '校验一个智能体角色配置（角色 id / 名称 / 系统提示词 / 工具包 / 能力边界 / 排序），返回草案与问题清单。只校验、不写盘；确认后再调 suite_agent_create。',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string', description: '预设 id：小写字母、数字、连字符' },
                name: { type: 'string', description: '角色名（用户看到的预设名）' },
                description: { type: 'string', description: '一句话说明它解决什么问题' },
                persona: { type: 'string', description: '系统提示词：你是谁、负责解决什么、不负责什么' },
                boundaries: { type: 'string', description: '能力边界补充：不允许触碰的资源与动作' },
                tools: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '要挂载的工具包 key（见 suite_agent_catalog），如 fs / bash / web / subagent',
                },
                triggers: { type: 'array', items: { type: 'string' }, description: '结构化路由触发词：命中这些话时优先派给这个角色（如「蓝湖」「切图」「UI 表」）' },
                scope: { type: 'string', enum: ['private', 'shared'], description: '资产范围：shared 表示团队共享。共享成员创建共享预设时会被协同层拦下并登记待审批草稿' },
                order: { type: 'number', description: '在预设列表里的排序，默认 900' },
            },
            required: ['id', 'name', 'persona'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const result = await design(args ?? {});
            const lines = [];
            lines.push(result.ready ? '✅ 校验通过：' + result.draft.name + '（' + result.draft.id + '）' : '⚠️ 校验未通过');
            if (result.issues.length > 0)
                lines.push('问题：' + result.issues.map((issue) => issue.field + ' — ' + issue.message).join('；'));
            if (result.warnings.length > 0)
                lines.push('提醒：' + result.warnings.join('；'));
            lines.push('工具包：' + (result.draft.tools.length > 0 ? result.draft.tools.join('、') : '（未勾选）'));
            lines.push('资产范围：' + (result.draft.scope === 'shared' ? '共享（需工作区所有者审批）' : '私有'));
            if (result.ready)
                lines.push('确认后调用 suite_agent_create（同 id 已存在时需 force=true）。');
            return { ok: result.ok, message: lines.join('\n'), detail: result };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_create',
        description: '把校验通过的预设落成可安装的 bundle 目录（package.json + cordis.patch.yml，内含 @deepseek-ai/dsh-agent-preset 声明）。不自己安装，返回 plugin_manager install_bundle 需要的目录与命令。',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string', description: '预设 id' },
                name: { type: 'string', description: '角色名' },
                description: { type: 'string', description: '一句话说明' },
                persona: { type: 'string', description: '系统提示词' },
                boundaries: { type: 'string', description: '能力边界' },
                tools: { type: 'array', items: { type: 'string' }, description: '工具包 key 列表' },
                triggers: { type: 'array', items: { type: 'string' }, description: '结构化路由触发词' },
                scope: { type: 'string', enum: ['private', 'shared'], description: '资产范围：shared 表示团队共享，需工作区所有者审批' },
                order: { type: 'number', description: '排序，默认 900' },
                force: { type: 'boolean', description: '同 id 已存在时是否覆盖' },
            },
            required: ['id', 'name', 'persona'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await create(args ?? {});
                const lines = [
                    '✅ 已生成 bundle：' + result.preset.name + '（' + result.preset.id + '）',
                    '目录：' + result.dir,
                    '文件：' + result.files.join('、'),
                    '工具包：' + (result.preset.tools.length > 0 ? result.preset.tools.join('、') : '（无）'),
                    '资产范围：' + (result.preset.scope === 'shared' ? '共享' : '私有'),
                    result.hint,
                ];
                if (result.warnings.length > 0)
                    lines.push('提醒：' + result.warnings.join('；'));
                return { ok: true, message: lines.join('\n'), detail: result };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_update',
        description: '更新已有预设：只传要改的字段，未传的沿用旧值；重新校验后重写 bundle 目录（不自己安装）。已有预设改名/换工具包/改提示词都用它，不要用 create + force 整体覆盖。',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string', description: '要更新的预设 id（必填）' },
                name: { type: 'string', description: '角色名' },
                description: { type: 'string', description: '一句话说明' },
                persona: { type: 'string', description: '系统提示词' },
                boundaries: { type: 'string', description: '能力边界' },
                tools: { type: 'array', items: { type: 'string' }, description: '工具包 key 列表（整组替换）' },
                triggers: { type: 'array', items: { type: 'string' }, description: '结构化路由触发词（整组替换）：命中这些话时优先派给这个角色，如「UI 表」「蓝湖」「切图」' },
                scope: { type: 'string', enum: ['private', 'shared'], description: '资产范围' },
                order: { type: 'number', description: '排序' },
            },
            required: ['id'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await update(args ?? {});
                const lines = [
                    '✅ 已更新预设：' + result.preset.name + '（' + result.preset.id + '）',
                    '目录：' + result.dir,
                    '工具包：' + (result.preset.tools.length > 0 ? result.preset.tools.join('、') : '（无）'),
                    result.hint,
                ];
                if (result.warnings.length > 0)
                    lines.push('提醒：' + result.warnings.join('；'));
                return { ok: true, message: lines.join('\n'), detail: result };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_list',
        description: '列出已保存的智能体预设草稿（id、名称、工具包、bundle 目录、状态文件位置）。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const data = await snapshot();
            if (data.presets.length === 0) {
                return { ok: true, message: '还没有预设草稿。先 suite_agent_design → suite_agent_create。状态文件：' + data.path, detail: data };
            }
            const lines = data.presets.map((preset) => {
                const tools = preset.tools.length > 0 ? preset.tools.join('、') : '（无工具包）';
                return '· ' + preset.name + '（' + preset.id + '，order ' + String(preset.order) + '）：' + tools;
            });
            lines.push('bundle 根目录：' + data.bundleRoot);
            lines.push('状态文件：' + data.path);
            return { ok: true, message: lines.join('\n'), detail: data };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_catalog',
        description: '列出可挂进预设的工具插件包（按分组，含 key、包名与说明）。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const data = catalog();
            const lines = [];
            for (const group of data.groups) {
                lines.push('【' + group.group + '】');
                for (const entry of group.entries)
                    lines.push('· ' + entry.key + ' → ' + entry.module + '（' + entry.label + '：' + entry.note + '）');
            }
            return { ok: true, message: lines.join('\n'), detail: data };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_remove',
        description: '删除一个预设草稿记录及其生成的 bundle 目录（不动已装进 profile 的插件行）。',
        parameters: {
            type: 'object',
            properties: { id: { type: 'string', description: '预设 id' } },
            required: ['id'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await remove(String(args?.id ?? ''));
                return {
                    ok: true,
                    message: '已删除预设「' + result.removed + '」' + (result.dir !== '' ? '，bundle 目录已移除：' + result.dir : '（bundle 目录未找到，记录已移除）'),
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_export',
        description: '把预设导出成可搬运的 JSON（不传 ids 就导出全部），便于换机器或交给别人导入。只读。',
        parameters: {
            type: 'object',
            properties: { ids: { type: 'array', items: { type: 'string' }, description: '只导出这些 id；省略导出全部' } },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await exportPresets(args?.ids);
                return { ok: true, message: '已导出 ' + data.presets.length + ' 个预设', detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_import',
        description: '从导出的 JSON 导入预设（可先 dryRun 预检）。重名默认拒绝，加 force 才覆盖。',
        parameters: {
            type: 'object',
            properties: {
                payload: { description: '导出得到的对象 / 数组 / {presets:[...]}，也可以是 JSON 字符串' },
                force: { type: 'boolean', description: '重名时覆盖' },
                dryRun: { type: 'boolean', description: '只预检不写盘' },
            },
            required: ['payload'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await importPresets({ payload: args?.payload, force: args?.force, dryRun: args?.dryRun });
                if (data['dryRun'] === true) {
                    const planned = data['planned'] || [];
                    return { ok: true, message: '预检：将写入 ' + planned.length + ' 个（' + planned.map((item) => item.id + '/' + item.action).join('、') + '）', detail: data };
                }
                const ids = data['imported'] || [];
                return { ok: true, message: '已导入 ' + ids.length + ' 个：' + ids.join('、') + '\n安装：plugin_manager → install_bundle，target = ' + (data['dirs'] || []).join(' 或 '), detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_check',
        description: '体检：核对每个预设的 bundle 目录/两个文件/profile 安装状态是否一致，返回问题清单。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const data = await diagnose();
            if (data.count === 0) {
                return { ok: true, message: '✅ ' + data.installed.length + ' 个已装预设、状态文件与 bundle 目录一致，没有发现问题。', detail: data };
            }
            const lines = data.issues.map((issue) => (issue.level === 'error' ? '⛔ ' : '⚠️ ') + '[' + issue.id + '] ' + issue.message);
            return { ok: false, message: '发现 ' + data.count + ' 个问题（profile：' + data.profile + '）：\n' + lines.join('\n'), detail: data };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_history',
        description: '看预设的变更历史（追加式流水：创建/更新/删除/复制/导入），最新在前。只读。',
        parameters: {
            type: 'object',
            properties: { limit: { type: 'number', description: '最多返回多少条，默认 20，上限 200' } },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const limit = Number(args?.limit ?? 20);
                const data = await historySnapshot(Number.isFinite(limit) ? limit : 20);
                if (data.count === 0)
                    return { ok: true, message: '还没有变更记录。历史文件：' + data.path, detail: data };
                const lines = data.events.map((event) => '· ' + event.at + '  ' + event.action.padEnd(6) + '  ' + event.id + (event.name ? '（' + event.name + '）' : '') + (event.note ? '  // ' + event.note : ''));
                return { ok: true, message: '最近 ' + data.count + ' 条变更（最新在前）：\n' + lines.join('\n'), detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_remove_many',
        description: '批量删除预设：逐个删，返回成功的与失败的，不会因为一个失败放弃其余。',
        parameters: {
            type: 'object',
            properties: {
                ids: { type: 'array', items: { type: 'string' }, description: '要删除的预设 id 列表' },
            },
            required: ['ids'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await removeMany(args?.ids);
                const parts = ['已删除 ' + data.removed.length + ' 个：' + (data.removed.join('、') || '无')];
                if (data.failed.length > 0)
                    parts.push('失败 ' + data.failed.length + ' 个：' + data.failed.map((item) => item.id + '（' + item.message + '）').join('；'));
                return { ok: data.ok, message: (data.ok ? '✅ ' : '⚠️ ') + parts.join('\n'), detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_clone',
        description: '复制一个已有预设成新 id（便于在别人基础上改），返回新草案与 bundle 目录。',
        parameters: {
            type: 'object',
            properties: {
                from: { type: 'string', description: '来源预设 id' },
                to: { type: 'string', description: '新预设 id（小写字母/数字/连字符）；省略时用 <from>-copy' },
                name: { type: 'string', description: '新预设显示名；省略时用「原名（副本）」' },
                force: { type: 'boolean', description: '目标 id 已存在时是否覆盖' },
            },
            required: ['from'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await clonePreset((args ?? {}));
                return {
                    ok: true,
                    message: '✅ 已复制为「' + data.preset.id + '」（' + data.preset.name + '）\n未安装：' + data.hint,
                    detail: data,
                };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_conflicts',
        description: '能力冲撞检查：给一组工具包，看与已有预设的重叠度（重叠越高越可能职责打架）。只读。',
        parameters: {
            type: 'object',
            properties: {
                tools: { type: 'array', items: { type: 'string' }, description: '打算挂载的工具包 key 列表' },
            },
            required: ['tools'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await conflictsOf(args?.tools);
                if (data.conflicts.length === 0)
                    return { ok: true, message: '✅ 与现有 ' + data.checked + ' 个预设没有工具包重叠。', detail: data };
                const lines = data.conflicts.map((item) => '· ' + item.id + '（' + item.name + '）重叠 ' + item.overlap + '%：' + item.sharedTools.join('、'));
                return { ok: true, message: '与现有预设的重叠（共 ' + data.checked + ' 个）：\n' + lines.join('\n') + '\n重叠高说明两个角色做的事接近，考虑合并或写清分工。', detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_lint',
        description: '体检一份预设草稿（不写盘）：工具包依赖、提示词与工具是否矛盾、有没有写交付格式/边界、order 撞车、与团队其他预设的重叠。',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                description: { type: 'string' },
                persona: { type: 'string' },
                boundaries: { type: 'string' },
                order: { type: 'number' },
                tools: { type: 'array', items: { type: 'string' } },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await lintOnly((args ?? {}));
                const mark = { error: '⛔', warn: '⚠️', info: 'ℹ️' };
                const lines = data.lint.map((item) => (mark[item.level] || '·') + ' [' + item.code + '] ' + item.message + (item.hint ? '\n    → ' + item.hint : ''));
                const head = '体检：' + data.counts.errors + ' 个必须修、' + data.counts.warns + ' 个建议修、' + data.counts.infos + ' 个可优化' + (data.ready ? '' : '（还有 ' + data.issues.length + ' 项必填没填）');
                return { ok: data.counts.errors === 0, message: lines.length === 0 ? '✅ ' + head + '，没有发现问题。' : head + '\n' + lines.join('\n'), detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_versions',
        description: '看某个预设存过的版本快照（最新在前），每份含原因（create/update/import/clone/rollback）。只读。',
        parameters: {
            type: 'object',
            properties: { id: { type: 'string', description: '预设 id' } },
            required: ['id'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await versionsOf(args?.id);
                if (data.count === 0)
                    return { ok: true, message: '这个预设还没有版本快照（下次保存会自动留一份）。目录：' + data.dir, detail: data };
                const lines = data.versions.map((item) => '· ' + item.version + '  ' + item.reason.padEnd(8) + '  提示词 ' + item.personaLength + ' 字  工具包 ' + item.tools.length + ' 个');
                return { ok: true, message: '共 ' + data.count + ' 个版本（最新在前）：\n' + lines.join('\n') + '\n要回滚：suite_agent_rollback {id, version}', detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_rollback',
        description: '回滚到某个版本：把它当成一次正常更新写回（重新校验、重写 bundle、留新快照）。',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string', description: '预设 id' },
                version: { type: 'string', description: '版本号（来自 suite_agent_versions）' },
            },
            required: ['id', 'version'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await rollbackPreset({ id: args?.id, version: args?.version });
                const changed = data.changes.map((item) => item.field).join('、');
                return { ok: true, message: '✅ 已回滚「' + data.preset.id + '」到 ' + data.rolledBackTo + (changed === '' ? '（内容本来就一致）' : '，改动字段：' + changed) + '\nbundle 已重写：' + data.dir, detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_preview',
        description: '预览将要落盘的两个文件（package.json 与 cordis.patch.yml）的完整内容，不写盘。创建前先看一眼生成的 patch 对不对。',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string', description: '预设 id（小写字母、数字、连字符）' },
                name: { type: 'string', description: '角色名' },
                description: { type: 'string' },
                persona: { type: 'string', description: '系统提示词' },
                boundaries: { type: 'string', description: '能力边界' },
                order: { type: 'number' },
                tools: { type: 'array', items: { type: 'string' }, description: '工具包 key 列表' },
            },
            required: ['id', 'name', 'persona'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await previewPatch(args);
                return { ok: true, message: '预览（未写盘）：' + data.dir + '\n\n--- package.json ---\n' + data.packageJson + '\n--- cordis.patch.yml ---\n' + data.patch, detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }), safeRegister({
        name: 'suite_agent_reorder',
        description: '按给定 id 顺序重排预设 order（800 起、步长 10），用于把常用角色排前面。',
        parameters: {
            type: 'object',
            properties: { ids: { type: 'array', items: { type: 'string' }, description: '按新顺序排列的预设 id' } },
            required: ['ids'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const data = await reorderPresets({ ids: args?.ids });
                return { ok: true, message: '✅ 已重排 ' + data.order.length + ' 个预设：' + data.order.map((item) => item.id + '=' + item.order).join('、'), detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_install',
        description: '把预设装进当前 profile（生成草稿 → 写 bundle → 交给宿主 plugin_manager 安装）。reinstall=true 时先按最新草稿重写 bundle，用于「改了提示词但没重装」。',
        parameters: {
            type: 'object',
            properties: {
                ids: { type: 'array', items: { type: 'string' }, description: '要安装的预设 id；省略则安装全部未安装的' },
                reinstall: { type: 'boolean', description: '为 true 时先重写 bundle 再装（覆盖已安装的那份）' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const input = (args ?? {});
            const rebuild = input.reinstall === true;
            try {
                const state = await readState();
                const wanted = Array.isArray(input.ids) && input.ids.length > 0
                    ? input.ids.filter((item) => typeof item === 'string')
                    : state.presets.map((item) => item.id);
                if (wanted.length === 0)
                    return { ok: false, message: '还没有任何预设可装。', detail: {} };
                const lines = [];
                let installed = 0;
                for (const id of wanted) {
                    const exists = state.presets.some((item) => item.id === id);
                    if (!exists) {
                        lines.push('⛔ ' + id + '：没有这个预设');
                        continue;
                    }
                    try {
                        lines.push('✅ ' + id + '：' + (await bridge.install(id, rebuild)));
                        installed += 1;
                    }
                    catch (error) {
                        lines.push('⛔ ' + id + '：' + message(error));
                    }
                }
                return { ok: installed > 0, message: (rebuild ? '重新安装' : '安装') + ' ' + installed + '/' + wanted.length + ' 个预设\n' + lines.join('\n'), detail: { installed, lines } };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_uninstall',
        description: '从当前 profile 卸载预设（撤销 bundle 行），草稿、bundle 目录与版本快照都保留，之后可以再装回来。',
        parameters: {
            type: 'object',
            properties: { ids: { type: 'array', items: { type: 'string' }, description: '要卸载的预设 id' } },
            required: ['ids'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const input = (args ?? {});
            const wanted = Array.isArray(input.ids) ? input.ids.filter((item) => typeof item === 'string') : [];
            if (wanted.length === 0)
                return { ok: false, message: '请给出要卸载的预设 id。', detail: {} };
            const lines = [];
            let removed = 0;
            for (const id of wanted) {
                try {
                    lines.push('✅ ' + id + '：' + (await bridge.uninstall(id)));
                    removed += 1;
                }
                catch (error) {
                    lines.push('⛔ ' + id + '：' + message(error));
                }
            }
            return { ok: removed > 0, message: '卸载 ' + removed + '/' + wanted.length + ' 个预设\n' + lines.join('\n'), detail: { removed, lines } };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_runtime',
        description: '宿主运行时事实：profile 里真正加载了哪些预设、当前会话用的是哪一个。配置文件里有、profile 里没有的，就是「生成了但没装」。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            try {
                const info = await bridge.runtime();
                const state = await readState();
                const loaded = new Set(info.loaded);
                const missing = state.presets.filter((item) => !loaded.has(item.id)).map((item) => item.id);
                const lines = [
                    '宿主已加载 ' + info.loaded.length + ' 个预设' + (info.loaded.length > 0 ? '：' + info.loaded.join('、') : ''),
                    '当前会话预设：' + (info.current ?? '（未指定，用宿主默认）'),
                    '本机草稿 ' + state.presets.length + ' 个；未加载的：' + (missing.length > 0 ? missing.join('、') : '无'),
                    'profile 里已安装 ' + (info.installed || []).length + ' 个' + ((info.installed || []).length > 0 ? '：' + (info.installed || []).join('、') : ''),
                    info.installed !== undefined && info.installed.length > 0 && !info.sessionPresetKnown
                        ? '（当前会话用哪个预设，宿主没有暴露给插件；切换请在宿主侧的预设置里选）'
                        : '',
                    info.canManage ? '' : '（宿主没有 pluginManager 服务，安装/卸载只能手动执行）',
                ].filter((line) => line !== '');
                return { ok: true, message: lines.join('\n'), detail: { loaded: info.loaded, current: info.current, missing, installed: info.installed } };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_agent_templates',
        description: '列出内置的预设基线模板（只读审查者 / 协调者 / 单一工种执行），可据此开写，避免提示词缺项。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            try {
                const data = templates();
                const lines = data.templates.map((item) => '· ' + item.key + ' — ' + item.label + '：' + item.note + '（工具包 ' + item.preset.tools.join(' / ') + '）');
                return { ok: true, message: '共 ' + data.templates.length + ' 个模板\n' + lines.join('\n'), detail: data };
            }
            catch (error) {
                return { ok: false, message: '❌ ' + message(error), detail: {} };
            }
        },
    }));
    if (skipped.length > 0)
        console.warn('[plugin-agent] 跳过的工具：' + skipped.join('、'));
    return () => {
        for (const dispose of disposers)
            dispose();
    };
}

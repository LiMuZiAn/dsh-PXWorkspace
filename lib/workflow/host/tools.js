import { abortRun, advanceRun, backRun, cloneWorkflow, create, design, exportWorkflows, getWorkflow, importWorkflows, removeWorkflow, rollbackWorkflow, routeWorkflows, runDetail, skipRun, startRun, snapshot, stats, templateOf, templates, versionsOf } from './service.js';
import { statePath } from './store.js';
/** 调用方会话 id：用来判断「这条运行是不是你起的」。拿不到就是空串（不做限制）。 */
function actorOf(exec) {
    try {
        const id = exec?.agent?.id;
        return typeof id === 'string' ? id : '';
    }
    catch (error) {
        return '';
    }
}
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
function str(value) {
    return typeof value === 'string' ? value.trim() : '';
}
function phaseList(value) {
    return Array.isArray(value) ? value : [];
}
function message(error) {
    return error instanceof Error ? error.message : String(error);
}
export function registerTools(tools) {
    const disposers = [];
    const skipped = [];
    const safeRegister = (definition) => {
        try {
            return tools.register(definition);
        }
        catch (error) {
            skipped.push(definition.name);
            console.warn('[plugin-workflow] 工具名被占用，已跳过：' + definition.name + '（' + message(error) + '）');
            return () => { };
        }
    };
    disposers.push(safeRegister({
        name: 'workflow_design',
        description: '把口头描述拆成可注册的流程草案：名称、触发场景、输入、阶段、每阶段出口条件、所需工具，并列出缺项警告。只出草案、不写盘；确认后再调 workflow_create。',
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: '流程名称' },
                trigger: { type: 'string', description: '触发场景：什么情况下该进入这个流程' },
                inputs: { type: 'array', items: { type: 'string' }, description: '所需输入' },
                phases: {
                    type: 'array',
                    description: '阶段列表；可传字符串数组，或 {title, detail, exit, tools, owner, evidence} 对象数组（owner 填负责智能体的 preset id，如 dali / unity-dev；evidence 填 "required" 表示该阶段推进必须附产物）',
                    items: {},
                },
                tools: { type: 'array', items: { type: 'string' }, description: '需要调用的工具/技能' },
                scope: { type: 'string', enum: ['private', 'shared'], description: '资产范围：shared 表示团队共享。共享成员注册共享流程时会被协同层拦下并登记待审批草稿' },
            },
            required: ['name'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const plan = await design({
                    name: str(args?.name),
                    trigger: str(args?.trigger),
                    inputs: Array.isArray(args?.inputs) ? args.inputs : [],
                    phases: phaseList(args?.phases),
                    tools: Array.isArray(args?.tools) ? args.tools : [],
                    scope: str(args?.scope),
                });
                const lines = ['流程草案：' + (plan.name || '（未命名）'), '触发：' + (plan.trigger || '（未填写）')];
                if (plan.inputs.length > 0)
                    lines.push('输入：' + plan.inputs.join('、'));
                lines.push('阶段：');
                plan.phases.forEach((phase, index) => {
                    const owner = phase.owner === '' ? '' : '［' + phase.owner + '］';
                    lines.push('  ' + (index + 1) + '. ' + owner + phase.title + (phase.exit === '' ? '' : '（出口：' + phase.exit + '）'));
                });
                if (plan.tools.length > 0)
                    lines.push('所需工具：' + plan.tools.join(' / '));
                lines.push('资产范围：' + (plan.scope === 'shared' ? '共享（需工作区所有者审批）' : '私有'));
                if (plan.warnings.length > 0)
                    lines.push('待补：' + plan.warnings.join('；'));
                lines.push(plan.ready ? '草案可注册：确认后调用 workflow_create（同名已存在需 replace=true）。' : '草案不完整，补齐后再注册。');
                return { ok: plan.ready, message: lines.join('\n'), detail: plan };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_create',
        description: '把已确认的草案注册为流程（写磁盘注册表）。同名流程默认拒绝，replace=true 才覆盖。注册后可用 workflow_start 启动。',
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: '流程名称' },
                trigger: { type: 'string', description: '触发场景' },
                inputs: { type: 'array', items: { type: 'string' }, description: '所需输入' },
                phases: { type: 'array', description: '阶段列表', items: {} },
                tools: { type: 'array', items: { type: 'string' }, description: '所需工具' },
                scope: { type: 'string', enum: ['private', 'shared'], description: '资产范围：shared 表示团队共享，需工作区所有者审批' },
                replace: { type: 'boolean', description: '同名流程已存在时是否覆盖（默认 false）' },
            },
            required: ['name'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await create({
                    name: str(args?.name),
                    trigger: str(args?.trigger),
                    inputs: Array.isArray(args?.inputs) ? args.inputs : [],
                    phases: phaseList(args?.phases),
                    tools: Array.isArray(args?.tools) ? args.tools : [],
                    scope: str(args?.scope),
                    replace: args?.replace === true,
                });
                return {
                    ok: true,
                    message: (result.created ? '已注册流程「' : '已更新流程「') +
                        result.workflow.name +
                        '」（' +
                        result.workflow.id +
                        '，' +
                        result.workflow.phases.length +
                        ' 个阶段）。',
                    detail: { workflow: result.workflow, created: result.created },
                };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_list',
        description: '列出已注册的流程（名称、触发场景、阶段数与阶段名）。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const view = await snapshot(statePath());
            if (view.workflows.length === 0) {
                return { ok: false, message: '还没有注册任何流程。用 workflow_design 出草案，确认后 workflow_create 注册。', detail: view };
            }
            const lines = ['已注册 ' + view.workflows.length + ' 个流程：'];
            for (const item of view.workflows) {
                lines.push('- ' + item.name + '（' + item.id + '，' + item.phaseCount + ' 阶段）：' + item.phases.map((phase) => phase.title).join(' → '));
            }
            if (view.current !== undefined)
                lines.push('运行中：' + view.current.workflowName + ' 阶段 ' + view.current.progress);
            return { ok: true, message: lines.join('\n'), detail: view };
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_start',
        description: '启动一个已注册流程（传流程 id 或名称），进入第 1 阶段。默认只允许一个运行中的流程；确有并行需要时传 parallel: true（多条运行会同时存在，用 runId 区分推进）。',
        parameters: {
            type: 'object',
            properties: {
                workflow: { type: 'string', description: '流程 id 或名称' },
                parallel: { type: 'boolean', description: '允许与已有运行并行（默认 false）' },
            },
            required: ['workflow'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args, exec) {
            try {
                const key = str(args?.workflow);
                if (key === '')
                    throw new Error('需要 workflow（流程 id 或名称）');
                const result = await startRun(key, { parallel: args?.parallel === true, startedBy: actorOf(exec) });
                const phase = result.workflow.phases[0];
                return {
                    ok: true,
                    message: '已进入流程「' + result.workflow.name + '」第 1/' + result.workflow.phases.length + ' 阶段：' + (phase?.title ?? '') +
                        (phase?.exit ? '\n出口条件：' + phase.exit : ''),
                    detail: { run: result.run, workflow: result.workflow },
                };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_advance',
        description: '推进当前流程一个阶段：记录本阶段出口（note），进入下一阶段；越过最后阶段即完成。只能一步一步推进，不能跳阶段。',
        parameters: {
            type: 'object',
            properties: {
                note: { type: 'string', description: '本阶段的产出/出口说明' },
                phaseIndex: { type: 'number', description: '目标阶段下标（只接受当前+1，用于防跳步）' },
                runId: { type: 'string', description: '并行运行时指定推进哪一条运行（缺省=最近一条运行中的）' },
                artifacts: { type: 'array', items: { type: 'string' }, description: '本阶段产物：文件路径 / 链接 / 测试输出（出口要求证据时必填）' },
                force: { type: 'boolean', description: '出口要求证据但确实没有时的强制通过（会记日志）' },
                checks: { type: 'boolean', description: '阶段写了结构化验收点（exitChecks）时，逐条确认后传 true' },
                handoff: { type: 'boolean', description: '这条运行不是你起的、确实由你接手推进时置 true' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args, exec) {
            try {
                const result = await advanceRun({
                    note: str(args?.note),
                    phaseIndex: typeof args?.phaseIndex === 'number' ? args.phaseIndex : undefined,
                    runId: str(args?.runId),
                    artifacts: args?.artifacts,
                    checks: args?.checks === true,
                    force: args?.force === true,
                    handoff: args?.handoff === true,
                    actor: actorOf(exec),
                });
                if (result.finished) {
                    return { ok: true, message: '流程「' + result.workflow.name + '」已完成。', detail: result };
                }
                const phase = result.workflow.phases[result.run.phaseIndex];
                return {
                    ok: true,
                    message: '已进入第 ' + (result.run.phaseIndex + 1) + '/' + result.workflow.phases.length + ' 阶段：' + (phase?.title ?? '') +
                        (phase?.exit ? '\n出口条件：' + phase.exit : ''),
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_skip',
        description: '整段跳过当前阶段并进入下一阶段（不记录出口），必须写原因。用于某阶段本轮确实不适用；与 advance 的区别是「这一步不做」而不是「做完了」。',
        parameters: {
            type: 'object',
            properties: {
                note: { type: 'string', description: '跳过原因（必填，会记进运行日志）' },
                runId: { type: 'string', description: '并行运行时指定哪一条运行' },
                handoff: { type: 'boolean', description: '这条运行不是你起的、确实由你接手时置 true' },
            },
            required: ['note'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args, exec) {
            try {
                const result = await skipRun({ note: str(args?.note), runId: str(args?.runId), handoff: args?.handoff === true, actor: actorOf(exec) });
                if (result.finished) {
                    return { ok: true, message: '跳过「' + result.skipped + '」后流程「' + result.workflow.name + '」已完成。', detail: result };
                }
                const phase = result.workflow.phases[result.run.phaseIndex];
                return {
                    ok: true,
                    message: '已跳过「' + result.skipped + '」，进入第 ' + (result.run.phaseIndex + 1) + '/' + result.workflow.phases.length + ' 阶段：' + (phase?.title ?? ''),
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_back',
        description: '把当前流程回退一个阶段（退回上一阶段重做），记录回退原因。只能退一格，第 1 阶段不能回退。',
        parameters: {
            type: 'object',
            properties: {
                note: { type: 'string', description: '回退原因 / 需要重做什么' },
                handoff: { type: 'boolean', description: '这条运行不是你起的、确实由你接手时置 true' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args, exec) {
            try {
                const result = await backRun({ note: str(args?.note), handoff: args?.handoff === true, actor: actorOf(exec) });
                const phase = result.workflow.phases[result.run.phaseIndex];
                return {
                    ok: true,
                    message: '已回退到第 ' + (result.run.phaseIndex + 1) + '/' + result.workflow.phases.length + ' 阶段：' + (phase?.title ?? '') +
                        (phase?.exit ? '\n出口条件：' + phase.exit : ''),
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_abort',
        description: '中止当前运行中的流程并记录原因。中止后可以启动下一个流程。',
        parameters: {
            type: 'object',
            properties: { reason: { type: 'string', description: '中止原因' } },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const run = await abortRun(str(args?.reason));
                return { ok: true, message: '已中止流程「' + run.workflowName + '」（停在阶段 ' + (run.phaseIndex + 1) + '）。', detail: run };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_remove',
        description: '从注册表删除一条流程（按 id 或名称）。运行中的流程必须先 workflow_abort；该流程的历史运行记录一并清理。',
        parameters: {
            type: 'object',
            properties: { workflow: { type: 'string', description: '流程 id 或名称' } },
            required: ['workflow'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await removeWorkflow(str(args?.workflow));
                return {
                    ok: true,
                    message: '已删除流程「' + result.removed.name + '」（' + result.removed.id + '），同时清掉 ' + String(result.runs) + ' 条历史运行。',
                    detail: result,
                };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_status',
        description: '读取流程运行状态：当前流程与阶段、进度、最近日志、以及注册表位置。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const view = await snapshot(statePath());
            const lines = [];
            if (view.current === undefined) {
                lines.push('当前没有运行中的流程。');
            }
            else {
                lines.push('运行中：' + view.current.workflowName + '（' + view.current.status + '）');
                lines.push('进度：' + view.current.progress + (view.current.phase ? ' 当前阶段：' + view.current.phase.title : ''));
                if (view.current.phase?.exit)
                    lines.push('出口条件：' + view.current.phase.exit);
            }
            if (view.recentRuns.length > 0) {
                lines.push('最近运行：' + view.recentRuns.map((run) => run.workflowName + '/' + run.status).join('、'));
            }
            lines.push('注册表文件：' + view.path);
            return { ok: true, message: lines.join('\n'), detail: view };
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_run',
        description: '看一条运行的完整时间线：每个阶段什么时候进的、什么时候过的、跳过还是卡住、出口说明写了什么。不传 runId 时取最近一条。只读。',
        parameters: {
            type: 'object',
            properties: { runId: { type: 'string', description: '运行 id（run-…）；省略则取最近一条' } },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const view = await runDetail({ runId: args?.runId });
                const lines = [
                    view.run.workflowName + '（' + view.run.status + '）' + view.run.progress + ' · 起于 ' + view.run.startedAt,
                ];
                for (const row of view.phases) {
                    const mark = row.state === 'passed' ? '✅' : row.state === 'current' ? '▶️' : row.state === 'skipped' ? '⏭' : '·';
                    const owner = row.owner === '' ? '' : '［' + row.owner + '］';
                    lines.push(mark + ' ' + String(row.index + 1) + '. ' + owner + row.title + (row.note ? ' — ' + row.note : ''));
                }
                return { ok: true, message: lines.join('\n'), detail: view };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_clone',
        description: '复制一条流程（阶段、负责人、出口条件全带上），默认名字加「（副本）」。不传 to 时自动起名。',
        parameters: {
            type: 'object',
            properties: {
                from: { type: 'string', description: '源流程 id 或名称' },
                to: { type: 'string', description: '新流程名称（可省略）' },
            },
            required: ['from'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await cloneWorkflow({ from: args?.from, to: args?.to });
                return { ok: true, message: '已复制为「' + result.name + '」（' + result.id + '，' + String(result.phaseCount) + ' 个阶段）', detail: result };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_export',
        description: '把流程导出成可搬运的 JSON（名称、触发场景、输入、阶段、负责人、出口条件、资产范围；不含运行记录）。',
        parameters: {
            type: 'object',
            properties: { ids: { type: 'array', items: { type: 'string' }, description: '要导出的流程 id 列表；省略导出全部' } },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await exportWorkflows(args?.ids);
                return { ok: true, message: '已导出 ' + String(result.workflows.length) + ' 条流程（' + result.workflows.map((item) => item.name).join('、') + '）', detail: result };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_import',
        description: '导入 workflow_export 产出的 JSON。重名处理：mode=skip（默认）/ rename / overwrite。',
        parameters: {
            type: 'object',
            properties: {
                payload: { description: '导出对象、数组或 JSON 字符串（{workflows:[...]} 也可）' },
                mode: { type: 'string', enum: ['skip', 'rename', 'overwrite'], description: '重名策略，默认 skip' },
            },
            required: ['payload'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await importWorkflows({ payload: args?.payload, mode: args?.mode });
                const lines = ['导入 ' + String(result.imported.length) + ' 条：' + result.imported.map((item) => item.name).join('、')];
                if (result.issues.length > 0)
                    lines.push('跳过 ' + String(result.issues.length) + ' 条：' + result.issues.join('；'));
                return { ok: result.ok, message: lines.join('\n'), detail: result };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_templates',
        description: '列出内置的基线流程模板（需求到验收 / 评审流 / 发布流）。不带参数看全部；带 key 返回可直接注册的骨架。',
        parameters: { type: 'object', properties: { key: { type: 'string', description: '模板 key：delivery / review / release' } }, additionalProperties: false },
        output: textOutput(),
        async execute(args) {
            try {
                if (str(args?.key) !== '') {
                    const picked = templateOf(str(args?.key));
                    return { ok: true, message: '模板「' + picked.template.label + '」：' + picked.template.note, detail: { template: picked.template } };
                }
                const all = templates();
                return {
                    ok: true,
                    message: '共 ' + all.templates.length + ' 个模板：' + all.templates.map((item) => item.key + '（' + item.label + '）').join('、'),
                    detail: { templates: all.templates },
                };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_versions',
        description: '列出某条流程的版本快照（每次注册/覆盖前自动留一份，最多 20 份）。只读。',
        parameters: { type: 'object', properties: { workflow: { type: 'string', description: '流程 id 或名称' } }, required: ['workflow'], additionalProperties: false },
        output: textOutput(),
        async execute(args) {
            try {
                const list = await versionsOf(str(args?.workflow));
                const lines = list.length === 0 ? ['还没有版本快照（新建流程时才会产生第一份）'] : list.map((item) => '· ' + item.version + '  ' + item.reason + '  ' + String(item.phaseCount) + ' 阶段  ' + item.savedAt);
                return { ok: true, message: lines.join('\n'), detail: { versions: list } };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_rollback',
        description: '把流程回滚到某个版本快照（回滚前会先给当前定义留一份快照）。',
        parameters: {
            type: 'object',
            properties: {
                workflow: { type: 'string', description: '流程 id 或名称' },
                version: { type: 'string', description: '版本号（来自 workflow_versions）' },
            },
            required: ['workflow', 'version'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await rollbackWorkflow({ workflow: args?.workflow, version: args?.version });
                return { ok: true, message: '已回滚「' + result.name + '」到版本 ' + result.version + '（' + String(result.phaseCount) + ' 阶段）', detail: result };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_route',
        description: '这句话该走哪条流程：按名称/触发词/阶段名匹配已有流程，返回候选与得分。只是建议。',
        parameters: {
            type: 'object',
            properties: { text: { type: 'string', description: '一句话描述要做的事' }, limit: { type: 'number', description: '返回条数，默认 3' } },
            required: ['text'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const result = await routeWorkflows(args?.text, typeof args?.limit === 'number' ? args.limit : 3);
                if (result.hits.length === 0)
                    return { ok: true, message: '没有匹配的流程；可以先去 workflow_list 看看现有流程，或用 workflow_design 新建。', detail: result };
                return {
                    ok: true,
                    message: result.hits.map((hit, index) => String(index + 1) + '. ' + hit.name + '（' + hit.score + '）').join('\n'),
                    detail: { hits: result.hits },
                };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'workflow_stats',
        description: '按流程统计：跑了多少次、平均耗时、哪些阶段最常被跳过、有没有卡住的运行。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            try {
                const data = await stats();
                const lines = data.workflows.map((item) => {
                    const skip = item.skippedPhases.length === 0 ? '' : '，常跳过：' + item.skippedPhases.map((row) => row.title + '×' + String(row.count)).join('、');
                    return '· ' + item.name + '：跑过 ' + String(item.runs) + ' 次（完成 ' + String(item.done) + ' / 中止 ' + String(item.aborted) + '），平均 ' + String(item.avgMinutes) + ' 分钟' + skip + (item.stale ? ' · ⚠️ 有运行超过 24 小时没动' : '');
                });
                return { ok: true, message: lines.length === 0 ? '还没有流程' : lines.join('\n'), detail: data };
            }
            catch (error) {
                return { ok: false, message: message(error) };
            }
        },
    }));
    if (skipped.length > 0)
        console.warn('[plugin-workflow] 已跳过被占用的工具名：' + skipped.join(', '));
    return () => {
        for (const dispose of disposers)
            dispose();
    };
}
export { getWorkflow };

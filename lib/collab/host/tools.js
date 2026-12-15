import { readState } from './store.js';
import { auditCsv, auditRows, clearDecided, clearDenials, configure, decide, login, logout, requestApproval, snapshot, warmCache } from './service.js';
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
export function registerTools(tools) {
    const disposers = [];
    // 每个工具单独 try/catch：一个名字被占用不能让同批工具一起回滚
    const safeRegister = (definition) => {
        try {
            return tools.register(definition);
        }
        catch (error) {
            console.warn('[plugin-collab] 工具名被占用，已跳过：' + definition.name + '（' + (error instanceof Error ? error.message : String(error)) + '）');
            return () => { };
        }
    };
    disposers.push(safeRegister({
        name: 'suite_collab_login',
        description: '用安全账号登录，登录成功后角色直接变成 owner（最高权限：能改身份与授权范围、裁决审批、清审批单、调 plugin_manager 等所有者保留操作）。这是「切成共享成员后从面板里改不回来」的回归通道：不需要关开插件。账号密码不对会失败，不会改任何状态。',
        parameters: {
            type: 'object',
            properties: {
                account: { type: 'string', description: '安全账号名' },
                password: { type: 'string', description: '安全账号密码' },
            },
            required: ['account', 'password'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            try {
                const next = await login({ account: String(args?.account ?? ''), password: String(args?.password ?? '') });
                return {
                    ok: true,
                    message: '已用安全账号「' + next.security.account + '」登录：当前角色 ' + next.identity.role + '（最高权限，可以改工作区所有者的设置）。',
                    detail: { identity: next.identity, security: next.security },
                };
            }
            catch (error) {
                return { ok: false, message: '登录失败：' + (error instanceof Error ? error.message : String(error)) };
            }
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_collab_logout',
        description: '退出安全账号：只清掉登录时间，不改角色。要真正降成共享成员，请显式调 suite_collab_configure 改 role。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const next = await logout();
            return {
                ok: true,
                message: '已退出安全账号（角色仍是 ' + next.identity.role + '）。要改成共享成员，请显式调 suite_collab_configure 把 role 设为 member。',
                detail: { identity: next.identity, security: next.security },
            };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_collab_status',
        description: '读取协同层当前状态：本机成员署名、角色（owner/member/未配置）、工作区授权范围、待审批草稿数量与明细、最近被门禁拒绝的调用。只读，不修改任何东西。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const state = await warmCache();
            const view = snapshot(state);
            const lines = [
                '角色：' + view.identity.role + (view.identity.rawRole && view.identity.rawRole !== view.identity.role ? '（原始值：' + view.identity.rawRole + '）' : ''),
                '成员署名：' + (view.identity.member || '（未配置）'),
                '工作区：' + (view.identity.workspace || '（未配置）'),
                '授权范围：' + (view.scope.roots.length ? view.scope.roots.join('、') : '（未配置）'),
                '豁免会话：' + (view.identity.exemptSessions.length ? view.identity.exemptSessions.join('、') : '无'),
                '审批：待处理 ' + view.approvals.counts.pending + ' / 已批准 ' + view.approvals.counts.approved + ' / 已驳回 ' + view.approvals.counts.rejected,
            ];
            for (const item of view.approvals.pending)
                lines.push('- [待审批] ' + item.id + ' · ' + item.title);
            if (view.denials.length) {
                lines.push('最近被拒：');
                for (const item of view.denials.slice(0, 5))
                    lines.push('- ' + item.at + ' · ' + item.tool + ' · ' + item.code);
            }
            if (view.identity.role === 'unconfigured')
                lines.push('', '提示：角色未配置，门禁当前不生效。请先确认身份（owner / member）与工作区授权范围。');
            return { ok: true, message: lines.join('\n'), detail: view };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_collab_configure',
        description: '配置协同层身份与授权范围（所有者保留操作）：成员署名、角色（owner=工作区所有者 / member=共享成员，留空=不启用门禁）、工作区路径、可写范围 roots（绝对路径数组）。共享成员调用会被门禁拒绝。',
        parameters: {
            type: 'object',
            properties: {
                member: { type: 'string', description: '本机成员署名，写共享层时使用' },
                role: { type: 'string', description: 'owner / member；留空字符串表示不启用门禁' },
                workspace: { type: 'string', description: '工作区标识或路径' },
                roots: { type: 'array', items: { type: 'string' }, description: '共享成员可写的根路径（绝对路径）' },
                exemptSessions: {
                    type: 'array',
                    items: { type: 'string' },
                    description: '豁免会话 ID（这些会话始终按所有者放行，本机调试用；留空表示不豁免）',
                },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const view = await configure(args ?? {});
            return {
                ok: true,
                message: '已更新。角色：' + view.identity.role + '；成员：' + (view.identity.member || '未配置') +
                    '；授权范围：' + (view.scope.roots.length ? view.scope.roots.join('、') : '未配置'),
                detail: view,
            };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_collab_request',
        description: '登记一条待审批请求（共享成员提，所有者审）。用于共享知识库/工作流/智能体等资产的发布申请：写明 kind（如 kb_create/agent_create）、标题与详情，返回审批单 id。',
        parameters: {
            type: 'object',
            properties: {
                kind: { type: 'string', description: '动作类型，如 kb_create / workflow_create / agent_create' },
                title: { type: 'string', description: '一句话说明申请什么' },
                detail: { type: 'object', additionalProperties: true, description: '附带的细节（目标名称、路径、期望范围等）' },
            },
            required: ['title'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const created = await requestApproval({
                kind: args?.kind,
                title: String(args?.title ?? ''),
                detail: args?.detail ?? null,
            });
            return {
                ok: true,
                message: '已登记待审批草稿：' + created.approval.id + ' · ' + created.approval.title + '。批准后重试原调用即可生效。',
                detail: created.approval,
            };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_collab_decide',
        description: '裁决一条待审批草稿（所有者保留操作）：approve=批准并允许原调用重试生效，reject=驳回。',
        parameters: {
            type: 'object',
            properties: {
                id: { type: 'string', description: '审批单 id（ap-…）' },
                action: { type: 'string', enum: ['approve', 'reject'], description: 'approve 或 reject' },
                note: { type: 'string', description: '可选备注，写入审批单' },
            },
            required: ['id', 'action'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const view = await decide({ id: String(args?.id ?? ''), action: args?.action === 'reject' ? 'reject' : 'approve', note: args?.note });
            return { ok: true, message: '已处理 ' + args?.id + '：' + args?.action, detail: view };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_collab_clear_approvals',
        description: '清掉「已裁决」的审批单（approved / rejected），待审批的一律保留。用于清理演练与历史记录。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const view = await clearDecided();
            return { ok: true, message: '已清空已裁决的审批单（待审批保留）', detail: view };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_collab_clear_denials',
        description: '清空协同层的「最近被门禁拒绝的调用」记录（不影响审批单）。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const view = await clearDenials();
            return { ok: true, message: '已清空拒绝日志', detail: view };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_collab_audit',
        description: '导出协同层审计：审批单（谁申请、批/驳、谁裁决）+ 拒绝日志（哪个工具被哪条规则拦下）。只读。',
        parameters: {
            type: 'object',
            properties: {
                format: { type: 'string', enum: ['rows', 'csv'], description: 'rows=结构化行（默认），csv=带表头的 CSV 文本' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const format = String(args?.format ?? 'rows');
            const current = await readState();
            const rows = auditRows(current);
            if (format === 'csv') {
                return { ok: true, message: '共 ' + rows.length + ' 行审计。CSV（可存成 .csv 用 Excel 打开）：\n' + auditCsv(current), detail: { count: rows.length } };
            }
            if (rows.length === 0)
                return { ok: true, message: '还没有任何审批或拒绝记录。', detail: { count: 0, rows: [] } };
            const lines = rows.slice(0, 40).map((row) => '· ' + row.at + '  ' + (row.type === 'approval' ? '审批/' + row.status : '拒绝/' + row.kind) + '  ' + row.id + '  ' + row.title);
            const more = rows.length > 40 ? '\n… 还有 ' + (rows.length - 40) + ' 行（用 format: csv 取全量）' : '';
            return { ok: true, message: '共 ' + rows.length + ' 行审计（最新在前）：\n' + lines.join('\n') + more, detail: { count: rows.length, rows } };
        },
    }));
    return () => {
        for (const dispose of disposers.reverse())
            dispose();
    };
}

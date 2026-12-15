import { readState, updateState } from './store.js';
import { listPublishable, publish } from './publish.js';
import { connect, pull, pullAll, sync, testClients, testPeer } from './consumer.js';
const RESULT_SCHEMA = {
    type: 'object',
    properties: { ok: { type: 'boolean' }, message: { type: 'string' }, detail: {} },
    required: ['ok', 'message'],
};
function textOutput() {
    return {
        schema: RESULT_SCHEMA,
        render(_args, value) {
            const row = (value ?? {});
            return [{ type: 'text', text: String(row.message ?? '') }];
        },
    };
}
export function registerTools(tools, runtime, apiPrefix) {
    const disposers = [];
    const safeRegister = (definition) => {
        try {
            return tools.register(definition);
        }
        catch (error) {
            console.warn('[dsh-suite-hub] 工具注册失败：' + String(error.message));
            return () => undefined;
        }
    };
    disposers.push(safeRegister({
        name: 'suite_hub_status',
        description: '查看局域网共享枢纽状态：是否在监听、端口、绑定地址、本机局域网地址、已配对设备数、已发布资产数。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const state = await readState();
            const status = runtime.status();
            const lines = [
                '枢纽：' + state.hub.name,
                '监听：' + (status.running ? status.bind + ':' + String(status.port) : '未启动'),
                '已配对设备：' + String(state.tokens.length) + ' 台',
                '已发布资产：' + String(state.assets.length) + ' 个',
                '管理接口：' + apiPrefix,
            ];
            return { ok: true, message: lines.join('\n'), detail: { hub: state.hub, running: status.running } };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_configure',
        description: '设置局域网共享枢纽：名称、端口、绑定地址（127.0.0.1 只有本机能连，0.0.0.0 才对外开放）、是否启用。改动要重启监听才生效。',
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string' },
                port: { type: 'number' },
                bind: { type: 'string', description: '127.0.0.1 或 0.0.0.0' },
                enabled: { type: 'boolean' },
            },
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const input = (args ?? {});
            const next = await updateState((state) => {
                if (typeof input['name'] === 'string' && input['name'].trim() !== '')
                    state.hub.name = input['name'].trim();
                const port = Number(input['port']);
                if (Number.isFinite(port) && port > 0 && port < 65536)
                    state.hub.port = Math.floor(port);
                if (typeof input['bind'] === 'string' && input['bind'].trim() !== '')
                    state.hub.bind = input['bind'].trim();
                if (typeof input['enabled'] === 'boolean')
                    state.hub.enabled = input['enabled'];
                return { ...state.hub };
            });
            return { ok: true, message: '已保存：' + next.name + ' / ' + next.bind + ':' + String(next.port) + '（重启监听后生效）', detail: next };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_pair',
        description: '生成一次性配对码（5 分钟内有效）。同事在使用方输入这串码即可换取 token。',
        parameters: { type: 'object', properties: { label: { type: 'string', description: '给谁用的，例如「小张的笔记本」' } }, additionalProperties: false },
        output: textOutput(),
        async execute(args) {
            const input = (args ?? {});
            const label = typeof input['label'] === 'string' && input['label'].trim() !== '' ? input['label'].trim() : '同事设备';
            const ticket = await runtime.createPairing(label);
            return { ok: true, message: '配对码 ' + ticket.code + '（给「' + ticket.label + '」用，' + ticket.expiresAt + ' 前有效）', detail: ticket };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_tokens',
        description: '列出已配对设备（token 只显示前缀，不显示明文），用于核对谁在用。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const state = await readState();
            if (state.tokens.length === 0)
                return { ok: true, message: '还没有配对的设备', detail: [] };
            const lines = state.tokens.map((item) => item.id + ' | ' + item.label + ' | ' + item.prefix + ' | ' + item.scopes.join(',') + ' | 最近：' + (item.lastSeenAt || '从未'));
            return { ok: true, message: lines.join('\n'), detail: state.tokens.length };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_revoke',
        description: '吊销一台已配对设备的 token，吊销后它立刻失去访问权。',
        parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
        output: textOutput(),
        async execute(args) {
            const input = (args ?? {});
            const id = typeof input['id'] === 'string' ? input['id'].trim() : '';
            const removed = await updateState((state) => {
                const before = state.tokens.length;
                state.tokens = state.tokens.filter((item) => item.id !== id);
                return before !== state.tokens.length;
            });
            return { ok: removed, message: removed ? '已吊销 ' + id : '没有 id 为 ' + id + ' 的 token' };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_publishable',
        description: '列出本机可以发布出去的东西：工作流（按条）、知识库（按分类）、智能体预设（按个）。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const data = await listPublishable();
            const lines = [];
            lines.push('工作流（' + String(data.workflows.length) + '）');
            for (const item of data.workflows)
                lines.push('  · ' + item.key + '｜' + item.title + '｜' + item.detail);
            lines.push('知识库（' + String(data.kb.length) + '，库根 ' + (data.kbRoot || '未绑定') + '）');
            for (const item of data.kb)
                lines.push('  · ' + item.key + '｜' + item.detail);
            lines.push('智能体预设（' + String(data.agents.length) + '）');
            for (const item of data.agents)
                lines.push('  · ' + item.key + '｜' + item.title + '｜' + item.detail);
            return { ok: true, message: lines.join('\n'), detail: data };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_publish',
        description: '把本机资产发布到共享枢纽：工作流传 ids，知识库传分类名，智能体预设传 id。内容变了版本号 +1（指纹相同则不动）。',
        parameters: {
            type: 'object',
            properties: {
                kind: { type: 'string', enum: ['workflow', 'kb', 'agent'] },
                keys: { type: 'array', items: { type: 'string' } },
            },
            required: ['kind', 'keys'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const input = (args ?? {});
            const kind = (input['kind'] === 'kb' || input['kind'] === 'agent' ? input['kind'] : 'workflow');
            const keys = Array.isArray(input['keys']) ? input['keys'].map((item) => String(item)) : [];
            if (keys.length === 0)
                return { ok: false, message: '要发布什么？传 keys' };
            const results = await publish(kind, keys);
            const lines = results.map((item) => (item.ok ? '✅ ' + item.key + ' → v' + String(item.version) : '⛔ ' + item.key + ' 找不到'));
            return { ok: results.every((item) => item.ok), message: lines.join('\n'), detail: results };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_connect',
        description: '作为使用方连到同事的枢纽：给地址与 6 位配对码，换回 token 并保存。',
        parameters: {
            type: 'object',
            properties: {
                url: { type: 'string', description: '例如 http://192.168.3.31:4318' },
                code: { type: 'string', description: '对方生成的 6 位配对码' },
                label: { type: 'string', description: '本机名字，例如「小张的笔记本」' },
            },
            required: ['url', 'code'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const result = await connect((args ?? {}));
            return { ok: true, message: '已连接 ' + result.url + '（' + result.label + '，作用域 ' + result.scopes.join(',') + '）', detail: result };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_remote',
        description: '看对端枢纽发布了哪些资产（需要先 suite_hub_connect）。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const data = await sync();
            if (data.assets.length === 0)
                return { ok: true, message: '对端「' + data.hub + '」还没发布资产', detail: data };
            const lines = data.assets.map((item) => item.kind + '｜' + item.key + '｜' + item.title + '｜v' + String(item.version));
            return { ok: true, message: '对端「' + data.hub + '」发布 ' + String(data.assets.length) + ' 个：\n' + lines.join('\n'), detail: data };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_ping',
        description: '测试使用方与主机的连接是否断开：先拨 /api/hub/ping 验证地址端口，再带 token 拨 /api/hub/whoami 验证配对。只读（会顺手刷新「最近活动」）。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const check = await testPeer();
            return {
                ok: true,
                message: (check.ok ? '连通：' : '不通：') +
                    check.message +
                    (check.url === '' ? '' : '\n对端：' + check.url + (check.hub === '' ? '' : '（' + check.hub + '）') + ' · 延迟 ' + String(check.latencyMs) + ' ms'),
                detail: check,
            };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_clients',
        description: '主机侧检查已配对设备是否断开：按最后一次通过鉴权的时间给出在线/空闲/离线/已过期（客户端面板开着时每 60 秒自动测一次）。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const check = await testClients();
            const lines = check.rows.map((row) => {
                const tail = row.state === 'online' ? '（' + String(row.ageMinutes) + ' 分钟前）' : row.lastSeenAt === '' ? '（从未连接）' : '（' + String(row.ageMinutes) + ' 分钟前）';
                return row.label + '｜' + row.state + '｜' + (row.lastRemote || '未知地址') + tail;
            });
            return {
                ok: true,
                message: check.message + (lines.length === 0 ? '' : '\n' + lines.join('\n')),
                detail: check,
            };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_pull',
        description: '把对端的某个资产拉到本机落地：工作流写进注册表、知识库写进本地库并重建索引、预设生成 bundle 草稿。',
        parameters: {
            type: 'object',
            properties: {
                kind: { type: 'string', enum: ['workflow', 'kb', 'agent'] },
                key: { type: 'string' },
            },
            required: ['kind', 'key'],
            additionalProperties: false,
        },
        output: textOutput(),
        async execute(args) {
            const input = (args ?? {});
            const kind = (input['kind'] === 'kb' || input['kind'] === 'agent' ? input['kind'] : 'workflow');
            const key = typeof input['key'] === 'string' ? input['key'].trim() : '';
            if (key === '')
                return { ok: false, message: '要拉哪个？传 key' };
            const result = await pull(kind, key);
            return { ok: true, message: '已拉取 ' + kind + '/' + key + ' v' + String(result.version) + '：' + result.landed, detail: result };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_pull_all',
        description: '一键拉全部：先同步清单，再把本机没有或版本更低的资产逐条拉下来落地。一条失败不影响其它条。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const result = await pullAll();
            const lines = [
                '对端「' + result.hub + '」共 ' + String(result.total) + ' 个资产：拉了 ' + String(result.pulled.length) + ' 个，已是最新 ' + String(result.unchanged.length) + ' 个' + (result.failed.length === 0 ? '' : '，失败 ' + String(result.failed.length) + ' 个'),
            ];
            for (const item of result.pulled)
                lines.push('✅ ' + item.kind + '/' + item.key + ' v' + String(item.version) + '：' + item.landed);
            for (const item of result.failed)
                lines.push('⛔ ' + item.kind + '/' + item.key + '：' + item.reason);
            return { ok: result.ok, message: lines.join('\n'), detail: result };
        },
    }));
    disposers.push(safeRegister({
        name: 'suite_hub_suggestions',
        description: '列出同事提交的变更建议（谁提的、针对哪个资产、内容、状态）。只读。',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        output: textOutput(),
        async execute() {
            const state = await readState();
            if (state.suggestions.length === 0)
                return { ok: true, message: '还没有建议', detail: [] };
            const lines = state.suggestions.slice(0, 30).map((item) => item.status + '｜' + item.kind + '/' + item.key + '｜' + item.from + '｜' + item.text.slice(0, 60));
            return { ok: true, message: lines.join('\n'), detail: state.suggestions.length };
        },
    }));
    return disposers;
}

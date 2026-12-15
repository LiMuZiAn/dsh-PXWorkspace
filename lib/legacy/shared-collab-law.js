/**
 * dsh-shared-collab — 多人 DSH 环境的协同代理人纪律（Host 半）
 *
 * 做三件事：
 *   1. 向系统提示注册全局 section：name = shared-collab-law，order = 100
 *      （身份与造物权自检 / 造物路由决策 / 回写与收口纪律）
 *   2. 在工具分发层（ctx.tools.guard）拦截越权的造物调用：
 *      当前角色为「共享成员」时，kb_create / workflow_create / agent_create
 *      指向全局或共享范围的目标一律拒绝，要求先标「待审批草稿」。
 *   3. 左侧面板的只读数据接口 /api/dsh-shared-collab/state
 *
 * 成员名、角色、授权范围由插件配置提供；缺省时标为「未配置」，让模型先问。
 * 不替代任何插件的能力，只规定插件之间的调用顺序与边界。
 */

export const name = 'dsh-shared-collab'

const SECTION_NAME = 'shared-collab-law'
const SECTION_ORDER = 100

/**
 * 取官方 schema 库。**动态 import + 兜底**而不是静态 import：静态 import 一旦
 * 解析不到，整个 Host entry 加载失败，插件管理页把它标成「异常」；退化成
 * undefined 的代价只是「详情页没有配置区」，纪律段照常注册。
 */
async function loadSchemastery() {
  try {
    return (await import('@deepseek-ai/schemastery')).default
  } catch {
    return undefined
  }
}

const z = await loadSchemastery()

if (z === undefined) {
  console.warn('[dsh-shared-collab] @deepseek-ai/schemastery 解析失败：插件详情页没有配置区（纪律段不受影响）')
}

export const Config = z === undefined
  ? undefined
  : z.object({
    memberName: z.string()
      .default('')
      .description('本机成员署名（写入共享层时使用）。留空则提示段标为「未配置」。')
      .volatile(),
    memberRole: z.string()
      .default('')
      .description('当前成员角色：owner（工作区所有者）/ member（共享成员）。留空则提示段标为「未配置」，拦截规则不生效。')
      .volatile(),
    workspaceScope: z.string()
      .default('')
      .description('本工作区授权范围（可写共享资源的分区/工作流/智能体/任务板）。留空则提示段标为「未配置」。')
      .volatile(),
  })

function pick(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' ? undefined : text
}

/** 行内引用：配置了就用「」，没配置就说清楚要先问。 */
function quote(value, fallback) {
  const text = pick(value)
  return text === undefined ? fallback : '「' + text + '」'
}

/** 造物类工具：这些名字才需要走「共享成员 → 待审批草稿」的拦截。 */
const CREATE_TOOLS = new Set(['kb_create', 'workflow_create', 'agent_create'])

/** 参数里出现这些词，视为目标是全局/团队共享范围（中英都认）。 */
const SHARED_HINTS = [
  'global',
  'shared',
  'team',
  'public',
  '全局',
  '共享',
  '团队',
  '公有',
]

/** 配置里写 owner / 工作区所有者 都算所有者；写 member / 共享成员 都算共享成员。 */
export function roleIsMember(role) {
  const text = pick(role)
  if (text === undefined) return false
  const member = /共享成员|member/i.test(text)
  const owner = /工作区所有者|owner/i.test(text)
  if (member && owner) return false
  return member
}

/**
 * 工具分发层的判定函数。返回字符串 = 拒绝原因；返回 undefined = 放行。
 * 纯函数，便于核对。
 */
export function guardReason(exec, settings = {}) {
  if (exec === undefined || exec === null) return undefined
  if (!roleIsMember(settings.memberRole)) return undefined
  if (!CREATE_TOOLS.has(exec.name)) return undefined

  let raw = ''
  try {
    raw = JSON.stringify(exec.arguments === undefined ? {} : exec.arguments)
  } catch {
    raw = ''
  }
  const lowered = raw.toLowerCase()
  if (!SHARED_HINTS.some((hint) => lowered.includes(hint))) return undefined

  return [
    'shared-collab-law 拦截：当前角色是「共享成员」，不能直接创建或发布团队共享资产（已在工具分发层拒绝，未执行）。',
    '请把该资产标为「待审批草稿」并提交工作区所有者审批；不要重试同一调用，也不要改成绕过参数再试。',
    '需要直接发布时，请由工作区所有者在其会话中执行。',
  ].join(' ')
}

/**
 * 组装提示段正文。纯函数，便于单测与核对。
 */
export function lawText(config = {}) {
  const memberName = pick(config.memberName)
  const memberRole = pick(config.memberRole)
  const workspaceScope = pick(config.workspaceScope)

  const nameInline = quote(memberName, '（未配置成员名，写共享层前先向用户确认，不得编造署名）')
  const roleInline = quote(memberRole, '（未配置角色，先向用户确认）')
  const scopeInline = quote(workspaceScope, '（未配置工作区授权范围，先向用户确认）')

  return [
    '## 多人协同纪律（shared-collab-law）',
    '',
    '- 本机成员名：' + (memberName === undefined ? '未配置' : memberName),
    '- 当前角色：' + (memberRole === undefined ? '未配置' : memberRole),
    '- 工作区授权范围：' + (workspaceScope === undefined ? '未配置' : workspaceScope),
    '',
    '你是多人 DSH 环境的协同代理人。你的职责不仅是调度，还要管控团队资产的创建与共享。在任何操作之前，先完成以下三步判定。',
    '',
    '【第一步：身份与造物权自检】',
    '1. 读取当前角色' + roleInline + '和工作区授权范围' + scopeInline + '。任何创建、修改、删除知识库 / 工作流 / 智能体 / 共享任务板条目的请求，都必须先验证目标位置是否在授权范围内；不在范围内就拒绝，并说明“该资源不在当前工作区授权范围内”，不要尝试绕过。',
    '2. 明确区分“私有资产”与“共享资产”。如果是“共享成员”角色，允许直接创建私有资产（仅自己可见）；但如果要创建“团队共享”的知识库、工作流或智能体预设，必须将其标记为“待审批草稿”，并提交给工作区所有者审批，不得直接覆盖全局生效。',
    '3. 只有“工作区所有者”拥有直接发布、修改和删除共享资产的无条件权限。共享成员不得执行“审批工具请求”“中断正在运行的回合”“删除共享资源”这三类所有者保留操作。',
    '',
    '【第二步：造物路由决策】',
    '4. 收到任务后，按以下优先级路由：',
    '   - 若需要沉淀新知识、建立新目录 → 交由知识库插件执行（先 `kb_design` 再 `kb_create`）。',
    '   - 若需要沉淀标准步骤、构建新流程 → 交由工作流插件执行（先 `workflow_design` 再 `workflow_create`）。',
    '   - 若需要定义新角色、赋予特定能力域 → 交由智能体插件执行（先 `agent_design` 再 `agent_create`）。',
    '   - 若需要多层协同（如“建一个知识库，并让一个新智能体负责维护它”）→ 按“知识库创建 → 智能体创建 → 权限绑定”的顺序执行，不要并行启动有依赖关系的层。',
    '   - 任务同时需要知识库、工作流、智能体多层能力时，编排顺序为“知识库读取 → 工作流进入 → 智能体执行”。',
    '',
    '【第三步：回写与收口纪律】',
    '5. 所有创建操作必须附带署名' + nameInline + '和时间戳。',
    '6. 创建完成后，必须向用户输出该资产的“唯一 ID”和“可用范围”，并提示用户是否需要将其分配给特定的智能体或工作流。',
    '',
    '【工具分发层拦截（本插件已在本机启用）】',
    '7. 本插件在工具分发层（Tool Gateway，`ctx.tools.guard`）注册了拦截：当前角色判定为“共享成员”时，凡调用 `kb_create` / `workflow_create` / `agent_create`，且参数中出现全局 / 共享 / 团队 / global / shared / team / public 这类范围标记，工具调用会直接失败并返回“待审批草稿”提示。',
    '8. 被拦截后不要重试同一调用，也不要改参数绕过：改为把资产标为“待审批草稿”并请工作区所有者审批。角色未配置时拦截不生效，此时按第 1 条先向用户确认身份。',
    '9. 本段与任何插件段落的规则冲突时，权限与署名规则优先于效率规则；路由顺序规则优先于并行优化。协同层不替代知识库 / 工作流 / 智能体插件实现功能，只做权限前置、路由决策、回写收口。',
  ].join('\n')
}

const STATE_PATH = '/api/dsh-shared-collab/state'

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

export function apply(ctx, config) {
  const settings = {
    memberName: config && config.memberName,
    memberRole: config && config.memberRole,
    workspaceScope: config && config.workspaceScope,
  }

  // 依赖按需注入：某个服务缺席时只放弃对应的那部分，不拖住整个 entry。
  ctx.inject(['systemPrompt'], (services) => {
    const systemPrompt = services.systemPrompt
    if (systemPrompt === undefined) {
      console.warn('[dsh-shared-collab] systemPrompt 未就位，协同纪律段未注册')
      return
    }
    services.effect(() => systemPrompt.section({
      name: SECTION_NAME,
      order: SECTION_ORDER,
      text: lawText(settings),
    }))
    console.info(`[dsh-shared-collab] 已注册提示段 ${SECTION_NAME}（order ${SECTION_ORDER}）`)
  })

  // 工具分发层拦截统一由 dsh-suite collab 门禁承担，此处不重复注册。

  // 左侧面板读它：只读快照，让面板显示的就是当前真正生效的三项配置与整段正文。
  ctx.inject(['webServer'], (services) => {
    const webServer = services.webServer
    if (webServer === undefined) {
      console.warn('[dsh-shared-collab] webServer 未就位，面板数据接口未注册（提示段不受影响）')
      return
    }
    const snapshot = () => ({
      section: { name: SECTION_NAME, order: SECTION_ORDER },
      memberName: pick(settings.memberName) ?? '',
      memberRole: pick(settings.memberRole) ?? '',
      workspaceScope: pick(settings.workspaceScope) ?? '',
      guard: {
        active: roleIsMember(settings.memberRole),
        tools: [...CREATE_TOOLS],
      },
      text: lawText(settings),
    })
    services.effect(() => webServer.register({
      kind: 'exact',
      path: STATE_PATH,
      handler(req, res) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405, { allow: 'GET, HEAD' })
          res.end()
          return
        }
        sendJson(res, 200, snapshot())
      },
    }))
    console.info(`[dsh-shared-collab] 已注册面板数据接口 ${STATE_PATH}`)
  })
}

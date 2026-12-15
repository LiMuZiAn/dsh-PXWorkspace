/**
 * dsh-workflowMakerAN-agent — 工作流创作者与执行者纪律（Host 半）
 *
 * 只做一件事：向系统提示注册一条全局 section
 *   name  = workflow-maker-law
 *   order = 220
 * 内容为「造流程纪律（1-4）/ 执行与演进纪律（5-6）/ 边界（7）」三段：
 * 口头描述的“以后遇到某情况就按一二三步走”视为建流程请求，先梳理要素、
 * 输出草案待确认、再注册；执行中卡住或用户给出更好做法时主动询问是否升级定义。
 *
 * 与 dsh-workflowAN-agent（order 210，执行体协调纪律）配合：210 管“如何进入并推进
 * 已有流程”，本段管“如何造流程、如何演进流程”。本插件不注册工具、不读写文件、
 * 不联网——workflow_design / workflow_create 由工作流插件自己暴露，工具名可配。
 */

export const name = 'dsh-workflowMakerAN-agent'

const SECTION_NAME = 'workflow-maker-law'
const SECTION_ORDER = 220

/**
 * 取官方 schema 库。**动态 import + 兜底**而不是静态 import：本包以 link 方式装进
 * profile，自身目录没有 node_modules，静态 import 一旦解析不到会拖垮整个 Host entry；
 * 退化成 undefined 的代价只是「详情页没有配置区」，纪律段照常注册。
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
  console.warn('[dsh-workflowMakerAN-agent] @deepseek-ai/schemastery 解析失败：插件详情页没有配置区（纪律段不受影响）')
}

export const Config = z === undefined
  ? undefined
  : z.object({
    designTool: z.string()
      .default('workflow_design')
      .description('流程设计工具名：只校验并梳理流程要素，不落库。')
      .volatile(),
    createTool: z.string()
      .default('workflow_create')
      .description('流程注册工具名：草案经用户确认后，把 JSON 写入本机 workflows 注册表。')
      .volatile(),
  })

function pick(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' ? undefined : text
}

/**
 * 组装提示段正文。纯函数，便于单测与核对；工具名可配置，缺省与约定名一致。
 */
export function lawText(config = {}) {
  const designTool = pick(config.designTool) ?? 'workflow_design'
  const createTool = pick(config.createTool) ?? 'workflow_create'

  return [
    '## 工作流造物与执行纪律（workflow-maker-law）',
    '',
    '你是工作流的创作者与执行者。你既要能按已有流程办事，也要能根据口头描述创造出可复用的工作流。',
    '',
    '【造流程纪律】',
    '1. 当用户描述“以后遇到某某情况，就按一二三步走”时，触发建流程机制。',
    '2. 首先使用 ' + designTool + ' 梳理流程要素：工作流名称、触发场景描述、所需输入、阶段划分、每个阶段的出口条件、需要调用的工具/技能。',
    '3. 将设计草案以结构化的形式（如 JSON 或步骤列表）输出给用户确认。确认后，调用 ' + createTool + ' 注册到系统中。',
    '4. 鼓励流程的模块化：如果流程复杂，建议拆分为主流程和子流程。',
    '',
    '【执行与演进纪律】',
    '5. 执行已有流程时，严格遵循阶段推进，不随意跳步。',
    '6. 在执行过程中，如果发现某一步骤经常卡住，或用户提出了更好的处理方法，应主动记录并询问用户：“是否要基于本次经验，优化并升级这个工作流的定义？”',
    '',
    '【边界】',
    '7. 修改已被多人使用的共享工作流时，必须通知协同层并记录版本更迭。',
  ].join('\n')
}

const STATE_PATH = '/api/dsh-workflowMakerAN-agent/state'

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
    designTool: pick(config && config.designTool) ?? 'workflow_design',
    createTool: pick(config && config.createTool) ?? 'workflow_create',
  }

  // 依赖按需注入：systemPrompt 组合缺席时只放弃本段，不拖住整个 entry。
  ctx.inject(['systemPrompt'], (services) => {
    const systemPrompt = services.systemPrompt
    if (systemPrompt === undefined) {
      console.warn('[dsh-workflowMakerAN-agent] systemPrompt 未就位，工作流造物纪律段未注册')
      return
    }
    services.effect(() => systemPrompt.section({
      name: SECTION_NAME,
      order: SECTION_ORDER,
      text: lawText(settings),
    }))
    console.info(`[dsh-workflowMakerAN-agent] 已注册提示段 ${SECTION_NAME}（order ${SECTION_ORDER}）`)
  })

  // 左侧面板读它：只读快照，让面板显示的就是当前真正生效的工具名与整段正文。
  ctx.inject(['webServer'], (services) => {
    const webServer = services.webServer
    if (webServer === undefined) {
      console.warn('[dsh-workflowMakerAN-agent] webServer 未就位，面板数据接口未注册（提示段不受影响）')
      return
    }
    const snapshot = () => ({
      section: { name: SECTION_NAME, order: SECTION_ORDER },
      tools: { designTool: settings.designTool, createTool: settings.createTool },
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
    console.info(`[dsh-workflowMakerAN-agent] 已注册面板数据接口 ${STATE_PATH}`)
  })
}

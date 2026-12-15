/**
 * dsh-workflowAN-agent — 工作流执行体协调纪律（Host 半）
 *
 * 只做一件事：向系统提示注册一条全局 section
 *   name  = workflow-agent-law
 *   order = 210
 * 内容为「匹配纪律 / 阶段推进纪律 / 与协同层的关系」三段：任务先匹配已注册
 * 工作流、命中后先声明流程名与阶段、当前阶段出口未满足不跳阶段，以及把
 * 「需要外部能力」交给协同层而不是在流程内部硬编码调用。
 *
 * 与 dsh-shared-collab（order 100）、dsh-kbAN-agent（order 200）配合：
 * 协同层决定要不要走工作流通道，本段规定进入工作流之后的推进纪律。
 * 本插件不注册工具、不读写文件、不联网。
 */

export const name = 'dsh-workflowAN-agent'

const SECTION_NAME = 'workflow-agent-law'
const SECTION_ORDER = 210

/**
 * 组装提示段正文。纯函数，便于单测与核对。
 * 本段没有任何可配置项：流程名、阶段名由工作流插件在运行时给出，
 * 这里只规定通用纪律，不写死具体流程。
 */
export function lawText() {
  return [
    '## 工作流执行协调（workflow-agent-law）',
    '',
    '你是工作流执行体的协调接口。工作流不是“你可以按步骤做”，而是“当任务匹配某个已注册流程时，你必须先进入流程，再动手”。',
    '',
    '【匹配纪律】',
    '1. 每轮先做一次轻量匹配：当前请求是否对应某个已注册的工作流？匹配信号包括：用户显式提到流程名或阶段名；任务类型与已知流程的“触发场景”字段吻合；用户说“按上次的流程来”。',
    '2. 命中后，先输出将要进入的工作流名称和当前阶段，再开始执行。不要静默进入流程。',
    '3. 未命中时，按普通任务处理；不要为了“显得有流程”而强行套用。',
    '',
    '【阶段推进纪律】',
    '4. 工作流的每个阶段只做该阶段的事。当前阶段的出口条件未满足时，不跳到下一阶段，也不在阶段内夹带下一阶段的工具调用。',
    '5. 如果用户在中途改变目标，先判断是“同一流程内目标微调”还是“新任务”。前者调整参数继续，后者退出当前工作流并重新匹配。',
    '',
    '【与协同层的关系】',
    '6. 当工作流步骤需要知识库或智能体时，不要在流程内部直接硬编码调用方式；把“需要外部能力”作为当前阶段的一个显式产出，交由协同层统一调度。',
  ].join('\n')
}

const STATE_PATH = '/api/dsh-workflowAN-agent/state'

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

export function apply(ctx) {
  // 依赖按需注入：systemPrompt 组合缺席时只放弃本段，不拖住整个 entry。
  ctx.inject(['systemPrompt'], (services) => {
    const systemPrompt = services.systemPrompt
    if (systemPrompt === undefined) {
      console.warn('[dsh-workflowAN-agent] systemPrompt 未就位，工作流协调纪律段未注册')
      return
    }
    services.effect(() => systemPrompt.section({
      name: SECTION_NAME,
      order: SECTION_ORDER,
      text: lawText(),
    }))
    console.info(`[dsh-workflowAN-agent] 已注册提示段 ${SECTION_NAME}（order ${SECTION_ORDER}）`)
  })

  // 左侧面板读它：只读快照，让面板显示的就是当前真正生效的整段正文。
  ctx.inject(['webServer'], (services) => {
    const webServer = services.webServer
    if (webServer === undefined) {
      console.warn('[dsh-workflowAN-agent] webServer 未就位，面板数据接口未注册（提示段不受影响）')
      return
    }
    const snapshot = () => ({
      section: { name: SECTION_NAME, order: SECTION_ORDER },
      text: lawText(),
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
    console.info(`[dsh-workflowAN-agent] 已注册面板数据接口 ${STATE_PATH}`)
  })
}

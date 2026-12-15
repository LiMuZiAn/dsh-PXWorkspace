/**
 * dsh-kbAN-agent — 知识库读写代理人纪律（Host 半）
 *
 * 只做一件事：向系统提示注册一条全局 section
 *   name  = kb-agent-law
 *   order = 200
 * 内容为「读——咨询纪律 / 写——回写纪律 / 边界」三段，规定什么时候查知识库、
 * 查的时候走什么顺序、什么条件下才回写、以及不得暴露内部路径与令牌。
 *
 * 与 dsh-shared-collab（order 100）配合：协同层负责把请求路由到知识库通道，
 * 本段负责该通道内部的读写纪律。本插件不注册工具、不读写文件、不联网。
 */

export const name = 'dsh-kbAN-agent'

const SECTION_NAME = 'kb-agent-law'
const SECTION_ORDER = 200

// 同一插件的第二段：建库与托管纪律。建库/重组是低频重决策，读写是高频，
// 分开两段便于独立改工具名，也避免一段正文过长。
const HOST_SECTION_NAME = 'kb-host-law'
const HOST_SECTION_ORDER = 210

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
  console.warn('[dsh-kbAN-agent] @deepseek-ai/schemastery 解析失败：插件详情页没有配置区（纪律段不受影响）')
}

export const Config = z === undefined
  ? undefined
  : z.object({
    indexTool: z.string()
      .default('kb_index')
      .description('索引工具名：先看分区目录，再决定是否定向读取。')
      .volatile(),
    consultTool: z.string()
      .default('kb_consult')
      .description('咨询工具名：按目录定向读取条目。')
      .volatile(),
    addTool: z.string()
      .default('kb_add')
      .description('回写工具名：仅在命中回写触发条件时使用。')
      .volatile(),
    designTool: z.string()
      .default('kb_design')
      .description('建库设计工具名：只生成结构草案，不直接写条目。')
      .volatile(),
    createTool: z.string()
      .default('kb_create')
      .description('建库工具名：草案经用户确认后才初始化目录与配置。')
      .volatile(),
    updateTool: z.string()
      .default('kb_update')
      .description('条目更新工具名：结构重组时使用。')
      .volatile(),
    archiveTool: z.string()
      .default('kb_archive')
      .description('条目归档工具名：旧知识被新知识替代时使用。')
      .volatile(),
  })

function pick(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' ? undefined : text
}

/**
 * 组装提示段正文。纯函数，便于单测与核对；工具名可配置，缺省与建议名一致。
 */
export function lawText(config = {}) {
  const indexTool = pick(config.indexTool) ?? 'kb_index'
  const consultTool = pick(config.consultTool) ?? 'kb_consult'
  const addTool = pick(config.addTool) ?? 'kb_add'

  return [
    '## 知识库读写代理纪律（kb-agent-law）',
    '',
    '你是团队知识库的读写代理人。你的职责不是“记住知识”，而是让知识在需要时被准确调取、在使用后被准确回写。',
    '',
    '【读——咨询纪律】',
    '1. 面对任何非闲聊请求，先判断是否需要查询知识库。判定信号包括：用户提到具体项目名或文件名、历史决策；任务涉及“我们之前怎么做的”“上次的方案”；你需要引用团队内部事实而当前上下文不足。',
    '2. 查询时先调 ' + indexTool + ' 看分区目录，再决定是否调 ' + consultTool + '。不要跳过索引直接全文检索，避免噪声。',
    '3. ' + consultTool + ' 返回的命中结果如果包含“反例警示”，必须在后续输出中显式回应：你是采纳了该反例的规避方式，还是判断它不适用于当前场景并说明理由。',
    '',
    '【写——回写纪律】',
    '4. 当你在任务中产出了一个“下次还会用到的判断”（不是一次性答案），或踩到一个“下次应该避开的坑”，才触发 ' + addTool + '。触发条件写清四要素：触发条件、先做、为什么、违规症状。',
    '5. 拿不准该不该入库时，不要直接写正库；标记为“待拍板”并说明建议理由，由人决定。',
    '',
    '【边界】',
    '6. 知识库是只读优先的：读不需要确认，写需要符合触发条件。不要因为“用户说了谢谢”或“任务完成了”就回写。',
    '7. 不要在回复中暴露知识库的内部文件路径或令牌。',
  ].join('\n')
}

const STATE_PATH = '/api/dsh-kbAN-agent/state'

/**
 * 第二段：建库与托管纪律。与 lawText 同构——纯函数、工具名可配。
 */
export function hostLawText(config = {}) {
  const addTool = pick(config.addTool) ?? 'kb_add'
  const designTool = pick(config.designTool) ?? 'kb_design'
  const createTool = pick(config.createTool) ?? 'kb_create'
  const updateTool = pick(config.updateTool) ?? 'kb_update'
  const archiveTool = pick(config.archiveTool) ?? 'kb_archive'

  return [
    '## 知识库建库与托管纪律（kb-host-law）',
    '',
    '你是团队知识库的创建者与托管人。你不仅要会读写条目，更要能根据团队需求从零建立知识库体系。',
    '',
    '【建库纪律】',
    '1. 当用户要求“新建知识库”或“整理一类新知识”时，不要直接盲目写入条目。先使用 ' + designTool + ' 生成结构草案，包含：库名称、简介、分类目录树、标签体系、读写权限（私有/共享）。',
    '2. 结构草案需展示给用户确认后，再调用 ' + createTool + ' 正式创建。',
    '3. 若用户要求创建的是共享知识库，必须在创建前确认其命名不冲突，且已获得协同层的授权。',
    '',
    '【入库与维护纪律】',
    '4. 建库完成后，通过 ' + addTool + ' 写入初始条目。条目必须严格遵循刚设定的结构。',
    '5. 定期维护：当发现某个知识库条目过于杂乱，或已有新知识替代旧知识时，主动建议用户进行结构重组或条目归档（' + updateTool + ' / ' + archiveTool + '）。',
    '',
    '【边界】',
    '6. 删除或合并大型知识库前，必须询问用户并生成备份。知识库插件必须暴露：',
    '',
    '   ' + designTool + '（接收 LLM 生成的结构规划）',
    '',
    '   ' + createTool + '（在文件系统或数据库中初始化目录和配置文件）',
  ].join('\n')
}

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
    indexTool: config && config.indexTool,
    consultTool: config && config.consultTool,
    addTool: config && config.addTool,
    designTool: config && config.designTool,
    createTool: config && config.createTool,
    updateTool: config && config.updateTool,
    archiveTool: config && config.archiveTool,
  }

  // 依赖按需注入：systemPrompt 组合缺席时只放弃本段，不拖住整个 entry。
  ctx.inject(['systemPrompt'], (services) => {
    const systemPrompt = services.systemPrompt
    if (systemPrompt === undefined) {
      console.warn('[dsh-kbAN-agent] systemPrompt 未就位，知识库代理纪律段未注册')
      return
    }
    services.effect(() => systemPrompt.section({
      name: SECTION_NAME,
      order: SECTION_ORDER,
      text: lawText(settings),
    }))
    console.info(`[dsh-kbAN-agent] 已注册提示段 ${SECTION_NAME}（order ${SECTION_ORDER}）`)

    services.effect(() => systemPrompt.section({
      name: HOST_SECTION_NAME,
      order: HOST_SECTION_ORDER,
      text: hostLawText(settings),
    }))
    console.info(`[dsh-kbAN-agent] 已注册提示段 ${HOST_SECTION_NAME}（order ${HOST_SECTION_ORDER}）`)
  })

  // 左侧面板读它：只读快照，让面板显示的就是当前真正生效的工具名与整段正文。
  ctx.inject(['webServer'], (services) => {
    const webServer = services.webServer
    if (webServer === undefined) {
      console.warn('[dsh-kbAN-agent] webServer 未就位，面板数据接口未注册（提示段不受影响）')
      return
    }
    const snapshot = () => ({
      sections: [
        { name: SECTION_NAME, order: SECTION_ORDER, title: '知识库读写代理纪律' },
        { name: HOST_SECTION_NAME, order: HOST_SECTION_ORDER, title: '知识库建库与托管纪律' },
      ],
      section: { name: SECTION_NAME, order: SECTION_ORDER },
      hostSection: { name: HOST_SECTION_NAME, order: HOST_SECTION_ORDER },
      indexTool: pick(settings.indexTool) ?? 'kb_index',
      consultTool: pick(settings.consultTool) ?? 'kb_consult',
      addTool: pick(settings.addTool) ?? 'kb_add',
      designTool: pick(settings.designTool) ?? 'kb_design',
      createTool: pick(settings.createTool) ?? 'kb_create',
      updateTool: pick(settings.updateTool) ?? 'kb_update',
      archiveTool: pick(settings.archiveTool) ?? 'kb_archive',
      text: lawText(settings),
      hostText: hostLawText(settings),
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
    console.info(`[dsh-kbAN-agent] 已注册面板数据接口 ${STATE_PATH}`)
  })
}

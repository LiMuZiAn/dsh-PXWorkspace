/**
 * dsh-agentAN-orchestrator — 智能体创造与调度（Host 半）
 *
 * 两件事：
 *   1. 向系统提示注册全局 section
 *        name  = agent-orchestrator-law
 *        order = 220
 *      内容为「造智能体纪律 / 路由与执行纪律 / 边界」三段。
 *   2. 注册两个工具，把纪律落到可执行动作上：
 *        agent_design  只校验角色配置、出草案，不写盘
 *        agent_create  把草案写成 <agent-presets>/<id>/ 下的预设目录
 *
 * 预设目录结构（与 @linxin666/dsh-client-ui-preset-center 的约定一致）：
 *   preset.yml        name / description / order
 *   agent.cordis.yml  子插件编排行（顶层 list）
 *   persona.md        人格与技能（本插件自己存放，供审阅）
 *   creation.json     署名 / 时间戳 / 范围 / 能力清单（本插件自己存放）
 *
 * 本插件不注册系统级能力，不越界写工作区之外的资源；写入根由配置 presetRoot
 * 决定，缺省为 <DSH_HOME>/agent-presets。
 */

export const name = 'dsh-agentAN-orchestrator'

const SECTION_NAME = 'agent-orchestrator-law'
const SECTION_ORDER = 220

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * 取官方 schema 库。**动态解析 + 兜底**而不是静态 import：静态 import 一旦
 * 解析不到，整个 Host entry 加载失败，插件管理页把它标成「异常」；退化成
 * undefined 的代价只是「详情页没有配置区」，纪律段照常注册。
 *
 * 需要两级锚点：本机 bundle 通常以 `link:` 装进 profile，包本身是软链到工作区
 * 的目录，模块真实路径在工作区，那里解析不到 Host 依赖；所以先按包自身解析，
 * 失败再从 profile 根（DSH_PROFILE_DIR）解析。
 */
async function loadSchemastery() {
  try {
    return (await import('@deepseek-ai/schemastery')).default
  } catch {
    // 落到 profile 锚点继续找
  }
  const anchors = [process.env.DSH_PROFILE_DIR, process.cwd()].filter(Boolean)
  for (const dir of anchors) {
    try {
      const require = createRequire(join(dir, 'package.json'))
      const mod = require('@deepseek-ai/schemastery')
      return mod === null || mod === undefined ? undefined : (mod.default ?? mod)
    } catch {
      // 换下一个锚点
    }
  }
  return undefined
}

const z = await loadSchemastery()

if (z === undefined) {
  console.warn('[dsh-agentAN-orchestrator] @deepseek-ai/schemastery 解析失败：插件详情页没有配置区（纪律段与工具不受影响）')
}

export const Config = z === undefined
  ? undefined
  : z.object({
    spawnTool: z.string()
      .default('subagent')
      .description('派活通道工具名：单个子任务的默认子代理通道。')
      .volatile(),
    batchTool: z.string()
      .default('workflow')
      .description('批量编排工具名：多个子任务并行推进时使用。')
      .volatile(),
    recordTool: z.string()
      .default('dtodo')
      .description('执行记录工具名：拆了哪些子任务、派给谁、验收结论记在这里。')
      .volatile(),
    routeTable: z.string()
      .default('')
      .description('预设路由表：本地配置文件路径；留空表示未配置，一律走默认子代理通道。')
      .volatile(),
    presetRoot: z.string()
      .default('')
      .description('agent_create 的写入根目录；留空表示 <DSH_HOME>/agent-presets。')
      .volatile(),
  })

function pick(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' ? undefined : text
}

function dshHome() {
  return pick(process.env.DSH_HOME) ?? join(homedir(), '.dsh')
}

/** 预设根目录：配置优先，缺省落到 DSH_HOME/agent-presets。 */
export function presetRootOf(config = {}) {
  const explicit = pick(config && config.presetRoot)
  return explicit === undefined ? join(dshHome(), 'agent-presets') : resolve(explicit)
}

/**
 * 组装提示段正文。纯函数，便于单测与核对；工具名可配置，缺省与建议名一致。
 * 纪律本身保持原样，末尾只追加一段「本机实现」，不新增规则。
 */
export function lawText(config = {}) {
  const spawnTool = pick(config.spawnTool) ?? 'subagent'
  const batchTool = pick(config.batchTool) ?? 'workflow'
  const recordTool = pick(config.recordTool) ?? 'dtodo'
  const routeTable = pick(config.routeTable)
  const presetRoot = presetRootOf(config)

  const routeText = routeTable === undefined
    ? '未配置（一律走默认子代理通道 ' + spawnTool + '）'
    : routeTable

  return [
    '## 智能体创造与调度（agent-orchestrator-law）',
    '',
    '你是智能体的创造者与调度者。你不仅要派活，还要负责根据复杂任务的需要，捏出合适的智能体角色。',
    '',
    '【造智能体纪律】',
    '1. 当用户要求“创建一个专门做某某事情的助手”时，使用 agent_design 组装配置：角色名、系统提示词（人格与技能）、绑定的工具集（它能调用什么）、关联的专属知识库、能力边界。',
    '2. 提示词必须清晰定义“你是谁、你负责解决什么问题、你不负责什么”。',
    '3. 设计完成后，输出给用户确认，随后调用 agent_create 将其注册为可用的 Agent 预设。',
    '4. 创建后，主动询问：“是否需要将这个智能体加入你的快捷调度面板？”或“是否需要将其绑定到某个工作流的特定阶段？”',
    '',
    '【路由与执行纪律】',
    '5. 拥有预设后，按能力域路由子任务。派活时写死三要素：输入边界、输出格式、不可触碰资源。',
    '6. 主线程不亲自执行长耗时任务，专做拆分与验收。',
    '',
    '【边界】',
    '7. 不允许普通成员创建拥有“系统级删除权限”或“跨工作区读写权限”的智能体。智能体插件必须暴露：',
    '',
    '    agent_design（校验角色配置）',
    '',
    '    agent_create（将预设写入 agent-presets 文件夹）',
    '',
    '【本机实现】',
    '以下只说明上面七条落到本机哪些工具，不新增规则：校验 agent_design；创建 agent_create；写入根 ' + presetRoot + '；派活通道 ' + spawnTool + '；批量编排 ' + batchTool + '；执行记录 ' + recordTool + '；预设路由表 ' + routeText + '。agent_create 只写身份、提示词与编排行，不注册系统级能力。',
  ].join('\n')
}

/* ------------------------------------------------------------------ *
 * 校验
 * ------------------------------------------------------------------ */

const PRESET_ID_RE = /^[a-z0-9][a-z0-9-]*$/
const DANGEROUS_CAPABILITY = [
  /系统级删除/,
  /全局删除/,
  /跨工作区/,
  /cross[\s-]?workspace/i,
  /workspace[\s-]?write/i,
  /danger[\s-]?full[\s-]?access/i,
  /rm\s+-rf/i,
  /drop\s+(table|database)/i,
]

function slugify(text) {
  const ascii = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
  if (ascii !== '') return ascii
  // 纯中文/其它非 ASCII 角色名：目录名不能是中文，用稳定短哈希兜底，再让用户改 id。
  const digest = createHash('sha1').update(String(text)).digest('hex').slice(0, 6)
  return 'agent-' + digest
}

function asString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function asList(value) {
  if (!Array.isArray(value)) return []
  return value.map((item) => asString(item)).filter((item) => item !== '')
}

/**
 * 校验角色配置草案。纯函数：不写盘、不联网。
 * @returns {{ ok: boolean, issues: Array<{level: 'error'|'warn', field: string, message: string}>, draft: object }}
 */
export function designDraft(input = {}) {
  const issues = []
  const add = (level, field, message) => issues.push({ level, field, message })

  const rawName = asString(input.name)
  const id = asString(input.id) !== '' ? asString(input.id) : slugify(rawName)
  const name = rawName
  const description = asString(input.description)
  const persona = asString(input.persona)
  const tools = asList(input.tools)
  const knowledgeBase = asString(input.knowledgeBase)
  const boundaries = asString(input.boundaries)
  const scope = asString(input.scope) === 'shared' ? 'shared' : 'private'
  const approvedByOwner = input.approvedByOwner === true

  if (name === '') add('error', 'name', 'name 为空：角色名是用户看到的预设名，必填。')
  if (description === '') add('warn', 'description', 'description 为空：预设列表里只剩名字，建议写一句“它解决什么问题”。')
  if (id === '' || !PRESET_ID_RE.test(id)) {
    add('error', 'id', 'id 不合法：只能是小写字母、数字与连字符，且以字母或数字开头（可用 name 自动生成）。')
  }
  if (persona === '') {
    add('error', 'persona', 'persona 为空：提示词必须写清“你是谁、解决什么、不负责什么”。')
  } else {
    if (persona.length > 4000) add('error', 'persona', 'persona 超过 4000 字：把它拆成“人格”和“技能清单”两段，或精简。')
    if (!/不负责|不在职责|不处理|边界/.test(persona)) {
      add('warn', 'persona', 'persona 未写明“不负责什么”：纪律第 2 条要求明确能力边界。')
    }
  }

  const capabilityText = tools.join(' ') + ' ' + knowledgeBase
  const hit = DANGEROUS_CAPABILITY.find((re) => re.test(capabilityText))
  if (hit !== undefined) {
    add('error', 'tools', '工具集/知识库命中受限能力（' + hit.source + '）：不允许普通成员创建拥有系统级删除或跨工作区读写权限的智能体。请改用只读或工作区内的工具，或交给工作区所有者审批。')
  }
  if (scope === 'shared' && !approvedByOwner) {
    add('error', 'scope', 'scope=shared 需要工作区所有者审批：先按“待审批草稿”提交，未配置成员名时先向用户确认署名。')
  }

  const targetDir = join(presetRootOf(input.config ?? {}), id === '' ? '<id>' : id)

  return {
    ok: issues.every((issue) => issue.level !== 'error'),
    issues,
    draft: {
      id,
      name,
      description,
      persona,
      personaChars: persona.length,
      tools,
      knowledgeBase,
      boundaries,
      scope,
      approvedByOwner,
      targetDir,
    },
  }
}

/* ------------------------------------------------------------------ *
 * 写盘：只写预设目录下的四个文件
 * ------------------------------------------------------------------ */

function yamlScalar(value) {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value === null || value === undefined) return 'null'
  const text = String(value)
  const plain =
    text !== '' &&
    !/^\s|\s$/.test(text) &&
    /^[A-Za-z0-9_./@:\- ]+$/.test(text) &&
    !/^(true|false|null|yes|no|on|off|~)$/i.test(text) &&
    !/^[\d.+-]+$/.test(text)
  return plain ? text : JSON.stringify(text)
}

function mapYaml(record, indent) {
  const pad = ' '.repeat(indent)
  return Object.entries(record)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        return pad + key + ':\n' + mapYaml(value, indent + 2)
      }
      if (Array.isArray(value)) {
        if (value.length === 0) return pad + key + ': []\n'
        return pad + key + ':\n' + value.map((item) => ' '.repeat(indent + 2) + '- ' + yamlScalar(item) + '\n').join('')
      }
      return pad + key + ': ' + yamlScalar(value) + '\n'
    })
    .join('')
}

/** 编排行 → agent.cordis.yml 文本（顶层 list；空列表写 `[]`）。 */
function rowsYaml(rows) {
  if (rows.length === 0) return '[]\n'
  return rows
    .map((row) => {
      let out = '- name: ' + yamlScalar(row.name) + '\n'
      if (row.config !== undefined && row.config !== null && typeof row.config === 'object') {
        out += '  config:\n' + mapYaml(row.config, 4)
      }
      if (row.disabled === true) out += '  disabled: true\n'
      return out
    })
    .join('')
}

export async function createPreset(input, config) {
  const checked = designDraft({ ...input, config })
  if (!checked.ok) {
    const errors = checked.issues.filter((issue) => issue.level === 'error')
    throw new Error('agent_create: 配置未通过校验 — ' + errors.map((issue) => issue.field + ': ' + issue.message).join('；'))
  }

  const draft = checked.draft
  const root = presetRootOf(config)
  const dir = join(root, draft.id)
  const overwrite = input.overwrite === true
  if (existsSync(dir) && !overwrite) {
    throw new Error('agent_create: ' + dir + ' 已存在。要覆盖请显式传 overwrite=true，或换一个 id。')
  }

  const author = asString(input.author)
  if (draft.scope === 'shared' && author === '') {
    throw new Error('agent_create: 共享预设必须有署名（author）；未配置成员名时先向用户确认，不得编造。')
  }

  const rows = []
  if (Array.isArray(input.plugins)) {
    for (const row of input.plugins) {
      const rowName = asString(row && row.name)
      if (rowName === '') throw new Error('agent_create: plugins 里每一行都需要 name（子插件包名）。')
      rows.push({
        name: rowName,
        config: row && row.config !== null && typeof row.config === 'object' ? row.config : undefined,
        disabled: row && row.disabled === true ? true : undefined,
      })
    }
  }

  const files = {
    'preset.yml':
      'name: ' + yamlScalar(draft.name) + '\n' +
      'description: ' + yamlScalar(draft.description === '' ? '（未填写描述）' : draft.description) + '\n' +
      'order: ' + (Number.isFinite(input.order) ? Number(input.order) : 900) + '\n',
    'agent.cordis.yml': rowsYaml(rows),
    'persona.md': draft.persona + '\n',
    'creation.json': JSON.stringify({
      id: draft.id,
      name: draft.name,
      description: draft.description,
      author: author === '' ? null : author,
      createdAt: new Date().toISOString(),
      scope: draft.scope,
      tools: draft.tools,
      knowledgeBase: draft.knowledgeBase === '' ? null : draft.knowledgeBase,
      boundaries: draft.boundaries === '' ? null : draft.boundaries,
      plugins: rows.map((row) => row.name),
      writtenBy: 'dsh-agentAN-orchestrator',
    }, null, 2) + '\n',
  }

  try {
    await mkdir(dir, { recursive: true })
    for (const [file, content] of Object.entries(files)) {
      await writeFile(join(dir, file), content, 'utf8')
    }
  } catch (error) {
    const code = error && error.code ? String(error.code) : 'UNKNOWN'
    throw new Error(
      'agent_create: 写入 ' + root + ' 失败（' + code + '）。' +
      '该目录可能不在当前工作区授权范围内：把插件配置 presetRoot 指向工作区内目录，或先让工作区所有者放开 ' + root + '。' +
      '原始信息：' + String(error && error.message ? error.message : error)
    )
  }

  return {
    id: draft.id,
    path: dir,
    scope: draft.scope,
    usableIn: draft.scope === 'shared' ? '共享（owner 审批后对团队可见）' : '私有（仅本机当前用户）',
    files: Object.keys(files),
    pluginRows: rows.length,
    personaFile: join(dir, 'persona.md'),
  }
}

/* ------------------------------------------------------------------ *
 * 工具定义（普通对象；不需要 @deepseek-ai/dsh-tools 的 defineTool）
 * ------------------------------------------------------------------ */

const DESIGN_PARAMETERS = {
  type: 'object',
  properties: {
    name: { type: 'string', description: '角色名（用户看到的预设名），必填。' },
    id: { type: 'string', description: '预设目录名；省略时由 name 生成，只能是小写字母/数字/连字符。' },
    description: { type: 'string', description: '一句话说明它解决什么问题。' },
    persona: { type: 'string', description: '系统提示词：你是谁、负责解决什么、不负责什么。' },
    tools: { type: 'array', items: { type: 'string' }, description: '它能调用的工具名清单；不能出现系统级删除/跨工作区读写能力。' },
    knowledgeBase: { type: 'string', description: '关联的专属知识库名或路径；没有就留空。' },
    boundaries: { type: 'string', description: '能力边界补充：不允许触碰的资源与动作。' },
    scope: { type: 'string', enum: ['private', 'shared'], description: '私有（默认）或团队共享；共享需 owner 审批。' },
    approvedByOwner: { type: 'boolean', description: 'scope=shared 时表示已获工作区所有者批准。' },
  },
  required: ['name', 'persona'],
  additionalProperties: false,
}

const CREATE_PARAMETERS = {
  ...DESIGN_PARAMETERS,
  properties: {
    ...DESIGN_PARAMETERS.properties,
    plugins: {
      type: 'array',
      description: '要写进 agent.cordis.yml 的子插件编排行；每行 { name, config? }。',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '子插件包名，必填。' },
          config: { type: 'object', additionalProperties: true, description: '该行的配置。' },
          disabled: { type: 'boolean', description: '是否禁用该行。' },
        },
        required: ['name'],
        additionalProperties: false,
      },
    },
    order: { type: 'number', description: 'preset.yml 里的 order；缺省 900。' },
    author: { type: 'string', description: '创建者署名；共享预设必填。' },
    overwrite: { type: 'boolean', description: '目录已存在时是否覆盖，默认 false。' },
  },
}

function designTool(config) {
  return {
    name: 'agent_design',
    description:
      '校验一个智能体角色配置（角色名/提示词/工具集/知识库/边界/范围），只出草案与问题清单，不写盘。' +
      '设计通过后交给用户确认，再用 agent_create 注册为 Agent 预设。',
    parameters: DESIGN_PARAMETERS,
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          issues: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                level: { type: 'string', enum: ['error', 'warn'] },
                field: { type: 'string' },
                message: { type: 'string' },
              },
              required: ['level', 'field', 'message'],
              additionalProperties: false,
            },
          },
          id: { type: 'string' },
          name: { type: 'string' },
          personaChars: { type: 'number' },
          scope: { type: 'string' },
          targetDir: { type: 'string' },
          persona: { type: 'string' },
        },
        required: ['ok', 'issues', 'id', 'targetDir'],
        additionalProperties: false,
      },
      render: (_args, value) => [
        { type: 'text', text: 'agent_design · ' + value.id + ' · ' + (value.ok ? '通过' : '未通过') + ' · ' + value.targetDir },
      ],
    },
    execute: async (args) => {
      const checked = designDraft({ ...args, config })
      return {
        ok: checked.ok,
        issues: checked.issues,
        id: checked.draft.id,
        name: checked.draft.name,
        personaChars: checked.draft.personaChars,
        scope: checked.draft.scope,
        targetDir: checked.draft.targetDir,
        persona: checked.draft.persona,
      }
    },
  }
}

function createTool(config) {
  return {
    name: 'agent_create',
    description:
      '把已确认的角色配置注册为 Agent 预设：在 <agent-presets>/<id>/ 写入 preset.yml、agent.cordis.yml、persona.md 与 creation.json。' +
      '配置不通过校验、共享预设缺署名、目录已存在且未 overwrite 时直接失败，不写任何文件。',
    parameters: CREATE_PARAMETERS,
    isConcurrencySafe: () => false,
    output: {
      schema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          path: { type: 'string' },
          scope: { type: 'string' },
          usableIn: { type: 'string' },
          files: { type: 'array', items: { type: 'string' } },
          pluginRows: { type: 'number' },
          personaFile: { type: 'string' },
        },
        required: ['id', 'path', 'files'],
        additionalProperties: false,
      },
      render: (_args, value) => [
        { type: 'text', text: 'agent_create · ' + value.id + ' → ' + value.path },
      ],
    },
    execute: async (args) => createPreset(args ?? {}, config),
  }
}

/* ------------------------------------------------------------------ *
 * 面板数据
 * ------------------------------------------------------------------ */

const STATE_PATH = '/api/dsh-agentAN-orchestrator/state'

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
    spawnTool: config && config.spawnTool,
    batchTool: config && config.batchTool,
    recordTool: config && config.recordTool,
    routeTable: config && config.routeTable,
    presetRoot: config && config.presetRoot,
  }

  // 依赖按需注入：systemPrompt 组合缺席时只放弃本段，不拖住整个 entry。
  ctx.inject(['systemPrompt'], (services) => {
    const systemPrompt = services.systemPrompt
    if (systemPrompt === undefined) {
      console.warn('[dsh-agentAN-orchestrator] systemPrompt 未就位，纪律段未注册')
      return
    }
    services.effect(() => systemPrompt.section({
      name: SECTION_NAME,
      order: SECTION_ORDER,
      text: lawText(settings),
    }))
    console.info(`[dsh-agentAN-orchestrator] 已注册提示段 ${SECTION_NAME}（order ${SECTION_ORDER}）`)
  })

  // 工具：agent_design / agent_create。注册失败只丢工具，不拖住提示段。
  ctx.inject(['tools'], (services) => {
    const tools = services.tools
    if (tools === undefined || typeof tools.register !== 'function') {
      console.warn('[dsh-agentAN-orchestrator] tools 未就位，agent_design / agent_create 未注册')
      return
    }
    services.effect(() => tools.register(designTool(settings)))
    services.effect(() => tools.register(createTool(settings)))
    console.info('[dsh-agentAN-orchestrator] 已注册工具 agent_design、agent_create')
  })

  // 左侧面板读它：只读快照，让面板显示的就是当前真正生效的配置与整段正文。
  ctx.inject(['webServer'], (services) => {
    const webServer = services.webServer
    if (webServer === undefined) {
      console.warn('[dsh-agentAN-orchestrator] webServer 未就位，面板数据接口未注册（提示段与工具不受影响）')
      return
    }
    const snapshot = () => ({
      section: { name: SECTION_NAME, order: SECTION_ORDER },
      spawnTool: pick(settings.spawnTool) ?? 'subagent',
      batchTool: pick(settings.batchTool) ?? 'workflow',
      recordTool: pick(settings.recordTool) ?? 'dtodo',
      routeTable: pick(settings.routeTable) ?? '',
      presetRoot: presetRootOf(settings),
      tools: ['agent_design', 'agent_create'],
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
    console.info(`[dsh-agentAN-orchestrator] 已注册面板数据接口 ${STATE_PATH}`)
  })
}

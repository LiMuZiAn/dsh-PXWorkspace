// dsh-PXWorkspace — 合并后的统一 Host 半
// 下属模块：collab, kb, workflow, agent, hub, team, daily
// 以及从旧独立插件并入的纪律/调度模块（legacy）
import * as collab from './collab/index.js';
import * as kb from './kb/index.js';
import * as workflow from './workflow/index.js';
import * as agent from './agent/index.js';
import * as hub from './hub/index.js';
import * as team from './team/index.js';
import * as daily from './daily/index.js';
import * as workflowLaw from './legacy/workflow-law.js';
import * as workflowMakerLaw from './legacy/workflow-maker-law.js';
import * as kbLaw from './legacy/kb-law.js';
import * as sharedCollabLaw from './legacy/shared-collab-law.js';
import * as agentLaw from './legacy/agent-law.js';

export const name = 'dsh-PXWorkspace';
export const inject = [];

async function loadSchemastery() {
  try {
    const mod = await import('@deepseek-ai/schemastery');
    return mod.default;
  } catch {
    return undefined;
  }
}

async function createConfig() {
  const z = await loadSchemastery();
  if (z === undefined) {
  console.warn('[dsh-PXWorkspace] @deepseek-ai/schemastery 解析失败：插件详情页没有配置区');
    return undefined;
  }
  return z.object({
    memberName: z.string().default('').description('协同：本机成员署名，写共享层时使用').volatile(),
    memberRole: z.string().default('').description('协同：owner=工作区所有者 / member=共享成员；留空则门禁不生效').volatile(),
    workspaceScope: z.string().default('').description('协同：本工作区可写范围；多个用换行或逗号分隔').volatile(),
    name: z.string().default('').description('知识库名称（留空则用磁盘配置）').volatile(),
    root: z.string().default('').description('知识库根绝对路径；留空则未绑定').volatile(),
    permissions: z.string().default('private').description('知识库：private / shared / readonly').volatile(),
    registryRoot: z.string().default('').description('工作流：注册表目录；留空用 $DSH_HOME/dsh-suite').volatile(),
    bundlesRoot: z.string().default('').description('智能体：bundle 输出目录；留空用 $DSH_HOME/dsh-suite/agent-bundles').volatile(),
    hubName: z.string().default('').description('共享枢纽名称').volatile(),
    port: z.number().default(0).description('共享枢纽端口（0=自动）').volatile(),
    bind: z.string().default('').description('共享枢纽绑定地址（127.0.0.1 / 0.0.0.0）').volatile(),
    autoStart: z.boolean().default(true).description('共享枢纽是否自动启动').volatile(),
    designTool: z.string().default('workflow_design').description('流程造物：设计工具名').volatile(),
    createTool: z.string().default('workflow_create').description('流程造物 / 知识库：创建工具名').volatile(),
    indexTool: z.string().default('kb_index').description('知识库纪律：索引工具名').volatile(),
    consultTool: z.string().default('kb_consult').description('知识库纪律：咨询工具名').volatile(),
    addTool: z.string().default('kb_add').description('知识库纪律：回写工具名').volatile(),
    updateTool: z.string().default('kb_update').description('知识库纪律：更新工具名').volatile(),
    archiveTool: z.string().default('kb_archive').description('知识库纪律：归档工具名').volatile(),
    spawnTool: z.string().default('subagent').description('智能体调度：派活通道工具名').volatile(),
    batchTool: z.string().default('workflow').description('智能体调度：批量编排工具名').volatile(),
    recordTool: z.string().default('dtodo').description('智能体调度：执行记录工具名').volatile(),
    routeTable: z.string().default('').description('智能体调度：预设路由表（留空=默认子代理通道）').volatile(),
    presetRoot: z.string().default('').description('智能体调度：预设目录（留空=$DSH_HOME/agent-presets）').volatile(),
  });
}

export const Config = await createConfig();

const MODULES = [
  ['collab', collab],
  ['kb', kb],
  ['workflow', workflow],
  ['agent', agent],
  ['hub', hub],
  ['team', team],
  ['daily', daily],
  ['workflow-law', workflowLaw],
  ['workflow-maker-law', workflowMakerLaw],
  ['kb-law', kbLaw],
  ['shared-collab-law', sharedCollabLaw],
  ['agent-law', agentLaw],
];

export function apply(ctx, config) {
  const safeConfig = config && typeof config === 'object' ? config : {};
  for (const [modName, mod] of MODULES) {
    if (typeof mod.apply !== 'function') {
  console.warn('[dsh-PXWorkspace] 模块 ' + modName + ' 缺少 apply，已跳过');
      continue;
    }
    try {
      mod.apply(ctx, safeConfig);
    } catch (error) {
  console.warn('[dsh-PXWorkspace] 模块 ' + modName + ' apply 失败：' + (error instanceof Error ? error.message : String(error)));
    }
  }
}

export const SUITE_MODULES = MODULES.map(([modName]) => modName);
export default { name, inject, Config, apply };

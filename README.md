# dsh-PXWorkspace

研发工作台 —— 我的工作台统一插件。

合并原 7 个内置插件：collab（协同审批）、kb（知识库）、workflow（工作流）、agent（智能体）、hub（共享枢纽/工作台外壳）、team（团队库管理）、daily（工作日报）；并吸收原 6 个本地关联插件的能力：

- workflowAN（工作流执行协调纪律段）
- workflowMakerAN（工作流造物纪律段）
- kbAN（知识库读写/托管纪律段）
- shared-collab（协同纪律段；工具门禁统一由 collab 模块承担）
- agentAN-orchestrator（智能体造物纪律段 + agent_design / agent_create 工具）
- kb-tools（kb_design / kb_create / kb_update / kb_archive 已由 suite kb 模块覆盖）

## 特性

- 6 个工作台面板：协同审批、知识库、工作流、智能体、团队库、工作日报
- Host 侧 12 个模块、81 个工具、6 段纪律提示，1 个协同门禁
- 面板、工具、纪律段与 HTTP 端点（`/api/dsh-suite-*`、`/api/dsh-*-agent/state`、`/api/dsh-shared-collab/state`）保持兼容
- 数据目录保持 `$DSH_HOME/dsh-suite`，升级不丢数据
- 配置项合并为一个配置区（工具名、协同身份等字段均在 dsh-suite 配置内）

## 源码结构

```
lib/                 客户端与 Host 源码
cordis.patch.yml     插件插入行（id/name = dsh-PXWorkspace）
package.json         包清单
icon.svg             插件图标
dist/                打包好的本地安装包
```

## 安装

1. 使用 `dist/dsh-PXWorkspace-1.0.0.tgz` 安装到 DSH profile 的本地插件目录。
2. 在 profile 的 `package.json` 中加入依赖：
   `"dsh-PXWorkspace": "file:<path>/dsh-PXWorkspace-1.0.0.tgz"`
3. 将 `dsh-PXWorkspace` 加入 `dsh.profile.bundles`。
4. 重启 DSH 或刷新页面，在「我的工作台」中使用。

## 许可

MIT

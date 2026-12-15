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
lib/                          客户端与 Host 源码
cordis.patch.yml              插件插入行（id/name = dsh-PXWorkspace）
package.json                  包清单
market/                       插件市场提交材料
  LiMuZiAn__dsh-PXWorkspace.yml   dsh-market 收录条目模板
icon.svg                      插件图标
dist/                         打包好的本地安装包
```

## 安装

### 在自己/团队的 DSH 中添加

命令行（把 `<profile>` 换成你的 profile 名，例如 `desktop`）：

```sh
# 从 GitHub 安装
dsh plugin --profile <profile> add github:LiMuZiAn/dsh-PXWorkspace

# 或者使用本地 tarball
dsh plugin --profile <profile> add ./dist/dsh-PXWorkspace-1.0.0.tgz
```

也可以在 DSH 的 **插件** 页面点击 **添加插件**，输入包名或来源地址后安装。

GitHub 源码安装需要仓库可被访问，并可在依赖中写 `"dsh-PXWorkspace": "github:LiMuZiAn/dsh-PXWorkspace"`。本包是纯 JS，无需 `prepare` 构建步骤。安装后启用 `dsh-PXWorkspace`，刷新页面或重启 DSH，打开「我的工作台」。

手动安装到指定 profile：

1. 将 `dist/dsh-PXWorkspace-1.0.0.tgz` 放到本地；
2. 在 profile 的 `package.json` 中加入依赖：`"dsh-PXWorkspace": "file:<path>/dsh-PXWorkspace-1.0.0.tgz"`；
3. 将 `dsh-PXWorkspace` 加入 `dsh.profile.bundles`；
4. 重启 DSH 或刷新页面。

### 上架到 dsh-market 社区插件市场

dsh-market 的插件目录来自 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)，不是 dsh-market 本仓库。上架步骤：

1. Fork [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)。
2. 在 `data/plugins/` 下新增 `LiMuZiAn__dsh-PXWorkspace.yml`，内容复制仓库里的 `market/LiMuZiAn__dsh-PXWorkspace.yml`：

   ```yaml
   url: https://github.com/LiMuZiAn/dsh-PXWorkspace
   name: LiMuZiAn/dsh-PXWorkspace
   category: ui
   description:
     en: R&D workbench plugin with six panels for approvals, knowledge base, workflows, agents, team library and daily reports, providing 81 host tools and HTTP endpoints.
     zh: 研发工作台统一插件，提供协同审批、知识库、工作流、智能体、团队库、工作日报六个面板，含 81 个 Host 工具与兼容 HTTP 端点。
   ```

3. 提交 PR。不要手改 awesome-dsh-plugin 的 README（由脚本生成），PR 最多 3 条。
4. 合并后 dsh-market 与官网自动收录（通常一天内）。

提交前检查：

- `package.json` 已声明 `dsh.bundle`（本仓库已声明，指向 `./cordis.patch.yml`）。
- 仓库创建满 1 天，并给仓库添加 `dsh-plugin` topic。
- 插件是真实可用代码，描述与功能一致。
- 可选：在 GitHub Release 附上预构建 tarball，并在条目加 `tarball:`：

  ```yaml
  tarball: https://github.com/LiMuZiAn/dsh-PXWorkspace/releases/download/v1.0.0/dsh-PXWorkspace-1.0.0.tgz
  ```

- 可选：仓库根放 `screenshots.json`，列出 1-8 张 GitHub 托管截图路径。

### 自建 DSH 插件索引（可选）

DSH 也支持「自定义插件索引」：在插件页开启「自定义插件索引」组合包后，到「发现」→「添加索引源」填入索引 JSON 的 https URL。索引格式 1 示例：

```json
{
  "format": 1,
  "title": { "en": "LiMuZiAn plugins", "zh": "LiMuZiAn 插件" },
  "plugins": [
    {
      "name": "dsh-PXWorkspace",
      "title": "PXWorkspace",
      "author": "LiMuZiAn",
      "homepage": "https://github.com/LiMuZiAn/dsh-PXWorkspace#readme",
      "repository": { "url": "https://github.com/LiMuZiAn/dsh-PXWorkspace" },
      "versions": [
        {
          "version": "1.0.0",
          "publishTimestamp": 1797320423,
          "source": {
            "type": "git",
            "url": "https://github.com/LiMuZiAn/dsh-PXWorkspace",
            "commit": "e6dc3b74143fe301a4f4fe7bcc60a4e801e7a055"
          },
          "engines": { "dsh": ">=0.2.0-rc.1" }
        }
      ]
    }
  ]
}
```

把 `index.json` 放到任意 https 静态主机（GitHub Pages 等），把 URL 添加到「发现」的索引源。`commit` 固定到具体提交；更新版本时同步改 `version`、`publishTimestamp` 和 `commit`。

## 许可

MIT

/**
 * 模型侧工具：suite_agent_design / suite_agent_create / suite_agent_list /
 * suite_agent_catalog / suite_agent_remove。
 *
 * 为什么不叫 agent_design / agent_create：这两个名字被宿主内置工具占用，
 * 同名注册会抛错（并回滚同批注册），所以统一加 suite_ 前缀。
 *
 * 纪律：design 只校验出草案；create 才写 bundle 目录，且**不自己安装**——
 * 安装由 plugin_manager 完成，我们会把安装命令原样交回给调用方。
 */
import type { Disposer, ToolsService } from './types.js';
import { type AgentBridge } from './bridge.js';
export declare function registerTools(tools: ToolsService, bridge?: AgentBridge): Disposer;

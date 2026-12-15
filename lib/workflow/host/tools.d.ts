/**
 * 模型侧工具：workflow_design / workflow_create / workflow_list /
 * workflow_start / workflow_advance / workflow_abort / workflow_status。
 *
 * 纪律：design 只出草案不写盘；create 需用户确认；推进只能一步一步来。
 *
 * 每个工具单独 try/catch 注册：一个名字被别的插件占了不能让同批工具一起消失
 * （tools.register 抛错会回滚外层 effect）。
 */
import type { Disposer, ToolsService } from './types.js';
import { getWorkflow } from './service.js';
export declare function registerTools(tools: ToolsService): Disposer;
export { getWorkflow };

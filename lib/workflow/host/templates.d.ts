/**
 * 基线流程模板：不想从零写时先载入一个骨架，再改。
 *
 * 只给结构（阶段 / 出口条件 / 负责人 / 证据要求），不含项目特有的触发词与输入。
 */
export interface PhaseTemplate {
    title: string;
    detail: string;
    exit: string;
    tools: string[];
    owner: string;
    evidence: string;
}
export interface WorkflowTemplate {
    key: string;
    label: string;
    note: string;
    preset: {
        name: string;
        trigger: string;
        inputs: string[];
        phases: PhaseTemplate[];
    };
}
export declare function listTemplates(): WorkflowTemplate[];
export declare function loadTemplate(key: string): WorkflowTemplate;

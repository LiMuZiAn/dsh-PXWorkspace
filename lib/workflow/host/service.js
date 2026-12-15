/**
 * 工作流的业务面：设计草案 / 注册 / 运行推进 / 状态。
 *
 * 关键纪律：
 *   1. workflow_design 只出草案，不写盘；用户确认后 workflow_create。
 *   2. 同一流程名重复注册默认拒绝（replace=true 才覆盖），避免悄悄换掉别人在用的流程。
 *   3. 运行推进只走阶段顺序，不跳阶段；出口条件未满足时不动。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { asString, asStringList, coercePhase, readState, updateState } from './store.js';
import { listVersions, readVersion, saveVersion } from './versions.js';
import { guardRemote } from './remoteGuard.js';
import { listTemplates, loadTemplate } from './templates.js';
/**
 * 读智能体预设的 id 列表，用来校验阶段的 owner 是否真的存在。
 * 为什么读文件而不是跨包 import：profile 里各包是独立安装的，跨包 import 会 MODULE_NOT_FOUND。
 * 读不到就返回空集，只当作「无法校验」，不要因此报错。
 */
let ownerCache;
export function knownPresetIds() {
    const home = process.env['DSH_HOME']?.trim() || join(homedir(), '.dsh');
    const file = join(home, 'dsh-suite', 'agent-presets.json');
    if (!existsSync(file))
        return new Set();
    let mtime = 0;
    try {
        mtime = statSync(file).mtimeMs;
    }
    catch {
        return new Set();
    }
    if (ownerCache !== undefined && ownerCache.mtime === mtime && Date.now() - ownerCache.at < 5000)
        return ownerCache.ids;
    const ids = new Set();
    try {
        const raw = JSON.parse(readFileSync(file, 'utf8'));
        if (Array.isArray(raw.presets)) {
            for (const item of raw.presets) {
                if (item !== null && typeof item === 'object') {
                    const id = item['id'];
                    if (typeof id === 'string' && id !== '')
                        ids.add(id);
                }
            }
        }
    }
    catch {
        return new Set();
    }
    ownerCache = { at: Date.now(), mtime, ids };
    return ids;
}
function slug(name) {
    const digest = createHash('sha1').update(name).digest('hex').slice(0, 6);
    const base = name
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
    return (base === '' ? 'workflow' : base) + '-' + digest;
}
function normalizePhases(phases) {
    if (!Array.isArray(phases))
        return [];
    return phases
        .map(coercePhase)
        .filter((phase) => phase !== undefined);
}
/** 只出草案：把口头描述整理成「触发 / 输入 / 阶段 / 出口条件 / 所需工具」。 */
export async function design(input) {
    const name = asString(input.name).trim();
    const trigger = asString(input.trigger).trim();
    const inputs = asStringList(input.inputs);
    const phases = normalizePhases(input.phases);
    const tools = asStringList(input.tools);
    const scope = asString(input.scope).trim().toLowerCase() === 'shared' ? 'shared' : 'private';
    const warnings = [];
    const knownIds = knownPresetIds();
    if (name === '')
        warnings.push('缺少流程名称');
    if (trigger === '')
        warnings.push('缺少触发场景：描述「什么情况下该进入这个流程」');
    if (phases.length === 0)
        warnings.push('至少需要一个阶段');
    if (phases.length === 1)
        warnings.push('只有一个阶段：多阶段流程更容易卡住时定位');
    for (const phase of phases) {
        if (phase.exit === '')
            warnings.push('阶段「' + phase.title + '」没写出口条件，推进时无法判断该不该离开');
        if (phase.owner === '')
            warnings.push('阶段「' + phase.title + '」没绑定负责智能体（owner 填 preset id，如 dali / unity-dev）');
        else if (knownIds.size > 0 && !knownIds.has(phase.owner))
            warnings.push('阶段「' + phase.title + '」的 owner「' + phase.owner + '」在本机预设里找不到（可用：' + [...knownIds].slice(0, 60).join('、') + '）');
    }
    if (tools.length === 0)
        warnings.push('没列所需工具：执行时容易找不到能力');
    if (scope === 'shared')
        warnings.push('共享流程：共享成员注册时会被协同层拦下并登记待审批草稿，需工作区所有者批准');
    const state = await readState();
    const clash = state.workflows.find((item) => item.name === name);
    if (clash !== undefined)
        warnings.push('已有同名流程（' + clash.id + '），注册时需要 replace=true');
    return {
        name,
        trigger,
        inputs,
        phases,
        tools,
        scope,
        warnings,
        ready: name !== '' && trigger !== '' && phases.length > 0,
    };
}
export async function create(input) {
    await guardRemote("workflow_create", input);
    const plan = await design(input);
    if (!plan.ready)
        throw new Error('草案不完整，先补：' + plan.warnings.join('；'));
    const before = await getWorkflow(plan.name);
    if (before !== undefined)
        await saveVersion(before, input.snapshotReason ?? 'update');
    const result = await updateState((state) => {
        const existing = state.workflows.find((item) => item.name === plan.name);
        if (existing !== undefined && input.replace !== true) {
            throw new Error('流程「' + plan.name + '」已注册（' + existing.id + '）。要覆盖请传 replace=true，或换个名字。');
        }
        const now = new Date().toISOString();
        const record = {
            id: existing?.id ?? slug(plan.name),
            name: plan.name,
            trigger: plan.trigger,
            inputs: plan.inputs,
            phases: plan.phases,
            scope: plan.scope,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
        };
        if (existing !== undefined) {
            state.workflows = state.workflows.map((item) => (item.id === existing.id ? record : item));
        }
        else {
            state.workflows = [...state.workflows, record];
        }
        return { workflow: record, created: existing === undefined, plan };
    });
    if (result.created)
        await saveVersion(result.workflow, 'create');
    return result;
}
/** 版本快照列表（最新在前）。 */
export async function versionsOf(key) {
    const workflow = await getWorkflow(key);
    if (workflow === undefined)
        throw new Error('没有 id 或名称匹配「' + asString(key) + '」的流程');
    return listVersions(workflow.id);
}
export async function versionOf(key, version) {
    const workflow = await getWorkflow(key);
    if (workflow === undefined)
        throw new Error('没有 id 或名称匹配「' + asString(key) + '」的流程');
    const record = await readVersion(workflow.id, version);
    if (record === undefined)
        throw new Error('没有版本「' + asString(version) + '」的快照');
    return record;
}
/** 回滚到某个版本：先给当前定义留一份快照（reason=rollback），再按旧定义覆盖。 */
export async function rollbackWorkflow(input) {
    await guardRemote("workflow_rollback", input);
    const version = asString(input.version).trim();
    if (version === '')
        throw new Error('缺少 version（先用 workflow_versions 看有哪些）');
    const target = await versionOf(asString(input.workflow), version);
    const current = await getWorkflow(target.id);
    if (current === undefined)
        throw new Error('流程已不在注册表里：' + target.id);
    const result = await create({
        name: target.name,
        trigger: target.trigger,
        inputs: target.inputs,
        phases: target.phases,
        scope: target.scope,
        replace: true,
        snapshotReason: 'rollback',
    });
    return { ok: true, id: result.workflow.id, name: result.workflow.name, version, phaseCount: result.workflow.phases.length };
}
export function templates() {
    return { ok: true, templates: listTemplates() };
}
export function templateOf(key) {
    return { ok: true, template: loadTemplate(key) };
}
export async function listWorkflows() {
    const state = await readState();
    return [...state.workflows].sort((a, b) => a.name.localeCompare(b.name, 'zh'));
}
export async function getWorkflow(key) {
    return getWorkflowIn(await readState(), key);
}
/** 同步版查找：id 优先，其次名称。供 updateState 的回调内部使用。 */
function getWorkflowIn(state, key) {
    const wanted = asString(key).trim();
    if (wanted === '')
        return undefined;
    return state.workflows.find((item) => item.id === wanted) ?? state.workflows.find((item) => item.name === wanted);
}
/** 指定 runId 时按 id 取（必须仍在运行），否则退回「最近一条运行中的」。 */
/**
 * 谁能推进这条运行：发起者本人，或显式 handoff 的接手人。
 * 目的不是鉴权（插件拿不到可靠的调用人身份），而是防止两个会话同时以为自己在推进同一条运行。
 */
function guardActor(run, actor, handoff) {
    const who = asString(actor).trim();
    const starter = asString(run.startedBy).trim();
    if (who === '' || starter === '' || who === starter)
        return;
    if (handoff === true)
        return;
    throw new Error('这条运行是另一个会话发起的（' + starter + '），你不是它的发起者。' +
        '确实要接手推进，请传 handoff: true（日志会记下接手）；只是看状态用 workflow_run。');
}
function resolveRun(state, runId) {
    const wanted = asString(runId).trim();
    if (wanted === '') {
        const fallback = currentOf(state);
        if (fallback === undefined || fallback.status !== 'running')
            throw new Error('当前没有运行中的流程');
        return fallback;
    }
    const run = state.runs.find((item) => item.id === wanted);
    if (run === undefined)
        throw new Error('没有 id 为「' + wanted + '」的运行记录');
    if (run.status !== 'running')
        throw new Error('运行「' + run.workflowName + '」（' + run.id + '）已经是 ' + run.status + '，不能再推进');
    return run;
}
function currentOf(state) {
    return state.runs.find((item) => item.id === state.currentRunId) ?? [...state.runs].reverse().find((item) => item.status === 'running');
}
export async function startRun(key, options = {}) {
    const workflow = await getWorkflow(key);
    if (workflow === undefined)
        throw new Error('未注册的流程：' + key);
    if (workflow.phases.length === 0)
        throw new Error('流程没有阶段，不能启动');
    return updateState((state) => {
        const active = currentOf(state);
        if (options.parallel !== true && active !== undefined && active.status === 'running') {
            throw new Error('已有运行中的流程「' + active.workflowName + '」（' + active.id + '），先推进完成或中止再启动新的；确实要并行请传 parallel: true');
        }
        const now = new Date().toISOString();
        const run = {
            id: 'run-' + Date.now().toString(36),
            workflowId: workflow.id,
            workflowName: workflow.name,
            phaseIndex: 0,
            status: 'running',
            startedAt: now,
            updatedAt: now,
            ...(asString(options.startedBy).trim() === '' ? {} : { startedBy: asString(options.startedBy).trim() }),
            log: [{ at: now, phase: workflow.phases[0]?.title ?? '', note: '进入阶段 1' }],
        };
        state.runs = [...state.runs, run];
        state.currentRunId = run.id;
        return { run, workflow };
    });
}
/**
 * 推进一个阶段：记录当前阶段出口，phaseIndex+1；越过最后一个阶段即完成。
 * phaseIndex 只允许「当前+1」，不允许跳阶段。
 */
export async function advanceRun(input = {}) {
    return updateState((state) => {
        const run = resolveRun(state, input.runId ?? '');
        const workflow = state.workflows.find((item) => item.id === run.workflowId);
        if (workflow === undefined)
            throw new Error('运行中的流程已从注册表消失：' + run.workflowName);
        if (input.phaseIndex !== undefined && input.phaseIndex !== run.phaseIndex + 1) {
            throw new Error('不允许跳阶段：当前是第 ' + (run.phaseIndex + 1) + ' 阶段，只能推进到第 ' + (run.phaseIndex + 2) + ' 阶段');
        }
        guardActor(run, input.actor, input.handoff);
        const now = new Date().toISOString();
        const donePhase = workflow.phases[run.phaseIndex];
        const note = asString(input.note).trim();
        const artifacts = asStringList(input.artifacts);
        if (donePhase?.requireEvidence === true && artifacts.length === 0 && input.force !== true) {
            throw new Error('阶段「' + donePhase.title + '」要求带证据才能推进：用 artifacts 传产物（文件路径、链接、测试输出），' +
                '确实没有时传 force: true（会在日志里记为无证据通过）。');
        }
        const exitChecks = donePhase !== undefined && Array.isArray(donePhase.exitChecks) ? donePhase.exitChecks : [];
        if (exitChecks.length > 0 && input.checks !== true) {
            throw new Error('阶段「' + donePhase.title + '」列的验收点还没确认：\n- ' + exitChecks.join('\n- ') +
                '\n逐条确认后传 checks: true 再推进（日志会记下验收点已确认）。');
        }
        const entry = { at: now, phase: donePhase?.title ?? '', note: note === '' ? '阶段通过' : note };
        if (exitChecks.length > 0)
            entry.note = (entry.note === '阶段通过' ? '' : entry.note + ' ') + '（验收点已确认 ' + String(exitChecks.length) + ' 项）';
        if (artifacts.length > 0)
            entry.artifacts = artifacts;
        if (donePhase?.requireEvidence === true && artifacts.length === 0)
            entry.note = (entry.note === '阶段通过' ? '' : entry.note + ' ') + '（强制通过，未附证据）';
        if (input.handoff === true && asString(input.actor).trim() !== '' && asString(input.actor).trim() !== asString(run.startedBy).trim()) {
            entry.note = entry.note + '（接手推进：' + asString(input.actor).trim() + '）';
        }
        run.log = [...run.log, entry].slice(-200);
        const next = run.phaseIndex + 1;
        if (next >= workflow.phases.length) {
            run.status = 'done';
            run.updatedAt = now;
            state.currentRunId = '';
            run.log = [...run.log, { at: now, phase: workflow.phases[workflow.phases.length - 1]?.title ?? '', note: '流程完成' }].slice(-200);
            return { run, workflow, finished: true };
        }
        run.phaseIndex = next;
        run.updatedAt = now;
        const nextPhase = workflow.phases[next];
        run.log = [...run.log, { at: now, phase: nextPhase?.title ?? '', note: '进入阶段 ' + (next + 1) }].slice(-200);
        return {
            run,
            workflow,
            finished: false,
            next: { title: nextPhase?.title ?? '', owner: nextPhase?.owner ?? '' },
        };
    });
}
/**
 * 回退一个阶段。
 *
 * 只允许退一格（与 advance 的 +1 对称），避免一步跳到任意阶段把日志搅乱；
 * 已经在第一阶段时给出明确拒绝，而不是静默不动。
 */
export async function backRun(input = {}) {
    return updateState((state) => {
        const run = resolveRun(state, input.runId ?? '');
        const workflow = state.workflows.find((item) => item.id === run.workflowId);
        if (workflow === undefined)
            throw new Error('运行中的流程已从注册表消失：' + run.workflowName);
        guardActor(run, input.actor, input.handoff);
        if (run.phaseIndex === 0) {
            throw new Error('已经在第 1 阶段，不能回退；要重来请先 workflow_abort 再 workflow_start');
        }
        const now = new Date().toISOString();
        const from = workflow.phases[run.phaseIndex]?.title ?? '';
        const to = workflow.phases[run.phaseIndex - 1]?.title ?? '';
        const note = asString(input.note).trim();
        run.phaseIndex -= 1;
        run.updatedAt = now;
        run.log = [
            ...run.log,
            { at: now, phase: from, note: note === '' ? '回退到「' + to + '」' : '回退到「' + to + '」：' + note },
        ].slice(-200);
        return { run, workflow };
    });
}
/**
 * 从注册表删掉一条流程。运行中的流程必须先 abort —— 否则会留下指向不存在流程的运行实例。
 * 该流程的历史运行记录一并清掉，避免快照里出现孤儿 run。
 */
export async function removeWorkflow(key) {
    await guardRemote("workflow_remove", { workflow: key });
    const wanted = asString(key).trim();
    if (wanted === '')
        throw new Error('缺少流程 id 或名称');
    return updateState((state) => {
        const workflow = getWorkflowIn(state, wanted);
        if (workflow === undefined)
            throw new Error('没有 id 或名称匹配「' + wanted + '」的流程');
        const current = currentOf(state);
        if (current !== undefined && current.workflowId === workflow.id) {
            throw new Error('流程「' + workflow.name + '」正在运行；先 workflow_abort 再删除');
        }
        const before = state.runs.length;
        state.runs = state.runs.filter((run) => run.workflowId !== workflow.id);
        state.workflows = state.workflows.filter((item) => item.id !== workflow.id);
        return { removed: workflow, runs: before - state.runs.length };
    });
}
/** 跳过当前阶段：整段跳过（不记录出口），必须写原因，日志留痕。用于某阶段本轮确实不适用。 */
export async function skipRun(input = {}) {
    const note = asString(input.note).trim();
    if (note === '')
        throw new Error('跳过阶段必须写原因（note），否则没法回溯为什么没做');
    return updateState((state) => {
        const run = resolveRun(state, input.runId ?? '');
        const workflow = state.workflows.find((item) => item.id === run.workflowId);
        if (workflow === undefined)
            throw new Error('运行中的流程已从注册表消失：' + run.workflowName);
        guardActor(run, input.actor, input.handoff);
        const now = new Date().toISOString();
        const skipped = workflow.phases[run.phaseIndex]?.title ?? '';
        run.log = [...run.log, { at: now, phase: skipped, note: '跳过阶段 ' + (run.phaseIndex + 1) + '：' + note }].slice(-200);
        const next = run.phaseIndex + 1;
        if (next >= workflow.phases.length) {
            run.status = 'done';
            run.updatedAt = now;
            state.currentRunId = '';
            run.log = [...run.log, { at: now, phase: skipped, note: '流程完成（末阶段被跳过）' }].slice(-200);
            return { run, workflow, finished: true, skipped };
        }
        run.phaseIndex = next;
        run.updatedAt = now;
        run.log = [...run.log, { at: now, phase: workflow.phases[next]?.title ?? '', note: '进入阶段 ' + (next + 1) }].slice(-200);
        return { run, workflow, finished: false, skipped };
    });
}
export async function abortRun(reason) {
    return updateState((state) => {
        const run = currentOf(state);
        if (run === undefined || run.status !== 'running')
            throw new Error('当前没有运行中的流程');
        const now = new Date().toISOString();
        run.status = 'aborted';
        run.updatedAt = now;
        run.log = [...run.log, { at: now, phase: '', note: '中止：' + (reason.trim() === '' ? '（未说明）' : reason.trim()) }].slice(-200);
        state.currentRunId = '';
        return run;
    });
}
export async function snapshot(statePathLabel = '') {
    const state = await readState();
    const run = currentOf(state);
    const workflow = run === undefined ? undefined : state.workflows.find((item) => item.id === run.workflowId);
    const phases = workflow?.phases ?? [];
    const current = run === undefined
        ? undefined
        : (() => {
            const phase = phases[run.phaseIndex];
            const row = {
                id: run.id,
                workflowId: run.workflowId,
                workflowName: run.workflowName,
                status: run.status,
                phaseIndex: run.phaseIndex,
                phaseCount: phases.length,
                progress: (run.phaseIndex + 1) + '/' + (phases.length === 0 ? 1 : phases.length),
                startedAt: run.startedAt,
                updatedAt: run.updatedAt,
                stale: isStale(run.updatedAt),
                log: run.log.slice(-12),
            };
            if (phase !== undefined)
                row.phase = phase;
            return row;
        })();
    return {
        path: statePathLabel,
        workflows: state.workflows
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name, 'zh'))
            .map((item) => ({ ...item, phaseCount: item.phases.length })),
        ...(current === undefined ? {} : { current }),
        runningRuns: state.runs
            .filter((item) => item.status === 'running')
            .map((item) => {
            const flow = state.workflows.find((candidate) => candidate.id === item.workflowId);
            const total = flow?.phases.length ?? 0;
            return {
                id: item.id,
                workflowId: item.workflowId,
                workflowName: item.workflowName,
                phaseIndex: item.phaseIndex,
                phaseCount: total,
                phase: flow?.phases[item.phaseIndex]?.title ?? '',
                progress: (item.phaseIndex + 1) + '/' + (total === 0 ? 1 : total),
                startedAt: item.startedAt,
                updatedAt: item.updatedAt,
                stale: isStale(item.updatedAt),
            };
        }),
        recentRuns: [...state.runs].reverse().slice(0, 10),
    };
}
/** 运行超过这么久没动，就当「卡住了」。 */
const STALE_MS = 24 * 60 * 60 * 1000;
function isStale(iso) {
    const at = new Date(iso).getTime();
    if (!isFinite(at))
        return false;
    return Date.now() - at > STALE_MS;
}
/** 按流程统计：跑了多少次、平均多久、哪些阶段最常被跳过。只读。 */
export async function stats() {
    const state = await readState();
    const out = state.workflows.map((workflow) => {
        const runs = state.runs.filter((run) => run.workflowId === workflow.id);
        const done = runs.filter((run) => run.status === 'done');
        const minutes = done
            .map((run) => (new Date(run.updatedAt).getTime() - new Date(run.startedAt).getTime()) / 60000)
            .filter((value) => isFinite(value) && value >= 0);
        const skipped = {};
        for (const run of runs) {
            for (const entry of run.log) {
                const hit = /^跳过阶段 \d+：?(.*)$/.exec(entry.note);
                if (hit === null)
                    continue;
                const title = entry.phase === '' ? '（未记阶段名）' : entry.phase;
                skipped[title] = (skipped[title] ?? 0) + 1;
            }
        }
        const runningRuns = runs.filter((run) => run.status === 'running');
        return {
            id: workflow.id,
            name: workflow.name,
            runs: runs.length,
            running: runningRuns.length,
            done: done.length,
            aborted: runs.filter((run) => run.status === 'aborted').length,
            avgMinutes: minutes.length === 0 ? 0 : Math.round(minutes.reduce((sum, value) => sum + value, 0) / minutes.length),
            lastRunAt: runs.map((run) => run.updatedAt).sort().pop() ?? '',
            skippedPhases: Object.entries(skipped)
                .map(([title, count]) => ({ title, count }))
                .sort((a, b) => b.count - a.count)
                .slice(0, 3),
            stale: runningRuns.some((run) => isStale(run.updatedAt)),
        };
    });
    return { ok: true, workflows: out };
}
/** 一句话该走哪条流程：按名称/触发词/阶段名的二元组重叠打分。 */
export async function routeWorkflows(text, limit = 3) {
    const wanted = asString(text).trim();
    const state = await readState();
    if (wanted === '')
        return { ok: true, hits: [] };
    const grams = (value) => {
        const clean = value.replace(/\s+/g, '').toLowerCase();
        const out = [];
        for (let index = 0; index + 1 < clean.length; index += 1)
            out.push(clean.slice(index, index + 2));
        return out;
    };
    const wantedGrams = new Set(grams(wanted));
    const hits = state.workflows
        .map((workflow) => {
        const matched = [];
        let score = 0;
        const triggerGrams = grams(workflow.trigger);
        for (const gram of triggerGrams) {
            if (wantedGrams.has(gram)) {
                score += 3;
                if (matched.indexOf(gram) < 0)
                    matched.push(gram);
            }
        }
        const nameGrams = grams(workflow.name);
        for (const gram of nameGrams) {
            if (wantedGrams.has(gram)) {
                score += 2;
                if (matched.indexOf(gram) < 0)
                    matched.push(gram);
            }
        }
        for (const phase of workflow.phases) {
            for (const gram of grams(phase.title)) {
                if (wantedGrams.has(gram)) {
                    score += 1;
                    if (matched.indexOf(gram) < 0)
                        matched.push(gram);
                }
            }
        }
        return { id: workflow.id, name: workflow.name, score, matched: matched.slice(0, 6) };
    })
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.max(1, Math.min(10, limit)));
    return { ok: true, hits };
}
/** 单条运行的完整时间线：每阶段什么时候进的、什么时候过的、卡在哪。 */
export async function runDetail(input = {}) {
    const state = await readState();
    const wanted = asString(input.runId).trim();
    const run = wanted === ''
        ? [...state.runs].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))[state.runs.length - 1]
        : state.runs.find((item) => item.id === wanted);
    if (run === undefined) {
        throw new Error(wanted === '' ? '还没有任何运行记录；先 workflow_start' : '没有 id 为「' + wanted + '」的运行记录');
    }
    const workflow = state.workflows.find((item) => item.id === run.workflowId);
    const phases = workflow?.phases ?? [];
    const rows = phases.map((phase, index) => ({
        index,
        title: phase.title,
        owner: phase.owner,
        exit: phase.exit,
        exitChecks: phase.exitChecks,
        state: index < run.phaseIndex ? 'passed' : index === run.phaseIndex ? (run.status === 'running' ? 'current' : 'passed') : 'pending',
    }));
    for (const entry of run.log) {
        const note = entry.note ?? '';
        const enter = /^进入阶段 (\d+)$/.exec(note);
        if (enter !== null) {
            const row = rows[Number(enter[1]) - 1];
            if (row !== undefined)
                row.enteredAt = entry.at;
            continue;
        }
        const skip = /^跳过阶段 (\d+)/.exec(note);
        if (skip !== null) {
            const row = rows[Number(skip[1]) - 1];
            if (row !== undefined) {
                row.state = 'skipped';
                row.note = note;
                row.passedAt = entry.at;
            }
            continue;
        }
        const row = rows.find((item) => item.title !== '' && item.title === entry.phase);
        if (row !== undefined) {
            if (Array.isArray(entry.artifacts) && entry.artifacts.length > 0)
                row.artifacts = entry.artifacts;
            if (note.indexOf('回退') === 0)
                row.state = 'current';
            else if (note === '阶段通过' || note.indexOf('阶段') === 0 || note.length > 0) {
                row.passedAt = entry.at;
                if (note !== '阶段通过')
                    row.note = note;
            }
        }
    }
    return {
        ok: true,
        run: {
            id: run.id,
            workflowId: run.workflowId,
            workflowName: run.workflowName,
            status: run.status,
            phaseIndex: run.phaseIndex,
            phaseCount: phases.length,
            startedAt: run.startedAt,
            updatedAt: run.updatedAt,
            progress: (run.phaseIndex + 1) + '/' + (phases.length === 0 ? 1 : phases.length),
        },
        phases: rows,
        log: run.log,
    };
}
/** 复制一条流程（阶段、owner、出口条件全带上），默认名字加「（副本）」。 */
export async function cloneWorkflow(input) {
    const source = getWorkflowIn(await readState(), asString(input.from));
    if (source === undefined)
        throw new Error('没有 id 或名称匹配「' + asString(input.from) + '」的流程');
    const name = asString(input.to).trim() === '' ? source.name + '（副本）' : asString(input.to).trim();
    const result = await create({
        name,
        trigger: source.trigger,
        inputs: source.inputs,
        phases: source.phases.map((phase) => ({ ...phase, tools: phase.tools.slice() })),
        scope: source.scope,
    });
    return { ok: true, id: result.workflow.id, name: result.workflow.name, phaseCount: result.workflow.phases.length, from: source.id };
}
/** 导出成可搬运的 JSON（不含运行记录）。 */
export async function exportWorkflows(ids) {
    const state = await readState();
    const wanted = Array.isArray(ids) ? ids.map((item) => asString(item).toLowerCase()).filter((item) => item !== '') : [];
    const picked = wanted.length === 0 ? state.workflows : state.workflows.filter((item) => wanted.indexOf(item.id.toLowerCase()) >= 0);
    if (picked.length === 0)
        throw new Error('没有可导出的流程');
    return {
        ok: true,
        exportedAt: new Date().toISOString(),
        version: 1,
        workflows: picked.map((item) => ({
            name: item.name,
            trigger: item.trigger,
            inputs: item.inputs,
            phases: item.phases,
            scope: item.scope,
        })),
    };
}
/** 导入流程：接受 {workflows:[...]} / 数组 / 单个对象；重名按 mode 处理。 */
export async function importWorkflows(input) {
    await guardRemote("workflow_import", input);
    let raw = input.payload;
    if (typeof raw === 'string') {
        try {
            raw = JSON.parse(raw);
        }
        catch (error) {
            throw new Error('导入内容不是合法 JSON：' + (error instanceof Error ? error.message : String(error)));
        }
    }
    if (raw === null || raw === undefined)
        throw new Error('缺少导入内容');
    const list = Array.isArray(raw) ? raw : Array.isArray(raw.workflows) ? raw.workflows : [raw];
    if (list.length === 0)
        throw new Error('导入内容是空列表');
    const mode = asString(input.mode).trim().toLowerCase();
    const state = await readState();
    const names = state.workflows.map((item) => item.name);
    const imported = [];
    const issues = [];
    for (const item of list) {
        if (item === null || typeof item !== 'object') {
            issues.push('有一项不是对象，已跳过');
            continue;
        }
        const source = item;
        let name = asString(source['name']).trim();
        if (name === '') {
            issues.push('有一条缺名称，已跳过');
            continue;
        }
        let replace = false;
        if (names.indexOf(name) >= 0) {
            if (mode === 'skip' || mode === '') {
                issues.push(name + '：已存在，按 skip 跳过');
                continue;
            }
            if (mode === 'rename') {
                let suffix = 2;
                while (names.indexOf(name + '（副本 ' + suffix + '）') >= 0)
                    suffix += 1;
                name = name + '（副本 ' + suffix + '）';
            }
            else {
                replace = true;
            }
        }
        try {
            const result = await create({
                name,
                trigger: asString(source['trigger']),
                inputs: asStringList(source['inputs']),
                phases: Array.isArray(source['phases']) ? source['phases'] : [],
                scope: asString(source['scope']),
                replace,
            });
            names.push(result.workflow.name);
            imported.push({ id: result.workflow.id, name: result.workflow.name });
        }
        catch (error) {
            issues.push(name + '：' + (error instanceof Error ? error.message : String(error)));
        }
    }
    return { ok: issues.length === 0 || imported.length > 0, imported, issues };
}

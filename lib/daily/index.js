/**
 * dsh-suite-daily — 工作日报（Host 半）
 *
 * 规则（与用户确认的首版参数）：
 *   trigger=first   每日首次打开工作台进入今日计划
 *   carry=true      上一工作日未完成的事项默认结转到今日
 *   morning=09:30   上午计划提醒
 *   evening=18:00   下班核对提醒
 *   visibility=project  仅能看到共同项目同事的进度
 *   review=exception    只对异常（未完成/阻塞）事项做审核
 *   score=manual        Excel 离线人工评分
 *   export=[summary,detail,score]  月度汇总 / 每日明细 / 绩效打分模板
 *   attendance=manual   不自动统计考勤，工作日历在配置里手动维护
 *
 * 数据放在可配置的共享目录（默认 ~/.dsh/dsh-suite/daily-data）：
 *   records/<YYYY-MM-DD>/<encodeURIComponent(姓名)>.json
 * 指向局域网共享文件夹即可多人共写；配置本身保存在 ~/.dsh/dsh-suite/daily-config.json。
 *
 * 端点（/api/dsh-suite-daily/*）：
 *   GET  state?date=     今日记录 + 结转候选 + 提醒状态
 *   POST plan            { date, items:[{project,title,carriedFrom?}] } 提交今日计划
 *   POST check           { date, updates:[{id,done?,note?,exception?}], final? } 保存进度 / 下班核对
 *   GET  team?date=&month=   共同项目同事进度 + 月度汇总 + 异常清单
 *   POST review          { member, date, itemId, comment } 异常审核
 *   POST export          { month, project? } → xlsx（三表）
 *   POST config          { config } 保存设置
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { buildXlsx } from './xlsx.js';

const PLUGIN = 'dsh-suite-daily';
const API_PREFIX = '/api/' + PLUGIN;
const MAX_BODY = 2_000_000;

/* ------------------------------------------------------------------ 基础 */

function homeDir() {
  const env = process.env.DSH_HOME;
  return env && env.trim() !== '' ? env.trim() : path.join(os.homedir(), '.dsh');
}

function configPath() {
  return path.join(homeDir(), 'dsh-suite', 'daily-config.json');
}

function defaultRoot() {
  return path.join(homeDir(), 'dsh-suite', 'daily-data');
}

function defaultConfig() {
  return {
    me: { name: '', group: '', projects: [], leader: false },
    projects: [],
    members: [],
    root: defaultRoot(),
    schedule: { morning: '09:30', evening: '18:00' },
    workdays: { days: [1, 2, 3, 4, 5], holidays: [], extra: [] },
    settings: {
      trigger: 'first',
      carry: true,
      visibility: 'project',
      review: 'exception',
      score: 'manual',
      export: ['summary', 'detail', 'score'],
      attendance: 'manual',
    },
  };
}

function normalizeConfig(raw) {
  const base = defaultConfig();
  const value = raw && typeof raw === 'object' ? raw : {};
  const me = value.me && typeof value.me === 'object' ? value.me : {};
  const projects = Array.isArray(value.projects) ? value.projects : [];
  const members = Array.isArray(value.members) ? value.members : [];
  const schedule = value.schedule && typeof value.schedule === 'object' ? value.schedule : {};
  const workdays = value.workdays && typeof value.workdays === 'object' ? value.workdays : {};
  const settings = value.settings && typeof value.settings === 'object' ? value.settings : {};

  function normalizeProjects(list) {
    return list
      .map((row) => {
        if (typeof row === 'string') return { id: row.trim(), name: row.trim() };
        if (row && typeof row === 'object') {
          const id = typeof row.id === 'string' ? row.id.trim() : '';
          const name = typeof row.name === 'string' ? row.name.trim() : '';
          return { id: id || name, name: name || id };
        }
        return null;
      })
      .filter((row) => row && row.id !== '');
  }

  function normalizeMember(row) {
    if (!row || typeof row !== 'object') return null;
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (name === '') return null;
    return {
      name,
      group: typeof row.group === 'string' ? row.group.trim() : '',
      projects: Array.isArray(row.projects) ? row.projects.map((x) => String(x).trim()).filter(Boolean) : [],
    };
  }

  return {
    me: {
      name: typeof me.name === 'string' ? me.name.trim() : '',
      group: typeof me.group === 'string' ? me.group.trim() : '',
      projects: Array.isArray(me.projects) ? me.projects.map((x) => String(x).trim()).filter(Boolean) : [],
      leader: Boolean(me.leader),
    },
    projects: normalizeProjects(projects),
    members: members.map(normalizeMember).filter(Boolean),
    root: typeof value.root === 'string' && value.root.trim() !== '' ? value.root.trim() : base.root,
    schedule: {
      morning: validTime(schedule.morning, base.schedule.morning),
      evening: validTime(schedule.evening, base.schedule.evening),
    },
    workdays: {
      days: Array.isArray(workdays.days) && workdays.days.length > 0
        ? workdays.days.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6)
        : base.workdays.days,
      holidays: Array.isArray(workdays.holidays) ? workdays.holidays.map((x) => String(x).trim()).filter(Boolean) : [],
      extra: Array.isArray(workdays.extra) ? workdays.extra.map((x) => String(x).trim()).filter(Boolean) : [],
    },
    settings: {
      ...base.settings,
      ...settings,
      trigger: 'first',
      score: 'manual',
      attendance: 'manual',
    },
  };
}

function validTime(value, fallback) {
  return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value.trim()) ? value.trim() : fallback;
}

async function readConfig() {
  try {
    const raw = await fs.readFile(configPath(), 'utf8');
    return normalizeConfig(JSON.parse(raw));
  } catch {
    return defaultConfig();
  }
}

async function writeConfig(config) {
  const file = configPath();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(config, null, 2), 'utf8');
}

/* ------------------------------------------------------------------ 日期 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toDateStr(date) {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

function todayStr() {
  return toDateStr(new Date());
}

function parseDateStr(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
}

function addDaysStr(dateStr, delta) {
  const date = parseDateStr(dateStr);
  if (date === null) return dateStr;
  date.setDate(date.getDate() + delta);
  return toDateStr(date);
}

function isWorkday(dateStr, config) {
  const date = parseDateStr(dateStr);
  if (date === null) return false;
  const rule = config.workdays || {};
  if (Array.isArray(rule.extra) && rule.extra.includes(dateStr)) return true;
  if (Array.isArray(rule.holidays) && rule.holidays.includes(dateStr)) return false;
  const days = Array.isArray(rule.days) && rule.days.length > 0 ? rule.days : [1, 2, 3, 4, 5];
  return days.includes(date.getDay());
}

function previousWorkday(dateStr, config) {
  let cursor = addDaysStr(dateStr, -1);
  for (let i = 0; i < 60; i++) {
    if (isWorkday(cursor, config)) return cursor;
    cursor = addDaysStr(cursor, -1);
  }
  return addDaysStr(dateStr, -1);
}

function nowHHMM() {
  const now = new Date();
  return pad2(now.getHours()) + ':' + pad2(now.getMinutes());
}

function monthRange(month) {
  if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) return null;
  const [y, m] = month.split('-').map(Number);
  if (m < 1 || m > 12) return null;
  const daysInMonth = new Date(y, m, 0).getDate();
  const out = [];
  for (let d = 1; d <= daysInMonth; d++) out.push(y + '-' + pad2(m) + '-' + pad2(d));
  return out;
}

/* ------------------------------------------------------------------ 存储 */

function recordsRoot(config) {
  return path.resolve(config.root || defaultRoot());
}

function memberFileName(name) {
  return encodeURIComponent(name) + '.json';
}

function recordPath(config, dateStr, name) {
  return path.join(recordsRoot(config), 'records', dateStr, memberFileName(name));
}

async function readJsonSafe(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function writeJsonAtomic(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

function todayRecordTemplate(config, dateStr) {
  const now = new Date().toISOString();
  return {
    date: dateStr,
    member: { name: config.me.name, group: config.me.group, projects: config.me.projects.slice() },
    planAt: null,
    items: [],
    checkAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeItem(row) {
  const project = typeof row.project === 'string' ? row.project.trim() : '';
  const title = typeof row.title === 'string' ? row.title.trim().slice(0, 200) : '';
  return {
    id: typeof row.id === 'string' && row.id !== '' ? row.id : null,
    project,
    title,
    carriedFrom: typeof row.carriedFrom === 'string' && row.carriedFrom !== '' ? row.carriedFrom : null,
    done: Boolean(row.done),
    exception: Boolean(row.exception),
    note: typeof row.note === 'string' ? row.note.slice(0, 500) : '',
    review: row.review && typeof row.review === 'object'
      ? {
          status: row.review.status === 'resolved' ? 'resolved' : 'pending',
          by: typeof row.review.by === 'string' ? row.review.by : '',
          at: typeof row.review.at === 'string' ? row.review.at : '',
          comment: typeof row.review.comment === 'string' ? row.review.comment : '',
        }
      : null,
  };
}

function addIds(items) {
  return items.map((item, index) => ({
    ...item,
    id: item.id || 'i' + Date.now().toString(36) + index.toString(36),
  }));
}

/* ------------------------------------------------------------------ 汇总 */

function summarizeRecords(records) {
  let planned = 0;
  let done = 0;
  let exceptions = 0;
  let resolved = 0;
  for (const record of records) {
    for (const item of record.items || []) {
      planned += 1;
      if (item.done) done += 1;
      if (item.exception) {
        exceptions += 1;
        if (item.review && item.review.status === 'resolved') resolved += 1;
      }
    }
  }
  return {
    planned,
    done,
    rate: planned === 0 ? 0 : Math.round((done / planned) * 1000) / 10,
    exceptions,
    resolved,
    pending: Math.max(0, exceptions - resolved),
  };
}

function sharedProjectsOf(me, member) {
  const mine = new Set(me.projects || []);
  const theirs = Array.isArray(member.projects) ? member.projects : [];
  return theirs.filter((id) => mine.has(id));
}

/** 列出某日期范围内、当前用户可见（共同项目）的成员记录。 */
async function collectRecords(config, dates, options) {
  const opts = options || {};
  const out = [];
  const seen = new Set();
  for (const dateStr of dates) {
    const dir = path.join(recordsRoot(config), 'records', dateStr);
    let files;
    try {
      files = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const record = await readJsonSafe(path.join(dir, file));
      if (!record || typeof record !== 'object' || !record.member || typeof record.member.name !== 'string') continue;
      const member = record.member;
      if (!seen.has(member.name)) {
        seen.add(member.name);
      }
      const isMe = member.name === config.me.name;
      const shared = sharedProjectsOf(me(config), member);
      const leader = Boolean(config.me.leader);
      const visible = isMe || leader || shared.length > 0;
      if (!visible) continue;
      if (typeof opts.member === 'string' && opts.member !== '' && member.name !== opts.member) continue;
      const projectFilter = typeof opts.project === 'string' && opts.project !== '' ? opts.project : '';
      const sharedSet = new Set(shared);
      const items = (Array.isArray(record.items) ? record.items : []).filter((item) => {
        if (projectFilter !== '' && item.project !== projectFilter) return false;
        if (isMe || leader) return true;
        return sharedSet.has(item.project);
      });
      out.push({
        date: record.date || dateStr,
        member,
        planAt: record.planAt || null,
        checkAt: record.checkAt || null,
        items,
        sharedProjects: shared,
        isMe,
      });
    }
  }
  return out;
}

function me(config) {
  return config.me || { name: '', projects: [] };
}

function visibleMemberSummary(config) {
  const map = new Map();
  for (const member of config.members) {
    if (member.name === config.me.name) continue;
    const shared = sharedProjectsOf(config.me, member);
    if (shared.length === 0 && !config.me.leader) continue;
    map.set(member.name, { name: member.name, group: member.group, projects: member.projects, shared });
  }
  return map;
}

/* ------------------------------------------------------------------ 异常清单 */

function exceptionsOf(config, records) {
  const list = [];
  for (const record of records) {
    for (const item of record.items || []) {
      if (!item.exception) continue;
      list.push({
        date: record.date,
        member: record.member,
        itemId: item.id,
        project: item.project,
        title: item.title,
        note: item.note,
        review: item.review || { status: 'pending', by: '', at: '', comment: '' },
      });
    }
  }
  list.sort((a, b) => {
    const aPending = a.review.status === 'resolved' ? 1 : 0;
    const bPending = b.review.status === 'resolved' ? 1 : 0;
    if (aPending !== bPending) return aPending - bPending;
    return b.date.localeCompare(a.date);
  });
  return list;
}

/* ------------------------------------------------------------------ 导出 */

function fmtRating(value) {
  return value === null || value === undefined ? '' : String(value);
}

function buildExport(config, records, month, projectFilter) {
  const members = new Map();
  for (const record of records) {
    const key = record.member.name;
    if (!members.has(key)) members.set(key, { member: record.member, records: [] });
    members.get(key).records.push(record);
  }

  const summaryRows = [[
    { v: '姓名', style: 1 }, { v: '组别', style: 1 }, { v: '计划条数', style: 1 }, { v: '完成条数', style: 1 },
    { v: '完成率%', style: 1 }, { v: '异常条数', style: 1 }, { v: '已审核', style: 1 }, { v: '待审核', style: 1 },
  ]];
  const detailRows = [[
    { v: '日期', style: 1 }, { v: '姓名', style: 1 }, { v: '组别', style: 1 }, { v: '项目', style: 1 },
    { v: '事项', style: 1 }, { v: '状态', style: 1 }, { v: '结转自', style: 1 }, { v: '备注', style: 1 },
    { v: '异常', style: 1 }, { v: '审核状态', style: 1 }, { v: '审核人', style: 1 }, { v: '审核意见', style: 1 },
  ]];
  const scoreRows = [[
    { v: '姓名', style: 1 }, { v: '组别', style: 1 }, { v: '计划条数', style: 1 }, { v: '完成条数', style: 1 },
    { v: '完成率%', style: 1 }, { v: '异常条数', style: 1 }, { v: '月度总结', style: 1 },
    { v: '主观评分(1-10)', style: 1 }, { v: '评分人', style: 1 }, { v: '评语', style: 1 },
  ]];

  const sortedMembers = [...members.values()].sort((a, b) => {
    const ga = a.member.group || '';
    const gb = b.member.group || '';
    if (ga !== gb) return ga.localeCompare(gb, 'zh-CN');
    return a.member.name.localeCompare(b.member.name, 'zh-CN');
  });

  for (const entry of sortedMembers) {
    const member = entry.member;
    const stats = summarizeRecords(entry.records);
    summaryRows.push([
      member.name, member.group || '', stats.planned, stats.done, stats.rate,
      stats.exceptions, stats.resolved, stats.pending,
    ]);
    scoreRows.push([
      member.name, member.group || '', stats.planned, stats.done, stats.rate, stats.exceptions,
      '', '', '', '',
    ]);
    const dayRecords = [...entry.records].sort((a, b) => a.date.localeCompare(b.date));
    for (const record of dayRecords) {
      for (const item of record.items || []) {
        if (projectFilter !== '' && item.project !== projectFilter) continue;
        detailRows.push([
          record.date,
          member.name,
          member.group || '',
          item.project || '',
          item.title || '',
          item.done ? '完成' : '未完成',
          item.carriedFrom || '',
          item.note || '',
          item.exception ? '是' : '',
          item.exception ? (item.review && item.review.status === 'resolved' ? '已审核' : '待审核') : '',
          item.review && item.review.by ? item.review.by : '',
          item.review && item.review.comment ? item.review.comment : '',
        ]);
      }
    }
  }

  if (summaryRows.length === 1) {
    summaryRows.push(['（本月无可见记录）', '', 0, 0, 0, 0, 0, 0]);
  }

  const title = month + ' 工作日报';
  const sheets = [
    { name: '月度汇总', rows: summaryRows },
    { name: '每日明细', rows: detailRows },
    { name: '绩效打分模板', rows: scoreRows },
  ];
  const buffer = buildXlsx(sheets);
  const fileName = title + '（' + (projectFilter === '' ? '全部项目' : projectFilter) + '）.xlsx';
  return { buffer, fileName, stats: { members: sortedMembers.length, rows: detailRows.length - 1 } };
}

/* ------------------------------------------------------------------ HTTP */

function sendJson(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

function readBody(req) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      size += buffer.length;
      if (size > MAX_BODY) {
        rejectPromise(new Error('请求体过大'));
        return;
      }
      chunks.push(buffer);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (text === '') return resolvePromise({});
      try {
        resolvePromise(JSON.parse(text));
      } catch {
        rejectPromise(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', (error) => rejectPromise(error));
  });
}

function str(value) {
  return typeof value === 'string' ? value : '';
}

function parseQuery(url) {
  const index = typeof url === 'string' ? url.indexOf('?') : -1;
  const out = {};
  if (index < 0) return out;
  const params = new URLSearchParams(url.slice(index + 1));
  for (const [key, value] of params.entries()) out[key] = value;
  return out;
}

async function buildState(config, dateStr) {
  const meInfo = config.me;
  const configured = meInfo.name !== '';
  const workday = isWorkday(dateStr, config);
  const record = configured ? await readJsonSafe(recordPath(config, dateStr, meInfo.name)) : null;
  let carry = [];
  if (configured && config.settings.carry) {
    const prevDate = previousWorkday(dateStr, config);
    const prevRecord = await readJsonSafe(recordPath(config, prevDate, meInfo.name));
    if (prevRecord && Array.isArray(prevRecord.items)) {
      carry = prevRecord.items
        .filter((item) => !item.done)
        .map((item) => ({ project: item.project, title: item.title, carriedFrom: prevDate }));
    }
  }
  const now = nowHHMM();
  const planDone = Boolean(record && record.planAt);
  const checkDone = Boolean(record && record.checkAt);
  const reminders = {
    planNeeded: configured && workday && now >= config.schedule.morning && !planDone,
    checkNeeded: configured && workday && now >= config.schedule.evening && planDone && !checkDone,
  };
  const visible = [...visibleMemberSummary(config).values()];
  const myProjects = config.me.projects.map((id) => {
    const found = config.projects.find((item) => item.id === id);
    return { id, name: found ? found.name : id };
  });
  const month = dateStr.slice(0, 7);
  let pendingExceptions = 0;
  if (configured) {
    const monthDates = monthRange(month) || [];
    const visibleRecords = await collectRecords(config, monthDates, {});
    pendingExceptions = exceptionsOf(config, visibleRecords).filter((row) => !row.review || row.review.status !== 'resolved').length;
  }
  return {
    ok: true,
    date: dateStr,
    today: todayStr(),
    now,
    configured,
    workday,
    config: {
      me: config.me,
      projects: config.projects,
      members: config.members,
      root: config.root,
      schedule: config.schedule,
      workdays: config.workdays,
      settings: config.settings,
    },
    pendingExceptions,
    me: config.me,
    projects: myProjects,
    members: visible,
    record,
    carry,
    carryEnabled: Boolean(config.settings.carry),
    firstOpen: configured && !planDone,
    reminders,
    schedule: config.schedule,
    visibility: 'project',
    leader: Boolean(config.me.leader),
    root: config.root,
  };
}

async function buildTeam(config, dateStr, month) {
  const dates = new Set([dateStr]);
  const monthDates = monthRange(month) || [];
  for (const d of monthDates) dates.add(d);
  const memberFilter = '';
  const records = await collectRecords(config, [...dates], { member: memberFilter });
  const dayRecords = records.filter((record) => record.date === dateStr);
  const monthRecords = monthDates.length > 0
    ? records.filter((record) => monthDates.includes(record.date))
    : [];

  const byMember = new Map();
  for (const record of monthRecords) {
    const key = record.member.name;
    if (!byMember.has(key)) {
      byMember.set(key, { member: record.member, records: [] });
    }
    byMember.get(key).records.push(record);
  }
  const monthRows = [...byMember.values()]
    .map((entry) => ({
      member: entry.member,
      days: entry.records.filter((r) => r.planAt).length,
      ...summarizeRecords(entry.records),
    }))
    .sort((a, b) => a.member.name.localeCompare(b.member.name, 'zh-CN'));

  return {
    ok: true,
    date: dateStr,
    month: month || '',
    day: dayRecords
      .map((record) => ({
        member: record.member,
        date: record.date,
        planAt: record.planAt,
        checkAt: record.checkAt,
        items: record.items,
        stats: summarizeRecords([record]),
        isMe: record.member.name === config.me.name,
      }))
      .sort((a, b) => a.member.name.localeCompare(b.member.name, 'zh-CN')),
    monthRows,
    exceptions: exceptionsOf(config, monthRecords),
    myProjects: config.me.projects.map((id) => {
      const found = config.projects.find((item) => item.id === id);
      return { id, name: found ? found.name : id };
    }),
  };
}

export function createHandler(prefix) {
  return async (req, res) => {
    const method = (req.method === undefined || req.method === null ? 'GET' : req.method).toUpperCase();
    const url = req.url === undefined || req.url === null ? '' : req.url;
    const pathOnly = url.split('?')[0] === undefined ? url : url.split('?')[0];
    const rest = pathOnly.startsWith(prefix) ? pathOnly.slice(prefix.length) : '';
    const action = rest.replace(/^\/+|\/+$/g, '');
    const query = parseQuery(url);

    const known = new Set(['', 'state', 'plan', 'check', 'team', 'review', 'export', 'config']);
    if (!known.has(action)) {
      sendJson(res, 404, { ok: false, message: '未知路径：' + action });
      return;
    }

    try {
      const config = await readConfig();

      if (action === '' || action === 'state') {
        const dateStr = parseDateStr(str(query.date)) ? str(query.date) : todayStr();
        sendJson(res, 200, await buildState(config, dateStr));
        return;
      }

      if (action === 'team') {
        const dateStr = parseDateStr(str(query.date)) ? str(query.date) : todayStr();
        const month = /^\d{4}-\d{2}$/.test(str(query.month)) ? str(query.month) : dateStr.slice(0, 7);
        sendJson(res, 200, await buildTeam(config, dateStr, month));
        return;
      }

      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, message: action + ' 只支持 POST' });
        return;
      }

      const body = await readBody(req);

      if (action === 'config') {
        const incoming = body && typeof body === 'object' ? (body.config && typeof body.config === 'object' ? body.config : body) : {};
        const merged = normalizeConfig({
          ...config,
          ...incoming,
          me: { ...config.me, ...(incoming.me || {}) },
          schedule: { ...config.schedule, ...(incoming.schedule || {}) },
          workdays: { ...config.workdays, ...(incoming.workdays || {}) },
          settings: { ...config.settings, ...(incoming.settings || {}) },
        });
        await writeConfig(merged);
        sendJson(res, 200, { ok: true, config: merged });
        return;
      }

      if (config.me.name === '') {
        sendJson(res, 400, { ok: false, message: '先在「设置」里填写姓名与项目' });
        return;
      }

      if (action === 'plan') {
        const dateStr = parseDateStr(str(body.date)) ? str(body.date) : todayStr();
        const rawItems = Array.isArray(body.items) ? body.items : [];
        const items = addIds(
          rawItems
            .map((row) => normalizeItem(row || {}))
            .filter((item) => item.title !== ''),
        );
        if (items.length === 0) {
          sendJson(res, 400, { ok: false, message: '今日计划至少填一条事项' });
          return;
        }
        const existing = (await readJsonSafe(recordPath(config, dateStr, config.me.name))) || todayRecordTemplate(config, dateStr);
        if (existing.checkAt && body.reopen !== true) {
          sendJson(res, 400, { ok: false, message: '今日已下班核对，如要修改请传 reopen:true' });
          return;
        }
        const now = new Date().toISOString();
        const record = {
          ...existing,
          date: dateStr,
          member: { name: config.me.name, group: config.me.group, projects: config.me.projects.slice() },
          planAt: existing.planAt || now,
          items: items.map((item) => ({ ...item, done: false, exception: false, review: null })),
          checkAt: null,
          updatedAt: now,
        };
        await writeJsonAtomic(recordPath(config, dateStr, config.me.name), record);
        sendJson(res, 200, { ok: true, record, state: await buildState(config, dateStr) });
        return;
      }

      if (action === 'check') {
        const dateStr = parseDateStr(str(body.date)) ? str(body.date) : todayStr();
        const existing = await readJsonSafe(recordPath(config, dateStr, config.me.name));
        if (!existing || !existing.planAt) {
          sendJson(res, 400, { ok: false, message: '今天还没提交计划' });
          return;
        }
        const updates = Array.isArray(body.updates) ? body.updates : [];
        const byId = new Map(updates.filter((row) => row && typeof row.id === 'string').map((row) => [row.id, row]));
        const final = Boolean(body.final);
        const now = new Date().toISOString();
        const items = (existing.items || []).map((item) => {
          const update = byId.get(item.id);
          let next = { ...item };
          if (update) {
            if (typeof update.done === 'boolean') next.done = update.done;
            if (typeof update.note === 'string') next.note = update.note.slice(0, 500);
            if (typeof update.exception === 'boolean') next.exception = update.exception;
            if (update.done === true && update.exception !== true) {
              next.exception = false;
              next.review = null;
            }
          }
          if (final) {
            if (next.done) {
              next.exception = false;
              next.review = null;
            } else {
              next.exception = true;
              if (!next.review) next.review = { status: 'pending', by: '', at: '', comment: '' };
            }
          }
          return next;
        });
        const record = {
          ...existing,
          member: { name: config.me.name, group: config.me.group, projects: config.me.projects.slice() },
          items,
          checkAt: final ? now : (body.resetCheck ? null : existing.checkAt || null),
          updatedAt: now,
        };
        await writeJsonAtomic(recordPath(config, dateStr, config.me.name), record);
        sendJson(res, 200, { ok: true, record, state: await buildState(config, dateStr) });
        return;
      }

      if (action === 'review') {
        const memberName = str(body.member).trim();
        const dateStr = parseDateStr(str(body.date)) ? str(body.date) : '';
        const itemId = str(body.itemId).trim();
        if (memberName === '' || dateStr === '' || itemId === '') {
          sendJson(res, 400, { ok: false, message: '缺少 member / date / itemId' });
          return;
        }
        const target = recordPath(config, dateStr, memberName);
        const record = await readJsonSafe(target);
        if (!record) {
          sendJson(res, 404, { ok: false, message: '找不到该成员的记录' });
          return;
        }
        const isMeRecord = record.member.name === config.me.name;
        const shared = sharedProjectsOf(config.me, record.member);
        if (!isMeRecord && !config.me.leader && shared.length === 0) {
          sendJson(res, 403, { ok: false, message: '没有共同项目，无权审核' });
          return;
        }
        const item = (record.items || []).find((row) => row.id === itemId);
        if (!item) {
          sendJson(res, 404, { ok: false, message: '找不到该事项' });
          return;
        }
        item.review = {
          status: body.status === 'pending' ? 'pending' : 'resolved',
          by: config.me.name,
          at: new Date().toISOString(),
          comment: str(body.comment).slice(0, 500),
        };
        record.updatedAt = new Date().toISOString();
        await writeJsonAtomic(target, record);
        sendJson(res, 200, { ok: true, record });
        return;
      }

      if (action === 'export') {
        const month = /^\d{4}-\d{2}$/.test(str(body.month)) ? str(body.month) : todayStr().slice(0, 7);
        const dates = monthRange(month);
        if (dates === null) {
          sendJson(res, 400, { ok: false, message: '月份格式应为 YYYY-MM' });
          return;
        }
        const projectFilter = str(body.project).trim();
        const records = await collectRecords(config, dates, { project: projectFilter });
        const result = buildExport(config, records, month, projectFilter);
        res.writeHead(200, {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(result.fileName),
          'content-length': String(result.buffer.length),
          'cache-control': 'no-store',
        });
        res.end(result.buffer);
        return;
      }
    } catch (error) {
      sendJson(res, 500, { ok: false, message: error instanceof Error ? error.message : String(error) });
    }
  };
}

/* ---------------------------------------------------------------- 插件体 */

export const name = PLUGIN;
export const inject = [];

export function apply(ctx) {
  ctx.inject(['webServer'], (services) => {
    const webServer = services.webServer;
    if (webServer === undefined) {
      console.warn('[' + PLUGIN + '] webServer 未就位，HTTP 面未注册');
      return;
    }
    services.effect(() =>
      webServer.register({ kind: 'prefix', path: API_PREFIX, handler: createHandler(API_PREFIX) }),
    );
    console.info('[' + PLUGIN + '] HTTP 面已注册：' + API_PREFIX);
  });
}

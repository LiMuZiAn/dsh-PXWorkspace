/**
 * dsh-suite-team — 团队库管理（Host 半）
 *
 * 做什么：
 *   扫描知识库的「分区」和「_inbox 投放口」，把投放口里的原始文件（Word/PDF/截图/半成品 md）
 *   整理成符合 front matter 规范的知识库条目草稿。
 *
 * 为什么：
 *   UI/策划/3D 不会写 markdown。让他们把东西丢进投放口，守库人一键转成条目，
 *   比要求所有人学写 front matter 现实得多。
 *
 * 端点（/api/dsh-suite-team/*）：
 *   GET  state   → 分区总览 + 各投放口积压
 *   POST draft   → { zone, files:[相对路径] } 生成条目草稿
 *   POST promote → { zone, files:[相对路径] } 把原文件移到 _inbox/<zone>/_done/
 *
 * 库根不重复配置：直接读 dsh-suite-kb 的配置文件，保证两个面板看到的是同一个库。
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PLUGIN = 'dsh-suite-team';
const API_PREFIX = '/api/' + PLUGIN;
const MAX_BODY = 2_000_000;

/** 可以直接把正文读出来的文本类文件。 */
const TEXT_EXT = new Set(['.md', '.markdown', '.txt', '.json', '.yml', '.yaml', '.csv', '.log', '.ini']);
/** 扫描时跳过的目录名。 */
const SKIP_DIR = new Set(['_done', '_archive', '.git', '.obsidian', 'node_modules']);

/* ------------------------------------------------------------------ 基础 */

function homeDir() {
  const env = process.env.DSH_HOME;
  return env && env.trim() !== '' ? env.trim() : path.join(os.homedir(), '.dsh');
}

async function kbConfigPath() {
  return path.join(homeDir(), 'dsh-suite', 'kb-config.json');
}

/** 读知识库配置，拿到库根。未建库时返回空。 */
async function readLibrary() {
  try {
    const raw = await fs.readFile(await kbConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      root: typeof parsed.root === 'string' ? parsed.root : '',
      name: typeof parsed.name === 'string' ? parsed.name : '',
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    };
  } catch {
    return { root: '', name: '', categories: [] };
  }
}

function inside(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

async function statSafe(target) {
  try {
    return await fs.stat(target);
  } catch {
    return null;
  }
}

/** 递归列文件，跳过 _done 之类。 */
async function walkFiles(dir, base = '', out = []) {
  let items;
  try {
    items = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const item of items) {
    if (item.isDirectory()) {
      if (SKIP_DIR.has(item.name)) continue;
      await walkFiles(path.join(dir, item.name), base === '' ? item.name : base + '/' + item.name, out);
      continue;
    }
    if (!item.isFile()) continue;
    const full = path.join(dir, item.name);
    const info = await statSafe(full);
    if (info === null) continue;
    out.push({
      rel: base === '' ? item.name : base + '/' + item.name,
      size: info.size,
      mtime: info.mtime.toISOString(),
      ageDays: Math.floor((Date.now() - info.mtime.getTime()) / 86_400_000),
    });
  }
  return out;
}

/** 统计某目录下 md 条目数与最后更新时间（递归）。 */
async function zoneStats(dir) {
  let entries = 0;
  let latest = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    let items;
    try {
      items = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const item of items) {
      const full = path.join(current, item.name);
      if (item.isDirectory()) {
        if (SKIP_DIR.has(item.name)) continue;
        stack.push(full);
        continue;
      }
      if (!item.isFile()) continue;
      if (path.extname(item.name).toLowerCase() !== '.md') continue;
      entries += 1;
      const info = await statSafe(full);
      if (info !== null && info.mtimeMs > latest) latest = info.mtimeMs;
    }
  }
  return { entries, latest };
}

/* ------------------------------------------------------------------ 整理 */

/** 文件名 → 安全 slug（保留中文，去掉 Windows 非法字符）。 */
function slugify(name) {
  const base = name.replace(/\.[^.]+$/, '');
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .trim();
  const limited = cleaned.slice(0, 60);
  return limited === '' ? 'untitled' : limited;
}

/** 从正文里找标题：# 一级标题 > 首个非空行 > 文件名。 */
function guessTitle(text, fileName) {
  if (typeof text === 'string' && text.trim() !== '') {
    const heading = text.match(/^\s*#\s+(.+)$/m);
    if (heading !== null) return heading[1].trim().slice(0, 80);
    const firstLine = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line !== '' && !line.startsWith('---'));
    if (firstLine !== undefined) return firstLine.replace(/^[#>*\-\s]+/, '').slice(0, 80);
  }
  return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80);
}

function frontMatter({ title, zone, updatedAt, source, status }) {
  // tags 故意留空：让守库人填，比自动猜标签更准。
  return [
    '---',
    'title: ' + JSON.stringify(title),
    'category: ' + JSON.stringify(zone),
    'tags: []',
    'updated_at: ' + updatedAt,
    'source: ' + JSON.stringify(source),
    'status: ' + status,
    '---',
    '',
  ].join('\n');
}

function bodyTemplate({ title, source, excerpt, isText }) {
  const lines = [
    '# ' + title,
    '',
    '## 触发条件',
    'TODO：什么情况下会遇到这件事',
    '',
    '## 先做',
    'TODO：具体步骤，能抄的命令/代码',
    '',
    '## 为什么',
    'TODO：原理，一句话也行',
    '',
    '## 违规症状',
    'TODO：不这么做会出现什么现象/报错（这条最值钱）',
    '',
    '## 原文摘录',
  ];
  if (isText && excerpt !== '') {
    lines.push('```', excerpt, '```');
  } else {
    lines.push('（非文本文件，请参照原件整理：`' + source + '`）');
  }
  lines.push('');
  return lines.join('\n');
}

/** 找一个不冲突的目标文件名。 */
async function pickTarget(dir, slug) {
  let candidate = path.join(dir, slug + '.md');
  let index = 2;
  while ((await statSafe(candidate)) !== null) {
    candidate = path.join(dir, slug + '-' + String(index) + '.md');
    index += 1;
    if (index > 200) throw new Error('目标文件名冲突过多：' + slug);
  }
  return candidate;
}

async function draftOne(root, zone, file) {
  const zoneDir = path.join(root, zone);
  if (!inside(root, zoneDir)) throw new Error('分区路径越界：' + zone);

  const sourcePath = path.join(root, '_inbox', zone, ...file.split('/'));
  if (!inside(root, sourcePath)) throw new Error('投放口路径越界：' + file);
  const info = await statSafe(sourcePath);
  if (info === null) throw new Error('文件不存在：' + file);

  const ext = path.extname(file).toLowerCase();
  const isText = TEXT_EXT.has(ext);
  let excerpt = '';
  if (isText) {
    try {
      const raw = await fs.readFile(sourcePath, 'utf8');
      excerpt = raw.split(/\r?\n/).slice(0, 40).join('\n').slice(0, 2000).trim();
    } catch {
      excerpt = '';
    }
  }

  const fileName = path.basename(file);
  const title = guessTitle(excerpt, fileName);
  const updatedAt = new Date().toISOString();
  const source = '_inbox/' + zone + '/' + file;
  const content =
    frontMatter({ title, zone, updatedAt, source, status: '草稿' }) +
    bodyTemplate({ title, source, excerpt, isText });

  await fs.mkdir(zoneDir, { recursive: true });
  const target = await pickTarget(zoneDir, slugify(fileName));
  await fs.writeFile(target, content, 'utf8');

  return {
    file,
    target: path.relative(root, target).replace(/\\/g, '/'),
    title,
  };
}

async function promoteOne(root, zone, file) {
  const sourcePath = path.join(root, '_inbox', zone, ...file.split('/'));
  if (!inside(root, sourcePath)) throw new Error('投放口路径越界：' + file);
  const info = await statSafe(sourcePath);
  if (info === null) throw new Error('文件不存在：' + file);

  const doneDir = path.join(root, '_inbox', zone, '_done');
  await fs.mkdir(doneDir, { recursive: true });
  const flatName = file.replace(/[\\/]/g, '__');
  let target = path.join(doneDir, flatName);
  let index = 2;
  while ((await statSafe(target)) !== null) {
    target = path.join(doneDir, flatName.replace(/(\.[^.]+)?$/, '-' + String(index) + '$1'));
    index += 1;
  }
  await fs.rename(sourcePath, target);
  return { file, movedTo: path.relative(root, target).replace(/\\/g, '/') };
}

/* --------------------------------------------------------------- 汇总态 */

async function snapshot() {
  const library = await readLibrary();
  if (library.root === '') {
    return { ok: true, bound: false, name: '', root: '', zones: [], totals: { entries: 0, inbox: 0, pending: 0 } };
  }

  const root = path.resolve(library.root);
  let dirs;
  try {
    dirs = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return { ok: true, bound: false, name: library.name, root: library.root, zones: [], totals: { entries: 0, inbox: 0, pending: 0 }, message: '库根不可访问：' + library.root };
  }

  const zones = [];
  for (const item of dirs) {
    if (!item.isDirectory()) continue;
    if (item.name.startsWith('_')) continue;
    if (item.name.startsWith('.')) continue;

    const zoneDir = path.join(root, item.name);
    const stats = await zoneStats(zoneDir);
    const hasPrivate = (await statSafe(path.join(zoneDir, '私有'))) !== null;
    const inbox = await walkFiles(path.join(root, '_inbox', item.name));
    inbox.sort((a, b) => b.ageDays - a.ageDays);

    zones.push({
      zone: item.name,
      entries: stats.entries,
      updatedAt: stats.latest === 0 ? '' : new Date(stats.latest).toISOString(),
      private: hasPrivate,
      inbox,
      inboxCount: inbox.length,
      staleCount: inbox.filter((row) => row.ageDays >= 30).length,
    });
  }

  // 公共区排最前，其余按名字。
  zones.sort((a, b) => {
    if (a.zone === '公共') return -1;
    if (b.zone === '公共') return 1;
    return a.zone.localeCompare(b.zone, 'zh-CN');
  });

  return {
    ok: true,
    bound: true,
    name: library.name,
    root: library.root,
    zones,
    totals: {
      entries: zones.reduce((sum, row) => sum + row.entries, 0),
      inbox: zones.reduce((sum, row) => sum + row.inboxCount, 0),
      pending: zones.reduce((sum, row) => sum + row.staleCount, 0),
    },
  };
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

function fileList(body) {
  const raw = body && Array.isArray(body.files) ? body.files : [];
  return raw.filter((row) => typeof row === 'string' && row.trim() !== '').map((row) => row.trim());
}

export function createHandler(prefix) {
  return async (req, res) => {
    const method = (req.method === undefined || req.method === null ? 'GET' : req.method).toUpperCase();
    const url = req.url === undefined || req.url === null ? '' : req.url;
    const pathOnly = url.split('?')[0] === undefined ? url : url.split('?')[0];
    const rest = pathOnly.startsWith(prefix) ? pathOnly.slice(prefix.length) : '';
    const action = rest.replace(/^\/+|\/+$/g, '');

    if (action !== '' && action !== 'state' && action !== 'draft' && action !== 'promote') {
      sendJson(res, 404, { ok: false, message: '未知路径：' + action });
      return;
    }

    try {
      if (action === '' || action === 'state') {
        sendJson(res, 200, await snapshot());
        return;
      }

      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, message: action + ' 只支持 POST' });
        return;
      }

      const body = await readBody(req);
      const zone = str(body.zone).trim();
      const files = fileList(body);
      if (zone === '') {
        sendJson(res, 400, { ok: false, message: '缺少分区名 zone' });
        return;
      }
      if (files.length === 0) {
        sendJson(res, 400, { ok: false, message: '没有选中文件' });
        return;
      }

      const library = await readLibrary();
      if (library.root === '') {
        sendJson(res, 400, { ok: false, message: '还没绑定知识库，请先在知识库面板建库' });
        return;
      }
      const root = path.resolve(library.root);

      if (action === 'draft') {
        const drafts = [];
        const failed = [];
        for (const file of files) {
          try {
            drafts.push(await draftOne(root, zone, file));
          } catch (error) {
            failed.push({ file, message: error instanceof Error ? error.message : String(error) });
          }
        }
        sendJson(res, 200, { ok: true, drafts, failed, state: await snapshot() });
        return;
      }

      const moved = [];
      const failed = [];
      for (const file of files) {
        try {
          moved.push(await promoteOne(root, zone, file));
        } catch (error) {
          failed.push({ file, message: error instanceof Error ? error.message : String(error) });
        }
      }
      sendJson(res, 200, { ok: true, moved, failed, state: await snapshot() });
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

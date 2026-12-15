/**
 * 把一个预设草稿渲染成「可安装的 bundle 目录」（两个文件）。
 *
 * 形态按 DSH 现行契约：bundle 目录 + package.json 里 dsh.bundle.patch 指向的
 * cordis.patch.yml，patch 里 insert 一条 `@deepseek-ai/dsh-agent-preset` 声明。
 * 我们不自己 install —— 安装要跑包管理与插件装载，那是 plugin_manager 的事。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bundleDir } from './store.js';
import { orderedEntries } from './catalog.js';
export const PRESET_PLUGIN = '@deepseek-ai/dsh-agent-preset';
export const PERSONA_PLUGIN = '@deepseek-ai/dsh-persona';
/** JSON 字符串就是合法的 YAML 双引号标量，用它避免手写转义。 */
function q(value) {
    return JSON.stringify(value);
}
export function personaText(draft) {
    const parts = [draft.persona.trim()];
    const boundaries = draft.boundaries.trim();
    if (boundaries !== '')
        parts.push('能力边界：' + boundaries);
    return parts.filter((item) => item !== '').join('\n\n');
}
export function renderPackageJson(draft) {
    return (JSON.stringify({
        name: '@local/dsh-preset-' + draft.id,
        version: '1.0.0',
        private: true,
        type: 'module',
        description: draft.description.trim() || draft.name + '（dsh-suite agent 预设）',
        dsh: { bundle: { patch: './cordis.patch.yml' } },
    }, null, 2) + '\n');
}
export function renderPatch(draft) {
    const lines = [];
    lines.push('- insert:');
    lines.push('    - id: preset-' + draft.id);
    lines.push('      name: ' + q(PRESET_PLUGIN));
    lines.push('      config:');
    lines.push('        id: ' + q(draft.id));
    lines.push('        name: ' + q(draft.name));
    if (draft.description.trim() !== '')
        lines.push('        description: ' + q(draft.description.trim()));
    lines.push('        order: ' + String(draft.order));
    lines.push('        plugins:');
    lines.push('          - id: persona');
    lines.push('            name: ' + q(PERSONA_PLUGIN));
    lines.push('            config:');
    lines.push('              prefix: ' + q(personaText(draft)));
    for (const entry of orderedEntries(draft.tools)) {
        lines.push('          - id: tool-' + entry.key);
        lines.push('            name: ' + q(entry.module));
    }
    return lines.join('\n') + '\n';
}
export async function writeBundle(draft) {
    const dir = bundleDir(draft.id);
    await mkdir(dir, { recursive: true });
    const files = ['package.json', 'cordis.patch.yml'];
    await writeFile(join(dir, 'package.json'), renderPackageJson(draft), 'utf8');
    await writeFile(join(dir, 'cordis.patch.yml'), renderPatch(draft), 'utf8');
    return { dir, files };
}
export function installHint(dir) {
    return ('用 plugin_manager 安装：action=install_bundle，target=' +
        dir +
        '；装完用 list_plugins 确认出现 id 为 preset-<预设 id> 的行');
}

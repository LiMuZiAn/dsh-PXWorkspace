/**
 * 同事端的「一键更新」：从主机拉清单，把每个文件写回本机插件目录。
 *
 * 安全约束：
 *   - 只接受清单里的 dsh-suite-* 包名与相对路径（由 payload.ts 校验）
 *   - 每写一个文件前先 mkdir -p，写入失败只记这一条（Windows 上被占用很常见）
 *   - 不删任何本地文件：只覆盖清单里列出的那些
 *   - 全部写完提示重启 DSH（ESM 已把旧代码读进内存，不重启不生效）
 *
 * 两条来源：
 *   - 已配对了主机 → 走主机 /api/hub/plugin/manifest 与 /plugin/file（同事端的常态）
 *   - 没配对（主机本机自测）→ 读本地 $DSH_HOME/dsh-suite/plugin-payload
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { homeDir, payloadRoot, readPayloadManifest, readPayloadFile, selfPackageRoot } from './payload.js';
import { readState, updateState } from './store.js';
function installRoot() {
    return dirname(selfPackageRoot());
}
/** 与 payload.ts 生成清单时同一算法：sha256 前 32 位。 */
function hashOf(body) {
    return createHash('sha256').update(body).digest('hex').slice(0, 32);
}
/** 本机这个文件是否已经和清单里那份一模一样；读不到就当不一致。 */
async function sameAsLocal(pkg, rel, sha256) {
    if (sha256 === '')
        return false;
    try {
        const body = await readFile(join(installRoot(), pkg, rel));
        return hashOf(body) === sha256;
    }
    catch {
        return false;
    }
}
async function readVersion(pkgRoot) {
    try {
        const raw = await readFile(join(pkgRoot, 'package.json'), 'utf8');
        const parsed = JSON.parse(raw);
        // 四段发布号优先（和主机清单同一套号），老包里没有就退回 semver。
        if (typeof parsed['dshSuiteVersion'] === 'string')
            return parsed['dshSuiteVersion'];
        return typeof parsed['version'] === 'string' ? parsed['version'] : '';
    }
    catch {
        return '';
    }
}
/** package.json 里的三段 semver，纯展示用。 */
async function readSemver(pkgRoot) {
    try {
        const raw = await readFile(join(pkgRoot, 'package.json'), 'utf8');
        const parsed = JSON.parse(raw);
        return typeof parsed['version'] === 'string' ? parsed['version'] : '';
    }
    catch {
        return '';
    }
}
/** 这台机器自己就是枢纽（拿自己的清单不该走网络）。 */
function isSelfHub(url) {
    try {
        const parsed = new URL(url);
        const host = parsed.hostname.toLowerCase();
        return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]' || host === '0.0.0.0';
    }
    catch {
        return false;
    }
}
async function remoteSource() {
    const state = await readState();
    const url = state.consumer.url.trim().replace(/\/+$/, '');
    const token = state.consumer.token.trim();
    if (url === '' || token === '')
        return undefined;
    // 自己连自己：直接读本地下发目录，别拿可能已吊销的 token 去请求 4318。
    if (isSelfHub(url))
        return undefined;
    return { url, token };
}
async function fetchRemoteManifest(source) {
    try {
        const res = await fetch(source.url + '/api/hub/plugin/manifest', {
            headers: { authorization: 'Bearer ' + source.token },
            signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) {
            const detail = await res.json().catch(() => undefined);
            const reason = typeof detail?.message === 'string' ? detail.message : '';
            return { error: '主机返回 HTTP ' + String(res.status) + (reason !== '' ? '：' + reason : '') };
        }
        const data = await res.json().catch(() => undefined);
        if (data === undefined || !Array.isArray(data.files))
            return { error: '主机返回的清单格式不对（没有 files 数组）' };
        return {
            manifest: { version: String(data.version ?? ''), builtAt: String(data.builtAt ?? ''), packages: Number(data.packages ?? 0), files: data.files },
            error: '',
        };
    }
    catch (error) {
        const message = String(error.message ?? error);
        return { error: '连不上主机（' + message + '）：检查主机是否开着、4318 是否放行、地址是否写对' };
    }
}
export async function checkUpdate() {
    const local = await readPayloadManifest();
    const source = await remoteSource();
    const fetched = source === undefined ? undefined : await fetchRemoteManifest(source);
    const remote = fetched?.manifest;
    const manifest = remote ?? local;
    const localVersion = await readVersion(selfPackageRoot());
    const localSemver = await readSemver(selfPackageRoot());
    const applied = (await readState()).consumer.appliedBuiltAt ?? '';
    const builtAt = manifest?.builtAt ?? '';
    // 逐文件比指纹：版本号相同但内容变了（或上次更新残缺）都能看出来；
    // 反过来，文件全都一致时即使 builtAt 变了也不该提示「有新版本」，否则会没完没了地重写+重启。
    let pendingFiles = 0;
    if (manifest !== undefined) {
        for (const file of manifest.files) {
            if (!(await sameAsLocal(file.pkg, file.path, file.sha256)))
                pendingFiles += 1;
        }
    }
    return {
        remoteVersion: manifest?.version ?? '',
        localVersion,
        builtAt,
        files: manifest?.files.length ?? 0,
        // 本机就是枢纽（读的是自己的下发目录）时没有「更新」一说，只比版本号；
        // 从主机取清单时再加上 builtAt 比较——同版本号但内容变了也要提示。
        updateAvailable: manifest !== undefined && (pendingFiles > 0 || manifest.version !== localVersion),
        payloadDir: remote !== undefined && source !== undefined ? source.url + '/api/hub/plugin' : payloadRoot(),
        installRoot: installRoot(),
        missing: manifest === undefined && remote === undefined,
        source: remote !== undefined ? 'host' : 'local',
        hubUrl: source?.url ?? '',
        localSemver,
        pendingFiles,
        remoteError: fetched?.error ?? '',
    };
}
export async function applyUpdate(origin) {
    const source = await remoteSource();
    const remote = source === undefined ? undefined : (await fetchRemoteManifest(source)).manifest;
    const manifest = remote ?? (await readPayloadManifest());
    if (manifest === undefined) {
        return {
            ok: false,
            version: '',
            written: 0,
            unchanged: 0,
            failed: [],
            installRoot: installRoot(),
            restartRequired: false,
            message: source === undefined
                ? '既没配对主机，本机也没有插件下发目录（' + payloadRoot() + '）。先「配对」，或让主机跑一次 npm run payload。'
                : '主机上还没有插件下发目录；让主机跑一次 npm run payload（然后在主机面板点「发布」不必要，清单会自动出现）。',
        };
    }
    const viaHost = remote !== undefined && source !== undefined;
    const failed = [];
    let written = 0;
    let unchanged = 0;
    for (const file of manifest.files) {
        // 已经一模一样的文件不下载、不覆盖：既省带宽，也避免「再点一次更新就又把文件全写一遍，然后还得重启」。
        if (await sameAsLocal(file.pkg, file.path, file.sha256)) {
            unchanged += 1;
            continue;
        }
        let body;
        try {
            if (viaHost) {
                const url = source.url +
                    '/api/hub/plugin/file?pkg=' +
                    encodeURIComponent(file.pkg) +
                    '&path=' +
                    encodeURIComponent(file.path);
                const res = await fetch(url, { headers: { authorization: 'Bearer ' + source.token }, signal: AbortSignal.timeout(15000) });
                if (!res.ok) {
                    failed.push({ pkg: file.pkg, path: file.path, reason: 'HTTP ' + String(res.status) });
                    continue;
                }
                body = Buffer.from(await res.arrayBuffer());
            }
            else {
                const local = await readPayloadFile(file.pkg, file.path);
                if (!local.ok) {
                    failed.push({ pkg: file.pkg, path: file.path, reason: local.message });
                    continue;
                }
                body = local.body;
            }
        }
        catch (error) {
            failed.push({ pkg: file.pkg, path: file.path, reason: String(error.message) });
            continue;
        }
        const target = join(installRoot(), file.pkg, file.path);
        try {
            await mkdir(dirname(target), { recursive: true });
            await writeFile(target, body);
            written += 1;
        }
        catch (error) {
            failed.push({ pkg: file.pkg, path: file.path, reason: String(error.message) });
        }
    }
    if (written > 0 && manifest.builtAt !== '') {
        try {
            await updateState((state) => {
                state.consumer.appliedBuiltAt = manifest.builtAt;
                return undefined;
            });
        }
        catch {
            /* 记录失败不影响更新本身 */
        }
    }
    return {
        ok: failed.length === 0,
        version: manifest.version,
        written,
        unchanged,
        failed,
        installRoot: installRoot(),
        restartRequired: written > 0,
        message: written === 0 && failed.length === 0
            ? '已经是最新（' + String(unchanged) + ' 个文件全部一致），不用更新，也不用重启。'
            : written === 0
                ? '一个文件都没写成：' + (failed[0]?.reason ?? '未知原因')
                : '已' + (viaHost ? '从主机' : '从本机目录') + '更新 ' + String(written) + ' 个文件到 v' + manifest.version +
                    (unchanged > 0 ? '（' + String(unchanged) + ' 个本来就一致，已跳过）' : '') +
                    (failed.length > 0 ? '（' + String(failed.length) + ' 个失败）' : '') +
                    '。重启 DSH 后生效。',
    };
}
export { homeDir };

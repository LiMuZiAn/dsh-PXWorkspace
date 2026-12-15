/**
 * 面板写操作的远程审批闸门。
 *
 * 为什么需要：tools/pre-execute 只拦模型发起的工具调用；同事在面板上点「保存 / 删除」
 * 走的是本包自己的 HTTP 路由，完全绕开工具面。这里在服务层统一补一道：
 * 把「工具名 + 参数」交给本机协同层判定，需要主机批准就直接抛错，界面显示原因。
 *
 * 语义与协同层一致：没配对、角色是 owner、主机是回环时都放行；主机连不上也放行（不等同离线禁用）。
 */
let origin = '';
/** 由 index.ts 在 webServer 就位后注入本机 DSH 地址。 */
export function setRemoteOrigin(value) {
    origin = value;
}
async function ask(tool, args) {
    if (origin === '')
        return undefined;
    try {
        const res = await fetch(origin + '/api/dsh-suite-collab/remote-gate', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ tool: tool, args: args }),
            signal: AbortSignal.timeout(6000),
        });
        if (!res.ok)
            return undefined;
        const data = await res.json().catch(() => undefined);
        if (data === undefined || data.ok !== true)
            return undefined;
        return { allow: data.allow !== false, message: String(data.message ?? '') };
    }
    catch {
        return undefined;
    }
}
/** 需要主机批准时抛错；判定不了（没配对 / 连不上）就不挡人。 */
export async function guardRemote(tool, args) {
    const result = await ask(tool, args);
    if (result !== undefined && result.allow === false) {
        throw new Error(result.message === '' ? '这次修改需要主机批准（跨机审批）。' : result.message);
    }
}

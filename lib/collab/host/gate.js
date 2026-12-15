/**
 * 远程审批闸门（HTTP 面与工具面共用）。
 *
 * 面板上的「保存」走的是 HTTP 路由，不经过 tools/pre-execute ——
 * 只在工具面拦截等于没拦，所以两边都要过这里。
 */
import { signatureOf } from './policy.js';
import { lookupRemote, remoteGateActive, requestRemote, toolLabel } from './remote.js';
import { readCached } from './store.js';
export async function remoteGate(tool, args, member) {
    if (!remoteGateActive(readCached().identity.role))
        return { allow: true, code: 'gate-off', message: '' };
    const signature = signatureOf(tool, args);
    const hit = await lookupRemote(tool, signature);
    const label = toolLabel(tool);
    if (hit.status === 'approved')
        return { allow: true, code: 'approved', message: '' };
    if (hit.unreachable === true) {
        console.warn('[dsh-suite-collab] 主机连不上，放行「' + tool + '」');
        return { allow: true, code: 'unreachable', message: '' };
    }
    if (hit.status === 'pending') {
        return {
            allow: false,
            code: 'pending',
            message: '「' + label + '」已提交到主机审批（' + (hit.id ?? '') + '），主机还没批。批完再保存一次即可。',
            approvalId: hit.approvalId,
        };
    }
    if (hit.status === 'rejected') {
        return {
            allow: false,
            code: 'rejected',
            message: '主机驳回了「' + label + '」这次修改：' + (hit.message !== undefined && hit.message !== '' ? hit.message : '（没写原因）'),
            approvalId: hit.approvalId,
        };
    }
    const sent = await requestRemote({ tool, signature, detail: args, member });
    if (!sent.ok) {
        return { allow: false, code: 'request-failed', message: '「' + label + '」需要主机批准，但申请没发出去：' + sent.message };
    }
    return {
        allow: false,
        code: 'requested',
        message: '「' + label + '」已提交到主机审批（' + (sent.id ?? '') + '）。等主机在协同审批里批准，再保存一次即可。',
        approvalId: sent.approvalId,
    };
}

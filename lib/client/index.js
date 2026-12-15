// dsh-PXWorkspace — 合并后的统一浏览器半（原 7 个插件：collab, kb, workflow, agent, hub, team, daily）
// 每个模块的 factory 保持独立作用域；外层统一向 __ModuleLoader__ 注册一个 dsh-PXWorkspace 模块。
// ===== merged from dsh-suite-collab =====
function suiteFactory_collab(require) {
    const React = require('react')
    const h = React.createElement
      const GLASS_ONLY = {
        background: 'color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 58%, transparent)',
        backdropFilter: 'blur(18px) saturate(140%)',
        WebkitBackdropFilter: 'blur(18px) saturate(140%)',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.28))',
        borderRadius: 16,
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.14)',
        margin: 12,
      }
      const STATUS_COLORS = { pending: '#f59e0b', approved: '#22c55e', rejected: '#ef4444' }
      function statusColor(status) { return STATUS_COLORS[status] || '#64748b' }


    const ID = 'dsh-suite-collab'
    const LABEL = '协同审批'
    const API = 'api/' + ID + '/'

    const ROLE_LABEL = { owner: '工作区所有者', member: '共享成员', unconfigured: '未配置' }
    const STATUS_LABEL = { pending: '待审批', approved: '已批准', rejected: '已驳回' }

    /** 工具 → 人话。审批单标题里也带 kind，这里只做展示兜底。 */
    const TOOL_LABEL = {
      kb_create: '创建知识库',
      workflow_create: '注册工作流',
      suite_agent_create: '创建智能体预设',
      write: '写文件',
      edit: '改文件',
      bash: '执行命令',
      ops_bash: '执行命令',
      request: '人工申请',
    }

    /** 判定顺序（与 Host 的 policy.ts 一一对应，仅作展示）。 */
    const POLICY_STEPS = [
      ['未配置角色', '放行', 'role-unconfigured：门禁不生效，此时按提示先配置身份'],
      ['工作区所有者', '放行', 'owner 对任何工具都放行'],
      ['所有者保留操作', '拒绝', 'interrupt_agent / plugin_manager 写操作，共享成员无权'],
      ['只读平台操作', '放行', 'plugin_manager 的 list/get/show/inspect 属只读'],
      ['设计阶段工具', '放行', 'kb_design / workflow_design / suite_agent_design 不写盘'],
      ['共享资产创建', '登记草稿', 'scope/permissions 为 shared 时先登记；待审批期间拒绝，批准后同参数放行'],
      ['写类工具', '按路径判定', '路径全在授权 roots 内放行（in-scope），否则拒绝（out-of-scope）'],
      ['自由命令', '按路径判定', '命令里出现 roots 之外的绝对路径才拒绝（free-form-write）'],
      ['其余工具', '放行', 'default-allow：读、检索、状态查询不受限'],
    ]

    const s = {
      page: Object.assign({ padding: '20px 24px', fontSize: 14, lineHeight: 1.65, maxWidth: 1000, maxHeight: 'calc(100vh - 24px)', overflow: 'auto' }, GLASS_ONLY),
      row: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      card: {
        border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,0.28))',
        borderRadius: 10,
        padding: '12px 14px',
        marginBottom: 10,
      },
      muted: { opacity: 0.62 },
      small: { fontSize: 12 },
      mono: {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 12,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        margin: '6px 0 0',
      },
      input: { padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.45)', fontSize: 13, minWidth: 160 },
      area: {
        padding: '6px 8px',
        borderRadius: 6,
        border: '1px solid rgba(128,128,128,0.45)',
        fontSize: 12,
        width: '100%',
        minHeight: 56,
        fontFamily: 'ui-monospace, monospace',
      },
      btn: { padding: '4px 12px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.45)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13 },
      btnPrimary: { padding: '4px 12px', borderRadius: 6, border: '1px solid #3b7ddd', background: '#3b7ddd', color: '#fff', cursor: 'pointer', fontSize: 13 },
      badge: { padding: '1px 8px', borderRadius: 999, border: '1px solid rgba(128,128,128,0.45)', fontSize: 12, whiteSpace: 'nowrap' },
      chip: { padding: '1px 8px', borderRadius: 6, background: 'rgba(128,128,128,0.14)', fontSize: 12, whiteSpace: 'nowrap' },
      h3: { fontSize: 15, margin: '18px 0 8px' },
    }

    async function callApi(path, body) {
      const init =
        body === undefined
          ? { headers: { accept: 'application/json' } }
          : {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(body),
            }
      const res = await fetch(API + path, init)
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.ok === false) throw new Error(data.message || 'HTTP ' + res.status)
      return data
    }

    function useCollab() {
      const [view, setView] = React.useState({ loading: true, error: '', data: undefined })
      const reload = React.useCallback(() => {
        let alive = true
        setView(function (prev) {
          return { loading: true, error: prev.error, data: prev.data }
        })
        callApi('state')
          .then(function (data) {
            if (alive) setView({ loading: false, error: '', data: data })
          })
          .catch(function (err) {
            if (!alive) return
            setView({ loading: false, error: String(err && err.message ? err.message : err), data: undefined })
          })
        return function () {
          alive = false
        }
      }, [])
      React.useEffect(reload, [reload])
      return [view, reload]
    }

    function todayKey() {
      const now = new Date()
      const month = String(now.getMonth() + 1).padStart(2, '0')
      const day = String(now.getDate()).padStart(2, '0')
      return now.getFullYear() + '-' + month + '-' + day
    }

    function timeText(value) {
      if (!value) return ''
      return String(value).replace('T', ' ').replace(/\..*$/, '').replace(/Z$/, '')
    }

    /** 从审批单参数里抽「这次到底会动什么」，比整段 JSON 好读得多。 */
    function impactOf(item) {
      const detail = item && item.detail
      const lines = []
      if (!detail || typeof detail !== 'object') return lines
      const pathKeys = /(root|roots|path|paths|dir|target|location|workspace|file|bundlesRoot)/i
      const idKeys = /^(id|name|slug|kind|permissions|scope)$/i
      Object.entries(detail).forEach(function (entry) {
        const key = entry[0]
        const value = entry[1]
        if (value === null || value === undefined || value === '') return
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
          if (pathKeys.test(key)) lines.push([key, String(value)])
          else if (idKeys.test(key)) lines.push([key, String(value)])
        } else if (Array.isArray(value) && pathKeys.test(key)) {
          const flat = value.filter(function (one) {
            return typeof one === 'string' || typeof one === 'number'
          })
          if (flat.length > 0) lines.push([key, flat.join('、')])
        }
      })
      return lines
    }

    // ---------------------------------------------------------------- 纪律面板

    const DISCIPLINES = [
      {
        label: '协同纪律',
        api: 'api/dsh-shared-collab/state',
        note: 'shared-collab-law',
        fields: [
          ['成员名', 'memberName'],
          ['当前角色', 'memberRole'],
          ['授权范围', 'workspaceScope'],
        ],
      },
    ]

    function DisciplinePane(props) {
      const items = props.items
      const [views, setViews] = React.useState(function () {
        return items.map(function () {
          return { status: 'loading' }
        })
      })
      const load = React.useCallback(
        function () {
          items.forEach(function (item, index) {
            fetch(item.api, { headers: { accept: 'application/json' } })
              .then(function (response) {
                if (!response.ok) throw new Error('HTTP ' + response.status)
                return response.json()
              })
              .then(function (data) {
                setViews(function (current) {
                  return current.map(function (view, position) {
                    return position === index ? { status: 'ready', data: data } : view
                  })
                })
              })
              .catch(function (error) {
                setViews(function (current) {
                  return current.map(function (view, position) {
                    return position === index
                      ? { status: 'failed', message: String(error && error.message ? error.message : error) }
                      : view
                  })
                })
              })
          })
        },
        [items],
      )
      React.useEffect(
        function () {
          load()
        },
        [load],
      )
      return h(
        'div',
        { style: { display: 'grid', gap: 16 } },
        items.map(function (item, index) {
          const view = views[index] || { status: 'loading' }
          const data = view.status === 'ready' ? view.data : undefined
          return h(
            'div',
            {
              key: item.label,
              style: {
                border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,0.28))',
                borderRadius: 12,
                padding: '14px 16px',
                background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.06))',
              },
            },
            h(
              'div',
              { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 } },
              h('strong', { style: { fontSize: 14 } }, item.label),
              item.note ? h('span', { style: { fontSize: 12, opacity: 0.65 } }, item.note) : null,
              h('button', { type: 'button', onClick: load, style: { ...s.btn, marginLeft: 'auto' } }, '刷新'),
            ),
            view.status === 'failed'
              ? h('p', { style: { fontSize: 12, opacity: 0.75, margin: '0 0 8px' } }, '读不到接口（' + view.message + '）：纪律本身仍然生效，这里只是展示。')
              : null,
            data && item.fields
              ? h(
                  'div',
                  { style: { display: 'grid', gap: 4, marginBottom: 10, fontSize: 12.5 } },
                  item.fields.map(function (pair) {
                    return h(
                      'div',
                      { key: pair[1] },
                      h('span', { style: { opacity: 0.65 } }, pair[0] + '：'),
                      String(data[pair[1]] === undefined || data[pair[1]] === '' ? '未配置' : data[pair[1]]),
                    )
                  }),
                )
              : null,
            view.status === 'loading' ? h('p', { style: { fontSize: 12, opacity: 0.7, margin: 0 } }, '读取中…') : null,
            data
              ? h(
                  'pre',
                  { style: { margin: 0, fontSize: 12.5, lineHeight: 1.75, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit' } },
                  String(data.text || ''),
                )
              : null,
          )
        }),
      )
    }

    // ---------------------------------------------------------------- 身份编辑

    function Field(props) {
      return h(
        'label',
        { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, ...(props.style || {}) } },
        h('span', { style: s.muted }, props.label),
        props.children,
      )
    }

    // 安全账号：切成共享成员后，面板里改不回 owner 的回归通道。
    // 登录成功 = 角色直接变成 owner（最高权限）。密码只在这次请求里用，不存前端。
    function LoginCard(props) {
      const [account, setAccount] = React.useState('lian')
      const [password, setPassword] = React.useState('')
      const [msg, setMsg] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const security = props.data && props.data.security ? props.data.security : {}
      const role = props.data && props.data.identity ? props.data.identity.role : 'unconfigured'
      const submit = function () {
        if (password === '') {
          setMsg('请先填密码')
          return
        }
        setBusy(true)
        setMsg('')
        callApi('login', { account: account, password: password })
          .then(function () {
            setPassword('')
            setMsg('登录成功：当前角色 owner（最高权限）')
            props.onSaved()
          })
          .catch(function (err) {
            setMsg('登录失败：' + String(err && err.message ? err.message : err))
          })
          .then(function () {
            setBusy(false)
          })
      }
      return h(
        'div',
        { style: { ...s.card, marginTop: 12 } },
        h(
          'div',
          { style: { ...s.row, justifyContent: 'space-between' } },
          h('div', { style: { fontWeight: 600, fontSize: 14 } }, '安全账号'),
          h(
            'div',
            { style: { fontSize: 12, ...s.muted } },
            role === 'owner' ? '当前已是 owner' : '当前角色：' + role + '（登录后可改所有者设置）',
          ),
        ),
        h(
          'div',
          { style: { ...s.row, marginTop: 8 } },
          h('input', {
            style: { ...s.input, width: 120 },
            placeholder: '账号',
            value: account,
            onChange: function (e) {
              setAccount(e.target.value)
            },
          }),
          h('input', {
            style: { ...s.input, width: 160 },
            type: 'password',
            placeholder: '密码',
            value: password,
            onChange: function (e) {
              setPassword(e.target.value)
            },
            onKeyDown: function (e) {
              if (e.key === 'Enter') submit()
            },
          }),
          h('button', { style: s.btnPrimary, disabled: busy, onClick: submit }, busy ? '登录中…' : '用安全账号登录'),
        ),
        h(
          'div',
          { style: { fontSize: 12, marginTop: 6, ...s.muted } },
          msg ||
            (security.lastLoginAt
              ? '上次登录：' + String(security.lastLoginAt) + (security.account ? '（账号 ' + security.account + '）' : '')
              : '登录后角色直接变成 owner：能改身份与授权范围、裁决审批、清审批单、调 plugin_manager。'),
        ),
      )
    }

    function IdentityEditor(props) {
      const data = props.data
      const onSaved = props.onSaved
      const [draft, setDraft] = React.useState({ member: '', role: '', workspace: '', roots: '', exemptSessions: '' })
      const [busy, setBusy] = React.useState(false)
      const [message, setMessage] = React.useState('')
      React.useEffect(
        function () {
          if (!data) return
          setDraft({
            member: data.identity.member || '',
            role: data.identity.rawRole || '',
            workspace: data.identity.workspace || '',
            roots: (data.scope.roots || []).join('\n'),
            exemptSessions: ((data.identity && data.identity.exemptSessions) || []).join('\n'),
          })
        },
        [data],
      )
      const save = function () {
        setBusy(true)
        setMessage('')
        const payload = Object.assign({}, draft, {
          exemptSessions: String(draft.exemptSessions || '')
            .split(/[,\s]+/)
            .map(function (item) { return item.trim() })
            .filter(function (item) { return item !== '' }),
        })
        callApi('config', payload)
          .then(function () {
            setMessage('已保存')
            if (onSaved) onSaved()
          })
          .catch(function (err) {
            setMessage('保存失败：' + String(err && err.message ? err.message : err))
          })
          .finally(function () {
            setBusy(false)
          })
      }
      return h(
        'div',
        { style: s.card },
        h(
          'div',
          { style: s.row },
          h('div', { style: { fontWeight: 600 } }, '身份与授权范围'),
          h('span', { style: { ...s.badge, ...s.muted } }, '角色留空 = 门禁不生效'),
        ),
        h(
          'div',
          { style: { display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 10 } },
          h(
            Field,
            { label: '成员署名' },
            h('input', {
              style: s.input,
              value: draft.member,
              placeholder: '例如 李安',
              onChange: function (e) {
                setDraft({ ...draft, member: e.target.value })
              },
            }),
          ),
          h(
            Field,
            { label: '角色' },
            h(
              'select',
              {
                style: s.input,
                value: draft.role,
                onChange: function (e) {
                  setDraft({ ...draft, role: e.target.value })
                },
              },
              h('option', { value: '' }, '未配置（门禁关闭）'),
              h('option', { value: 'owner' }, '工作区所有者'),
              h('option', { value: 'member' }, '共享成员'),
            ),
          ),
          h(
            Field,
            { label: '工作区' },
            h('input', {
              style: s.input,
              value: draft.workspace,
              placeholder: '路径或标识',
              onChange: function (e) {
                setDraft({ ...draft, workspace: e.target.value })
              },
            }),
          ),
        ),
        h(
          Field,
          { label: '授权范围 roots（每行一个绝对路径；共享成员只能写这些目录之下）', style: { marginTop: 10 } },
          h('textarea', {
            style: s.area,
            value: draft.roots,
            placeholder: 'D:\\DSHWooK',
            onChange: function (e) {
              setDraft({ ...draft, roots: e.target.value })
            },
          }),
        ),
        h(
          Field,
          {
            label: '豁免会话（每行一个会话 ID；这些会话始终按所有者放行，本机调试用）',
            style: { marginTop: 10 },
          },
          h('textarea', {
            style: Object.assign({}, s.area, { minHeight: 52 }),
            value: draft.exemptSessions,
            placeholder: 'session-xxxxxxxx-…（从拒绝日志的会话 ID 里复制）',
            onChange: function (e) {
              setDraft({ ...draft, exemptSessions: e.target.value })
            },
          }),
        ),
        h(
          'div',
          { style: { ...s.row, marginTop: 10 } },
          h('button', { style: s.btnPrimary, disabled: busy, onClick: save }, busy ? '保存中…' : '保存'),
          message ? h('span', { style: { fontSize: 12, ...s.muted } }, message) : null,
        ),
      )
    }

    // ---------------------------------------------------------------- 审批单

    function ApprovalCard(props) {
      const item = props.item
      const decidable = props.decidable === true
      const onDecided = props.onDecided
      const onError = props.onError
      const [busy, setBusy] = React.useState(false)
      const [note, setNote] = React.useState('')
      const [expanded, setExpanded] = React.useState(false)
      const decide = function (action) {
        setBusy(true)
        callApi('decide', { id: item.id, action: action, note: note })
          .then(function () {
            setBusy(false)
            if (onDecided) onDecided()
          })
          .catch(function (err) {
            setBusy(false)
            if (onError) onError(String(err && err.message ? err.message : err))
          })
      }
      const impact = impactOf(item)
      const approved = item.status === 'approved'
      return h(
        'div',
        { style: s.card },
        h(
          'div',
          { style: s.row },
          h('span', { style: s.badge }, TOOL_LABEL[item.kind] || item.kind || 'request'),
          h('span', { style: { fontWeight: 600 } }, item.title),
          h('span', { style: { ...s.small, ...s.muted } }, String(item.kind || '')),
          h(
            'span',
            { style: { ...s.small, ...s.muted, marginLeft: 'auto' } },
            timeText(item.at) + ' · ' + (item.requester && item.requester.member ? item.requester.member : '未署名'),
          ),
        ),
        impact.length > 0
          ? h(
              'div',
              { style: { display: 'grid', gap: 2, marginTop: 8, fontSize: 12.5 } },
              impact.map(function (pair) {
                return h(
                  'div',
                  { key: pair[0] },
                  h('span', { style: s.muted }, pair[0] + '：'),
                  h('span', { style: { fontFamily: 'ui-monospace, monospace' } }, pair[1]),
                )
              }),
            )
          : h('div', { style: { fontSize: 12.5, ...s.muted, marginTop: 8 } }, '这条申请没有可展示的路径参数，展开原始参数查看。'),
        h(
          'div',
          { style: { ...s.row, marginTop: 8, fontSize: 12, ...s.muted } },
          h('span', { style: s.chip }, '签名 ' + String(item.signature || '')),
          h('span', null, '批准只对这次完全相同的参数生效；换参数会重新登记待审批。'),
        ),
        h(
          'div',
          { style: { marginTop: 6 } },
          h(
            'button',
            {
              style: { ...s.btn, padding: '2px 8px', fontSize: 12 },
              onClick: function () {
                setExpanded(!expanded)
              },
            },
            expanded ? '收起原始参数' : '展开原始参数',
          ),
          expanded
            ? h('pre', { style: s.mono }, JSON.stringify(item.detail === undefined ? null : item.detail, null, 2))
            : null,
        ),
        decidable
          ? h(
              'div',
              { style: { ...s.row, marginTop: 10 } },
              h('input', {
                style: { ...s.input, flex: 1, minWidth: 200 },
                value: note,
                placeholder: '备注（可选，会写进裁决记录）',
                onChange: function (e) {
                  setNote(e.target.value)
                },
              }),
              h(
                'button',
                {
                  style: s.btnPrimary,
                  disabled: busy,
                  onClick: function () {
                    decide('approve')
                  },
                },
                busy ? '处理中…' : '批准',
              ),
              h(
                'button',
                {
                  style: s.btn,
                  disabled: busy,
                  onClick: function () {
                    decide('reject')
                  },
                },
                '驳回',
              ),
            )
          : h(
              'div',
              { style: { ...s.row, marginTop: 8, fontSize: 12, ...s.muted } },
              h('span', { style: Object.assign({}, s.badge, { color: statusColor(item.status), borderColor: statusColor(item.status) }) }, STATUS_LABEL[item.status] || item.status),
              h('span', null, timeText(item.decidedAt)),
              item.decidedBy ? h('span', null, '· ' + item.decidedBy) : null,
              item.note ? h('span', null, '· ' + item.note) : null,
            ),
        approved
          ? h(
              'div',
              { style: { marginTop: 8, fontSize: 12.5 } },
              '已批准：回到原会话用原参数再调一次 ',
              h('span', { style: s.chip }, String(item.kind || '')),
              ' 即可放行（同签名免重复审批）。',
            )
          : null,
      )
    }

    // ---------------------------------------------------------------- 拒绝日志（聚合）

    function DenialList(props) {
      const items = props.items || []
      const [openKeys, setOpenKeys] = React.useState({})
      if (items.length === 0) return h('div', { style: { fontSize: 13, ...s.muted } }, '最近没有被门禁拒绝的调用。')
      const groups = []
      const index = {}
      items.forEach(function (item) {
        const key = String(item.tool) + '|' + String(item.code)
        if (index[key] === undefined) {
          index[key] = groups.length
          groups.push({ key: key, tool: item.tool, code: item.code, reason: item.reason, count: 0, last: item.at, sessions: [] })
        }
        const group = groups[index[key]]
        group.count += 1
        if (item.at && String(item.at) > String(group.last)) {
          group.last = item.at
          group.reason = item.reason
        }
        const sid = String(item.sessionId || '')
        if (sid && group.sessions.indexOf(sid) < 0) group.sessions.push(sid)
      })
      return h(
        'div',
        null,
        groups.map(function (group) {
          const open = openKeys[group.key] === true
          return h(
            'div',
            { key: group.key, style: s.card },
            h(
              'div',
              { style: s.row },
              h('span', { style: s.badge }, group.code),
              h('span', { style: { fontWeight: 600 } }, String(group.tool)),
              h('span', { style: s.chip }, '×' + group.count),
              h('span', { style: { ...s.small, ...s.muted, marginLeft: 'auto' } }, timeText(group.last)),
            ),
            h('div', { style: { fontSize: 12.5, marginTop: 6 } }, String(group.reason || '')),
            h(
              'button',
              {
                style: { ...s.btn, padding: '2px 8px', fontSize: 12, marginTop: 6 },
                onClick: function () {
                  const next = { ...openKeys }
                  next[group.key] = !open
                  setOpenKeys(next)
                },
              },
              open ? '收起细节' : '展开细节',
            ),
            open
              ? h(
                  'div',
                  { style: { marginTop: 6, fontSize: 12, ...s.muted } },
                  '触发会话：' + (group.sessions.length > 0 ? group.sessions.join('、') : '未知'),
                )
              : null,
          )
        }),
      )
    }

    // ---------------------------------------------------------------- 策略速查

    function PolicyPane() {
      return h(
        'div',
        { style: s.card },
        h('div', { style: { fontWeight: 600, marginBottom: 8 } }, '判定顺序（自上而下，命中即停）'),
        h(
          'div',
          { style: { display: 'grid', gap: 6, fontSize: 12.5 } },
          POLICY_STEPS.map(function (step, i) {
            return h(
              'div',
              { key: step[0], style: { display: 'flex', gap: 10, alignItems: 'baseline' } },
              h('span', { style: { ...s.muted, minWidth: 18 } }, String(i + 1) + '.'),
              h('span', { style: { minWidth: 96, fontWeight: 600 } }, step[0]),
              h('span', { style: { ...s.badge, minWidth: 60, textAlign: 'center' } }, step[1]),
              h('span', { style: s.muted }, step[2]),
            )
          }),
        ),
        h(
          'div',
          { style: { marginTop: 10, fontSize: 12, ...s.muted } },
          '私有资产（scope 为 private 或不带范围字段）不需要审批；只有共享资产创建才会登记草稿。',
        ),
      )
    }

    // ---------------------------------------------------------------- 主面板


    // 宿主里跑的是旧代码时给出的提示（重复注册会让旧 handler 继续服务，rebuild 后不重载就看不到新行为）
    function StaleBanner({ build }) {
      if (!build || !build.stale) return null
      return h(
        'div',
        {
          style: {
            border: '1px solid rgba(217,83,79,0.6)',
            background: 'rgba(217,83,79,0.10)',
            borderRadius: 8,
            padding: '8px 10px',
            marginBottom: 10,
            fontSize: 12,
          },
        },
        h('strong', null, '宿主里跑的是旧代码。'),
        ' 磁盘上的版本（' + build.onDisk + '）比载入的（' + build.loaded + '）新——接口和界面都还是旧的。到「插件」页把这个插件关再开，或重启 DSH。',
      )
    }

    class Safe extends React.Component {
      constructor(props) {
        super(props)
        this.state = { err: '' }
      }
      static getDerivedStateFromError(error) {
        return { err: String((error && error.message) || error) }
      }
      render() {
        if (this.state.err !== '') {
          return h('div', { style: { padding: 12, border: '1px solid rgba(127,127,127,0.3)', borderRadius: 8 } },
            h('strong', { style: { color: '#c0392b' } }, '面板渲染出错'),
            h('div', { style: { fontSize: 12, opacity: 0.75, marginTop: 4 } }, this.state.err),
            h('button', { style: { marginTop: 8 }, onClick: () => this.setState({ err: '' }) }, '重试'),
          )
        }
        return this.props.children
      }
    }

    function PanelGuard() {
      return h(Safe, null, h(Panel))
    }

    function Panel() {
      const pair = useCollab()
      const view = pair[0]
      const reload = pair[1]
      const [error, setError] = React.useState('')
      const [toolFilter, setToolFilter] = React.useState('')
      const [personFilter, setPersonFilter] = React.useState('')
      const [showDiscipline, setShowDiscipline] = React.useState(false)
      const [showPolicy, setShowPolicy] = React.useState(false)
      const data = view.data
      const role = data && data.identity ? data.identity.role : 'unconfigured'
      const isOwner = role === 'owner'
      const pending = data && data.approvals ? data.approvals.pending : []
      const recent = data && data.approvals ? data.approvals.recent : []
      const denials = data && data.denials ? data.denials : []
      const today = todayKey()
      const todayDenials = denials.filter(function (item) {
        return String(item.at || '').indexOf(today) === 0
      })
      const kinds = []
      pending.forEach(function (item) {
        if (kinds.indexOf(item.kind) < 0) kinds.push(item.kind)
      })
      const visible = pending.filter(function (item) {
        if (toolFilter !== '' && item.kind !== toolFilter) return false
        if (personFilter !== '') {
          const who = item.requester && item.requester.member ? String(item.requester.member) : ''
          if (who.indexOf(personFilter) < 0) return false
        }
        return true
      })
      const runAction = function (fn) {
        return function () {
          setError('')
          Promise.resolve(fn())
            .then(function () {
              reload()
            })
            .catch(function (err) {
              setError(String(err && err.message ? err.message : err))
            })
        }
      }

      const header = h(
        'div',
        { style: { ...s.row, justifyContent: 'space-between', marginBottom: 4 } },
        h('h2', { style: { margin: 0, fontSize: 18 } }, LABEL),
        h(
          'div',
          { style: s.row },
          h('span', { style: s.badge }, '角色：' + (ROLE_LABEL[role] || role)),
          h('span', { style: s.badge }, '待审批 ' + pending.length),
          h('span', { style: s.badge }, '今日拒绝 ' + todayDenials.length),
          h('button', { style: s.btn, onClick: reload }, view.loading ? '刷新中…' : '刷新'),
        ),
      )

      const intro = h(
        'p',
        { style: { margin: '0 0 14px', fontSize: 13, ...s.muted } },
        '权限门禁与审批流 · 共享成员的越权写会在工具分发层被拒绝并在此登记待审批草稿；所有者批准后，用原参数重试即可放行。',
      )

      if (!data) {
        return h(
          'div',
          { style: s.page },
          header,
          intro,
          view.error
            ? h(
                'div',
                { style: s.card },
                h('div', { style: { fontWeight: 600, marginBottom: 6 } }, 'Host 状态读不到'),
                h('div', { style: { fontSize: 13 } }, String(view.error)),
                h(
                  'div',
                  { style: { fontSize: 12, ...s.muted, marginTop: 6 } },
                  '检查插件是否启用、接口是否可在浏览器里访问：' + API + 'state',
                ),
              )
            : h('div', { style: { fontSize: 13, ...s.muted } }, '正在读取 Host 状态…'),
        )
      }

      return h(
        'div',
        { style: s.page },
        h(StaleBanner, { build: data && data.build }),
        header,
        intro,
        error ? h('div', { style: s.card }, error) : null,
        h(IdentityEditor, { data: data, onSaved: reload }),
        h(LoginCard, { data: data, onSaved: reload }),

        h(
          'div',
          { style: { ...s.row, justifyContent: 'space-between', margin: '18px 0 8px' } },
          h('h3', { style: { margin: 0, fontSize: 15 } }, '待审批（' + pending.length + '）'),
          h(
            'div',
            { style: s.row },
            h(
              'select',
              {
                style: s.input,
                value: toolFilter,
                onChange: function (e) {
                  setToolFilter(e.target.value)
                },
              },
              h('option', { value: '' }, '全部工具'),
              kinds.map(function (kind) {
                return h('option', { key: kind, value: kind }, TOOL_LABEL[kind] || kind)
              }),
            ),
            h('input', {
              style: s.input,
              value: personFilter,
              placeholder: '按申请人过滤',
              onChange: function (e) {
                setPersonFilter(e.target.value)
              },
            }),
          ),
        ),
        !isOwner
          ? h('div', { style: { fontSize: 12, ...s.muted, marginBottom: 8 } }, '当前不是工作区所有者，按钮不可用；共享成员只能提交申请，由所有者裁决。')
          : null,
        visible.length === 0
          ? h(
              'div',
              { style: { fontSize: 13, ...s.muted } },
              pending.length === 0 ? '没有待审批的草稿。' : '当前筛选条件下没有匹配的草稿。',
            )
          : visible.map(function (item) {
              return h(ApprovalCard, { key: item.id, item: item, decidable: isOwner, onDecided: reload, onError: setError })
            }),

        h('h3', { style: s.h3 }, '最近裁决'),
        recent.length === 0
          ? h('div', { style: { fontSize: 13, ...s.muted } }, '还没有裁决记录。')
          : recent.map(function (item) {
              return h(ApprovalCard, { key: item.id, item: item, decidable: false })
            }),

        h(
          'div',
          { style: { ...s.row, justifyContent: 'space-between', margin: '18px 0 8px' } },
          h('h3', { style: { margin: 0, fontSize: 15 } }, '最近被拒绝的调用（' + denials.length + '）'),
          h(
            'div',
            { style: s.row },
            recent.length > 0
              ? h(
                  'button',
                  {
                    style: s.btn,
                    onClick: runAction(function () {
                      return callApi('approvals/clear', {})
                    }),
                  },
                  '清掉已裁决',
                )
              : null,
            h(
              'button',
              {
                style: s.btn,
                onClick: function () {
                  try {
                    window.open(API + 'audit/export', '_blank')
                  } catch (error) {
                    // 弹窗被拦时退化成当前窗口导航（等同下载）
                    window.location.href = API + 'audit/export'
                  }
                },
              },
              '导出审计 CSV',
            ),
            denials.length > 0
              ? h(
                  'button',
                  {
                    style: s.btn,
                    onClick: runAction(function () {
                      return callApi('denials/clear', {})
                    }),
                  },
                  '清空拒绝日志',
                )
              : null,
          ),
        ),
        h(DenialList, { items: denials }),

        h(
          'div',
          { style: { marginTop: 18 } },
          h(
            'button',
            {
              style: s.btn,
              onClick: function () {
                setShowPolicy(!showPolicy)
              },
            },
            (showPolicy ? '收起' : '查看') + '判定策略速查',
          ),
          showPolicy ? h('div', { style: { marginTop: 10 } }, h(PolicyPane)) : null,
        ),
        h(
          'div',
          { style: { marginTop: 14 } },
          h(
            'button',
            {
              style: s.btn,
              onClick: function () {
                setShowDiscipline(!showDiscipline)
              },
            },
            (showDiscipline ? '收起' : '查看') + '协同纪律',
          ),
          showDiscipline
            ? h('div', { style: { marginTop: 10 } }, h(DisciplinePane, { items: DISCIPLINES }))
            : h(
                'div',
                { style: { marginTop: 6, fontSize: 12, ...s.muted } },
                '协同纪律由 dsh-suite 统一注入系统提示，正文只读，这里只是显出一份同样的内容。',
              ),
        ),
        h(
          'div',
          { style: { marginTop: 16, fontSize: 12, ...s.muted } },
          '状态文件：' + String(data.statePath || '') + ' · 更新于 ' + timeText(data.updatedAt),
        ),
        data && data.remote && data.remote.paired
          ? h(
              'div',
              { style: { marginTop: 8, fontSize: 12, ...s.muted } },
              '远程审批：已连主机 ' + String(data.remote.url || '') +
                ' · 覆盖 ' + String(data.remote.gated || 0) + ' 个写操作' +
                '（新建/修改智能体、工作流、知识库先提交到主机，批准后同样的参数重试才放行）',
            )
          : h(
              'div',
              { style: { marginTop: 8, fontSize: 12, ...s.muted } },
              '远程审批：未配对主机（在「共享枢纽 → 使用方」配对后，本机的写操作会先请主机批准）',
            ),
      )
    }

    // ---------------------------------------------------------------- 设置页

    function SettingsSection() {
      const pair = useCollab()
      const view = pair[0]
      const reload = pair[1]
      const data = view.data
      return h(
        'div',
        { style: { padding: '8px 0', fontSize: 14, lineHeight: 1.65 } },
        h('div', { style: { fontWeight: 600, marginBottom: 4 } }, LABEL),
        !data
          ? h('div', { style: s.muted }, view.error ? 'Host 状态读不到：' + String(view.error) : '正在读取…')
          : h(
              'div',
              null,
              h(
                'div',
                { style: { fontSize: 13, ...s.muted, marginBottom: 8 } },
                '角色：' + (ROLE_LABEL[data.identity.role] || data.identity.role) +
                  ' · 成员：' + (data.identity.member || '未配置') +
                  ' · 待审批：' + data.approvals.counts.pending +
                  ' · 授权范围：' + (data.scope.roots.length ? data.scope.roots.join('、') : '未配置'),
              ),
              h(IdentityEditor, { data: data, onSaved: reload }),
            ),
      )
    }

    /**
     * 侧栏图标 + 待审批红点。
     *
     * 图标是每个会话都会渲染的常驻节点，所以这里自己轮询 /state（20s），拿到待审批数量
     * 就在右上角点一个红点 —— 否则审批单只能靠「用户主动点开面板」才被发现。
     */
    function PanelIcon(props) {
      const [count, setCount] = React.useState(0)
      React.useEffect(function () {
        let alive = true
        const tick = function () {
          fetch(API + 'state', { headers: { accept: 'application/json' } })
            .then(function (response) {
              return response.ok ? response.json() : null
            })
            .then(function (data) {
              if (!alive || !data) return
              const list = data.approvals && Array.isArray(data.approvals.pending) ? data.approvals.pending : []
              setCount(list.length)
            })
            .catch(function () {
              /* 接口不可达时保持上一次的红点状态，不做任何提示，避免污染侧栏 */
            })
        }
        tick()
        const timer = setInterval(tick, 20000)
        return function () {
          alive = false
          clearInterval(timer)
        }
      }, [])
      const size = props && typeof props.size === 'number' ? props.size : 20
      return h(
        'span',
        {
          style: {
            position: 'relative',
            display: 'inline-flex',
            width: size,
            height: size,
            alignItems: 'center',
            justifyContent: 'center',
          },
        },
        h(
          'svg',
          {
            width: size,
            height: size,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.7,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          },
          h('circle', { cx: 12, cy: 7, r: 3 }),
          h('path', { d: 'M6 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2' }),
          h('path', { d: 'M18.5 6.5 20 8l2-3' }),
        ),
        count > 0
          ? h(
              'span',
              {
                style: {
                  position: 'absolute',
                  top: -5,
                  right: -7,
                  minWidth: 15,
                  height: 15,
                  padding: '0 4px',
                  borderRadius: 999,
                  background: '#e5484d',
                  color: '#fff',
                  fontSize: 10,
                  lineHeight: '15px',
                  textAlign: 'center',
                  fontWeight: 600,
                },
              },
              count > 99 ? '99+' : String(count),
            )
          : null,
      )
    }

    /* ---- 工作台注册表：本面板登记到全局表，由「我的工作台」统一呈现 ---- */
    const WORKBENCH_KEY = '__DSH_SUITE_WORKBENCH__'
    function workbenchRegistry() {
      return (globalThis[WORKBENCH_KEY] = globalThis[WORKBENCH_KEY] || { panels: {}, listeners: [] })
    }
    function registerWorkbenchPanel(entry) {
      const box = workbenchRegistry()
      box.panels[entry.id] = entry
      box.listeners.slice().forEach((fn) => {
        try { fn(entry) } catch (err) { /* 订阅方自己兜错 */ }
      })
    }

    registerWorkbenchPanel({ id: ID, label: LABEL, order: 40, Component: PanelGuard })

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', function () {
          return ctx.slots.register(
            { name: 'settings.section', id: ID, order: 40, label: function () { return LABEL } },
            SettingsSection,
          )
        })
      },
    }
}
// ===== merged from dsh-suite-kb =====
function suiteFactory_kb(require) {
    const React = require('react')
    const h = React.createElement

    const ID = 'dsh-suite-kb'
    const LABEL = '知识库'
    const BASE = 'api/' + ID

    async function call(path, body) {
      const init =
        body === undefined
          ? { headers: { accept: 'application/json' } }
          : {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(body),
            }
      const res = await fetch(BASE + '/' + path, init)
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.ok === false) throw new Error(data.message || 'HTTP ' + res.status)
      return data
    }

    const formatAt = (at) => {
      const date = new Date(at)
      if (Number.isNaN(date.getTime())) return String(at || '')
      const pad = (value) => String(value).padStart(2, '0')
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
    }

    /* ---------------- 设计令牌 ---------------- */
    const ACCENT = ['#3b82f6', '#f59e0b', '#ec4899', '#14b8a6', '#8b5cf6', '#22c55e', '#ef4444', '#06b6d4']
    function hash(text) {
      const value = String(text || '')
      let result = 0
      for (let index = 0; index < value.length; index += 1) result = (result * 31 + value.charCodeAt(index)) % 9973
      return result
    }
    // 工种/类别配色：同一个分类在列表、详情、徽标里都用同一个颜色
    function accentOf(text) {
      return ACCENT[hash(text) % ACCENT.length]
    }

    const T = {
      surface: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      panel: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      soft: 'rgba(127,127,127,0.08)',
      softer: 'rgba(127,127,127,0.05)',
      line: 'var(--dsw-alias-border-l2, rgba(127,127,127,0.22))',
      lineSoft: 'rgba(127,127,127,0.14)',
      text: 'var(--dsw-alias-text-l1, var(--dsw-alias-label-primary, #1f2328))',
      sub: 'var(--dsw-alias-text-l2, var(--dsw-alias-label-secondary, rgba(127,127,127,0.95)))',
      faint: 'rgba(127,127,127,0.72)',
      danger: '#d9534f',
      radius: 12,
    }
    const FLAT = {
      appearance: 'none',
      WebkitAppearance: 'none',
      lineHeight: 1.45,
      fontFamily: 'inherit',
      font: 'inherit',
    }
    const GLASS = {
      background: 'color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 72%, transparent)',
      backdropFilter: 'blur(18px) saturate(140%)',
      WebkitBackdropFilter: 'blur(18px) saturate(140%)',
      border: '1px solid ' + T.line,
      borderRadius: 16,
      boxShadow: '0 8px 28px rgba(0, 0, 0, 0.08)',
      display: 'flex',
      flexDirection: 'column',
      flex: '1 1 auto',
      minHeight: 0,
      minWidth: 0,
      boxSizing: 'border-box',
      overflow: 'hidden',
    }
    /* 面板滚动容器：全屏/窄屏都铺满剩余高度，内容超出时纵向滚动 */
    const pane = { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', paddingRight: 4, marginRight: -4 }
    const box = { border: '1px solid ' + T.line, borderRadius: T.radius, padding: 12, marginBottom: 10, background: T.soft }
    const row = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }
    const input = {
      ...FLAT,
      padding: '6px 9px',
      borderRadius: 8,
      border: '1px solid ' + T.line,
      minWidth: 120,
      background: T.surface,
      color: 'inherit',
      fontSize: 12.5,
      outline: 'none',
    }
    const button = {
      ...FLAT,
      padding: '5px 11px',
      borderRadius: 8,
      border: '1px solid ' + T.line,
      background: T.surface,
      color: 'inherit',
      cursor: 'pointer',
      fontSize: 12.5,
      whiteSpace: 'nowrap',
    }
    const primary = {
      ...button,
      border: '1px solid transparent',
      background: 'color-mix(in srgb, #3b82f6 88%, transparent)',
      color: '#ffffff',
      fontWeight: 600,
    }
    const ghost = { ...button, border: '1px solid transparent', background: 'transparent', padding: '4px 8px' }
    const muted = { opacity: 0.68, fontSize: 12 }
    const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 11.5, wordBreak: 'break-all' }
    const tabBar = { display: 'flex', gap: 2, flexWrap: 'wrap', padding: 3, borderRadius: 10, background: T.soft, marginBottom: 12 }
    const tabOff = { ...ghost, padding: '5px 10px', borderRadius: 8, opacity: 0.7, fontSize: 12.5 }
    const tabOn = { ...ghost, padding: '5px 10px', borderRadius: 8, fontWeight: 700, background: T.surface, boxShadow: '0 1px 3px rgba(0,0,0,0.10)', fontSize: 12.5 }
    const chip = { ...FLAT, padding: '2px 9px', borderRadius: 999, border: '1px solid ' + T.line, background: 'transparent', cursor: 'pointer', fontSize: 11.5, color: 'inherit' }
    const chipOn = { borderColor: 'currentColor', fontWeight: 700, background: 'rgba(127,127,127,0.14)' }
    const area = { ...FLAT, width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid ' + T.line, fontSize: 12.5, resize: 'vertical', background: T.surface, color: 'inherit' }

    function dot(text, size) {
      const s = size || 7
      return h('span', { style: { width: s, height: s, borderRadius: 999, background: accentOf(text), display: 'inline-block', flexShrink: 0 } })
    }
    function badge(text, tone) {
      return h(
        'span',
        {
          style: {
            ...mono,
            padding: '1px 7px',
            borderRadius: 999,
            border: '1px solid ' + (tone || T.line),
            opacity: 0.85,
            whiteSpace: 'nowrap',
          },
        },
        text,
      )
    }
    function bar(percent, color) {
      return h(
        'div',
        { style: { height: 4, borderRadius: 999, background: 'rgba(127,127,127,0.16)', overflow: 'hidden', flex: 1, minWidth: 40 } },
        h('div', { style: { width: Math.max(2, Math.min(100, percent)) + '%', height: '100%', background: color, borderRadius: 999 } }),
      )
    }

    /* ---------------- 极简 markdown（零依赖，够看条目正文） ---------------- */
    function renderInline(text, keyPrefix) {
      const out = []
      const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g
      let last = 0
      let match
      let index = 0
      while ((match = pattern.exec(text)) !== null) {
        if (match.index > last) out.push(text.slice(last, match.index))
        const token = match[0]
        if (token.startsWith('**')) out.push(h('strong', { key: keyPrefix + 'b' + index }, token.slice(2, -2)))
        else out.push(h('code', { key: keyPrefix + 'c' + index, style: { ...mono, padding: '0 4px', borderRadius: 4, background: T.soft } }, token.slice(1, -1)))
        last = match.index + token.length
        index += 1
      }
      if (last < text.length) out.push(text.slice(last))
      return out
    }

    function Markdown(props) {
      const lines = String(props.text || '').replace(/\r\n/g, '\n').split('\n')
      const blocks = []
      let list = null
      let code = null
      const flushList = () => {
        if (list !== null) {
          blocks.push(h('ul', { key: 'u' + blocks.length, style: { margin: '4px 0 8px', paddingLeft: 18 } }, list))
          list = null
        }
      }
      for (const raw of lines) {
        const line = raw.replace(/\s+$/, '')
        if (/^```/.test(line)) {
          if (code === null) {
            flushList()
            code = []
          } else {
            blocks.push(
              h('pre', { key: 'p' + blocks.length, style: { ...mono, margin: '4px 0 10px', padding: 10, borderRadius: 8, background: T.soft, overflowX: 'auto', whiteSpace: 'pre-wrap' } }, code.join('\n')),
            )
            code = null
          }
          continue
        }
        if (code !== null) {
          code.push(raw)
          continue
        }
        const heading = /^(#{1,4})\s+(.*)$/.exec(line)
        if (heading) {
          flushList()
          const level = heading[1].length
          blocks.push(
            h(
              'div',
              {
                key: 'h' + blocks.length,
                style: {
                  fontWeight: level <= 2 ? 700 : 600,
                  fontSize: level === 1 ? 16 : level === 2 ? 14 : 13,
                  margin: blocks.length === 0 ? '0 0 8px' : '14px 0 6px',
                  paddingBottom: level <= 2 ? 4 : 0,
                  borderBottom: level <= 2 ? '1px solid ' + T.lineSoft : 'none',
                },
              },
              ...renderInline(heading[2], 'h' + blocks.length + '-'),
            ),
          )
          continue
        }
        const bullet = /^\s*[-*+]\s+(.*)$/.exec(line)
        if (bullet) {
          if (list === null) list = []
          list.push(h('li', { key: 'li' + blocks.length + '-' + list.length, style: { margin: '1px 0' } }, ...renderInline(bullet[1], 'l' + blocks.length + '-' + list.length + '-')))
          continue
        }
        flushList()
        if (line.trim() === '') continue
        blocks.push(h('p', { key: 't' + blocks.length, style: { margin: '0 0 8px', lineHeight: 1.7 } }, ...renderInline(line, 't' + blocks.length + '-')))
      }
      flushList()
      if (code !== null) {
        blocks.push(h('pre', { key: 'p' + blocks.length, style: { ...mono, margin: '4px 0 10px', padding: 10, borderRadius: 8, background: T.soft, whiteSpace: 'pre-wrap' } }, code.join('\n')))
      }
      return h('div', { style: { fontSize: 12.8, lineHeight: 1.7 } }, blocks)
    }

    /* ---------------- 纪律页（正文来自对应纪律插件的只读接口） ---------------- */
    const DISCIPLINES = [{ label: '知识库纪律', api: 'api/dsh-kbAN-agent/state', note: 'kb-agent-law / kb-host-law' }]

    function DisciplinePane(props) {
      const items = props.items
      const [views, setViews] = React.useState(items.map(() => ({ status: 'loading' })))
      const load = React.useCallback(() => {
        items.forEach((item, index) => {
          fetch(item.api, { headers: { accept: 'application/json' } })
            .then((response) => {
              if (!response.ok) throw new Error('HTTP ' + response.status)
              return response.json()
            })
            .then((data) => setViews((current) => current.map((view, position) => (position === index ? { status: 'ready', data } : view))))
            .catch((error) =>
              setViews((current) =>
                current.map((view, position) =>
                  position === index ? { status: 'failed', message: String(error && error.message ? error.message : error) } : view,
                ),
              ),
            )
        })
      }, [items])

      React.useEffect(() => {
        load()
      }, [load])

      return h(
        'div',
        { style: { display: 'grid', gap: 16 } },
        items.map((item, index) => {
          const view = views[index] || { status: 'loading' }
          const data = view.status === 'ready' ? view.data : undefined
          return h(
            'div',
            { key: item.label, style: { border: '1px solid ' + T.line, borderRadius: T.radius, padding: '14px 16px', background: T.softer } },
            h(
              'div',
              { style: { ...row, alignItems: 'baseline', marginBottom: 6 } },
              h('strong', { style: { fontSize: 14 } }, item.label),
              item.note ? h('span', { style: { ...mono, opacity: 0.65 } }, item.note) : null,
              h('button', { style: { ...ghost, marginLeft: 'auto', border: '1px solid ' + T.line }, onClick: load }, '刷新'),
            ),
            view.status === 'failed'
              ? h('p', { style: { ...muted, margin: '0 0 8px' } }, '读不到接口（' + view.message + '）：纪律本身仍然生效，这里只是展示。')
              : null,
            view.status === 'loading' ? h('p', { style: { ...muted, margin: 0 } }, '读取中…') : null,
            data
              ? h(
                  'pre',
                  {
                    style: {
                      margin: 0,
                      fontSize: 12,
                      whiteSpace: 'pre-wrap',
                      maxHeight: 320,
                      overflow: 'auto',
                      padding: 10,
                      borderRadius: 8,
                      background: T.soft,
                      lineHeight: 1.6,
                    },
                  },
                  typeof data === 'string' ? data : JSON.stringify(data, null, 2),
                )
              : null,
          )
        }),
      )
    }

    /* ---------------- 侧栏图标 ---------------- */
    function PanelIcon() {
      return h(
        'svg',
        { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M4 5.5A1.5 1.5 0 0 1 5.5 4H10v16H5.5A1.5 1.5 0 0 1 4 18.5z' }),
        h('path', { d: 'M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14z' }),
        h('path', { d: 'M8 8h1M8 12h1M16 8h1M16 12h1' }),
      )
    }

    function SettingRow({ label, value, onChange, placeholder }) {
      return h(
        'label',
        { style: { ...row, marginBottom: 6, flexWrap: 'nowrap' } },
        h('span', { style: { ...muted, width: 74, flexShrink: 0 } }, label),
        h('input', { style: { ...input, flex: 1 }, value: value, placeholder: placeholder || '', onChange: (e) => onChange(e.target.value) }),
      )
    }

    function Settings({ state, onSaved }) {
      const config = state?.config || {}
      const [root, setRoot] = React.useState(config.root || '')
      const [name, setName] = React.useState(config.name || '')
      const [permissions, setPermissions] = React.useState(config.permissions || 'private')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')

      React.useEffect(() => {
        setRoot(config.root || '')
        setName(config.name || '')
        setPermissions(config.permissions || 'private')
      }, [config.root, config.name, config.permissions])

      async function save() {
        setBusy(true)
        setError('')
        try {
          onSaved(await call('config', { root, name, permissions }))
        } catch (e) {
          setError(String(e.message || e))
        } finally {
          setBusy(false)
        }
      }

      return h(
        'div',
        { style: box },
        h('div', { style: { fontWeight: 600, marginBottom: 8 } }, '库设置'),
        h(SettingRow, { label: '库根目录', value: root, onChange: setRoot, placeholder: 'D:\\path\\to\\知识库' }),
        h(SettingRow, { label: '库名', value: name, onChange: setName, placeholder: '团队知识库' }),
        h(
          'div',
          { style: { ...row, marginBottom: 6, flexWrap: 'nowrap' } },
          h('span', { style: { ...muted, width: 74, flexShrink: 0 } }, '写入权限'),
          h(
            'select',
            { style: { ...input, flex: 1 }, value: permissions, onChange: (e) => setPermissions(e.target.value) },
            h('option', { value: 'private' }, 'private（自己可写）'),
            h('option', { value: 'shared' }, 'shared（团队共享）'),
            h('option', { value: 'readonly' }, 'readonly（只读）'),
          ),
        ),
        h(
          'div',
          { style: row },
          h('button', { style: primary, disabled: busy, onClick: save }, busy ? '保存中…' : '保存'),
          h('span', { style: muted }, state?.bound ? '已绑定：' + state.config.root : '未绑定（先填库根）'),
          state?.configPath ? h('span', { style: { ...mono, marginLeft: 'auto', opacity: 0.55 } }, state.configPath) : null,
        ),
        error ? h('div', { style: { ...muted, marginTop: 6 } }, '失败：' + error) : null,
      )
    }

    /* ---------------- 高亮 ---------------- */
    function highlight(text, terms) {
      const source = String(text || '')
      const words = (terms || []).filter((word) => word && word.length > 0)
      if (words.length === 0) return [source]
      const escaped = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
      const parts = source.split(new RegExp('(' + escaped + ')', 'gi'))
      return parts.map((part, index) =>
        index % 2 === 1 ? h('mark', { key: index, style: { background: 'rgba(255,193,7,0.32)', borderRadius: 3, padding: '0 2px', color: 'inherit' } }, part) : part,
      )
    }

    // 中文没有空格：两字以上的中文词再切成二元组，命中片段才亮得出来
    function entryTerms(query) {
      const out = []
      for (const word of String(query || '')
        .split(/[\s,，、;；]+/)
        .map((item) => item.trim())
        .filter((item) => item.length >= 2)) {
        out.push(word)
        if (/[\u3400-\u9fff]/.test(word) && word.length > 2) {
          for (let index = 0; index + 1 < word.length; index += 1) out.push(word.slice(index, index + 2))
        }
      }
      return Array.from(new Set(out))
    }

    /* ---------------- 概览 ---------------- */
    function StatCard({ label, value, hint, color }) {
      return h(
        'div',
        { style: { flex: '1 1 88px', minWidth: 0, padding: '10px 12px', borderRadius: T.radius, border: '1px solid ' + T.line, background: T.softer } },
        h('div', { style: { fontSize: 22, fontWeight: 700, lineHeight: 1.2, color: color || 'inherit' } }, String(value)),
        h('div', { style: { ...muted, marginTop: 2 } }, label),
        hint ? h('div', { style: { ...mono, opacity: 0.5, marginTop: 2 } }, hint) : null,
      )
    }

    function Overview({ state, onPickCategory, onPickTag }) {
      const counts = state?.counts || {}
      const categories = state?.categories || []
      const tags = state?.tags || []
      const max = categories.length ? Math.max(...categories.map((item) => item.entries)) : 1
      return h(
        'div',
        { style: { marginBottom: 10 } },
        h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))', gap: 8, marginBottom: 10 } },
          h(StatCard, { label: '条目', value: counts.entries || 0 }),
          h(StatCard, { label: '分类', value: counts.categories || 0 }),
          h(StatCard, { label: '标签', value: counts.tags || 0 }),
          h(StatCard, { label: '归档', value: counts.archived || 0, color: T.faint }),
        ),
        categories.length === 0
          ? null
          : h(
              'div',
              { style: { border: '1px solid ' + T.lineSoft, borderRadius: T.radius, padding: '8px 12px', background: T.softer } },
              h('div', { style: { ...muted, marginBottom: 6 } }, '分类分布'),
              h(
                'div',
                { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '4px 16px' } },
                categories.map((item) =>
                  h(
                    'div',
                    {
                      key: item.name,
                      role: 'button',
                      title: '只看「' + item.name + '」',
                      onClick: () => onPickCategory(item.name),
                      style: { ...row, flexWrap: 'nowrap', cursor: 'pointer', padding: '2px 0', fontSize: 12 },
                    },
                    dot(item.name),
                    h('span', { style: { flexShrink: 0, minWidth: 62 } }, item.name),
                    bar((item.entries / max) * 100, accentOf(item.name)),
                    h('span', { style: { ...mono, opacity: 0.6, flexShrink: 0 } }, String(item.entries)),
                  ),
                ),
              ),
              tags.length === 0
                ? null
                : h(
                    'div',
                    { style: { ...row, marginTop: 8, gap: 6 } },
                    tags.slice(0, 14).map((item) =>
                      h('button', { key: item.name, style: chip, onClick: () => onPickTag(item.name) }, item.name + ' · ' + item.entries),
                    ),
                  ),
            ),
      )
    }

    /* ---------------- 浏览 ---------------- */
    function EntryRow({ entry, terms, active, onPick }) {
      return h(
        'button',
        {
          type: 'button',
          onClick: () => onPick(entry.path),
          style: {
            ...FLAT,
            display: 'block',
            width: '100%',
            textAlign: 'left',
            padding: '9px 11px',
            borderRadius: 9,
            border: '1px solid ' + (active ? accentOf(entry.category) : T.lineSoft),
            background: active ? T.soft : T.surface,
            cursor: 'pointer',
            color: 'inherit',
            marginBottom: 6,
          },
        },
        h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 3 } }, ...highlight(entry.title, terms)),
        h(
          'div',
          { style: { ...mono, opacity: 0.62, marginBottom: 4 } },
          (entry.updated ? entry.updated.slice(0, 10) + ' · ' : '') + entry.path + (entry.bytes ? ' · ' + Math.round(entry.bytes / 1024) + 'KB' : ''),
        ),
        entry.excerpt ? h('div', { style: { ...muted, lineHeight: 1.6, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, ...highlight(entry.excerpt, terms)) : null,
        entry.tags && entry.tags.length
          ? h('div', { style: { ...row, gap: 4, marginTop: 6 } }, entry.tags.map((tag) => h('span', { key: tag, style: { ...mono, padding: '1px 6px', borderRadius: 999, border: '1px solid ' + T.lineSoft, opacity: 0.7 } }, tag)))
          : null,
      )
    }

    function HitCard({ hit, terms, active, onPick }) {
      return h(
        'div',
        {
          role: 'button',
          onClick: () => onPick(hit.path),
          style: {
            border: '1px solid ' + (active ? accentOf(hit.category) : T.lineSoft),
            borderRadius: 10,
            padding: '9px 11px',
            marginBottom: 6,
            cursor: 'pointer',
            background: T.surface,
          },
        },
        h(
          'div',
          { style: { ...row, flexWrap: 'nowrap', marginBottom: 3 } },
          dot(hit.category),
          h('span', { style: { fontWeight: 600, fontSize: 13, flex: 1 } }, ...highlight(hit.title, terms)),
          h('span', { style: { flexShrink: 0, ...mono, padding: '1px 7px', borderRadius: 999, border: '1px solid ' + accentOf(hit.category), color: accentOf(hit.category) } }, (Math.round((hit.score || 0) * 100) / 100) + ' 分'),
        ),
        h('div', { style: { ...mono, opacity: 0.6, marginBottom: 4 } }, hit.path),
        h('div', { style: { ...muted, lineHeight: 1.6 } }, ...highlight(hit.snippet, terms)),
      )
    }

    function BrowseTab({ state, focus, onFocus, onPick, onChanged, onError }) {
      const [query, setQuery] = React.useState('')
      const [hits, setHits] = React.useState([])
      const [busy, setBusy] = React.useState(false)
      const [category, setCategory] = React.useState(focus && focus.category ? focus.category : '')
      const [tag, setTag] = React.useState(focus && focus.tag ? focus.tag : '')
      const [sort, setSort] = React.useState('category')
      const entries = state?.entries || []
      const categories = (state?.categories || []).map((item) => item.name)
      const tags = (state?.tags || []).slice(0, 14).map((item) => item.name)

      // 从概览点分类/标签进来时同步筛选
      React.useEffect(() => {
        if (focus && focus.category !== undefined) setCategory(focus.category)
        if (focus && focus.tag !== undefined) setTag(focus.tag)
      }, [focus && focus.category, focus && focus.tag])

      React.useEffect(() => {
        const text = query.trim()
        if (text === '') {
          setHits([])
          return undefined
        }
        const timer = setTimeout(() => {
          setBusy(true)
          call('consult', { query: text, limit: 12 })
            .then((data) => setHits(data.hits || []))
            .catch((e) => onError(String(e.message || e)))
            .finally(() => setBusy(false))
        }, 300)
        return () => clearTimeout(timer)
      }, [query])

      const filtered = entries
        .filter((entry) => (category === '' ? true : entry.category === category))
        .filter((entry) => (tag === '' ? true : entry.tags.indexOf(tag) >= 0))
        .slice()
        .sort((a, b) =>
          sort === 'title' ? a.title.localeCompare(b.title, 'zh') : sort === 'updated' ? String(b.updated).localeCompare(String(a.updated)) : a.category.localeCompare(b.category, 'zh') || a.title.localeCompare(b.title, 'zh'),
        )

      const groups = []
      for (const entry of filtered) {
        const last = groups[groups.length - 1]
        if (last && last.category === entry.category) last.items.push(entry)
        else groups.push({ category: entry.category, items: [entry] })
      }

      const terms = entryTerms(query)
      const searching = query.trim() !== ''
      const clearAll = () => {
        setCategory('')
        setTag('')
        setQuery('')
        onFocus && onFocus({ category: '', tag: '' })
      }

      const nav = h(
        'div',
        { style: { width: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 2, borderRight: '1px solid ' + T.lineSoft, paddingRight: 8, marginRight: 10, overflowY: 'auto' } },
        h('div', { style: { ...muted, padding: '2px 6px 4px', fontWeight: 600 } }, '分类'),
        h(
          'button',
          { type: 'button', style: { ...(category === '' ? tabOn : tabOff), textAlign: 'left', display: 'flex', gap: 8 }, onClick: () => setCategory('') },
          h('span', { style: { flex: 1 } }, '全部'),
          h('span', { style: { ...mono, opacity: 0.6 } }, String(entries.length)),
        ),
        categories.map((name) => {
          const count = (state.categories || []).find((item) => item.name === name)?.entries || 0
          return h(
            'button',
            { key: name, type: 'button', style: { ...(category === name ? tabOn : tabOff), textAlign: 'left', display: 'flex', gap: 8 }, onClick: () => setCategory(category === name ? '' : name) },
            dot(name),
            h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
            h('span', { style: { ...mono, opacity: 0.6 } }, String(count)),
          )
        }),
        tags.length === 0
          ? null
          : h(
              'div',
              { style: { marginTop: 10 } },
              h('div', { style: { ...muted, padding: '2px 6px 4px', fontWeight: 600 } }, '标签'),
              h(
                'div',
                { style: { ...row, gap: 4 } },
                tags.map((name) => h('button', { key: name, style: { ...chip, ...(tag === name ? chipOn : {}) }, onClick: () => setTag(tag === name ? '' : name) }, name)),
              ),
            ),
        h(
          'div',
          { style: { marginTop: 10, display: 'flex', gap: 4 } },
          h('button', { style: { ...ghost, border: '1px solid ' + T.lineSoft, flex: 1 }, onClick: clearAll }, '清空筛选'),
        ),
      )

      const list = h(
        'div',
        { style: { flex: '1 1 320px', minWidth: 0, paddingBottom: 12 } },
        h(
          'div',
          { style: { ...row, marginBottom: 8 } },
          h('span', { style: { ...muted, flex: 1 } }, searching ? busy ? '检索中…' : '命中 ' + hits.length + ' 条（按相关度）' : '全部条目 ' + filtered.length + ' / ' + entries.length),
          category === ''
            ? null
            : h('span', { style: { ...muted } }, '分类：' + category),
          tag === '' ? null : h('span', { style: { ...muted } }, '标签：' + tag),
          h(
            'select',
            { style: { ...input, width: 'auto', padding: '3px 6px' }, value: sort, onChange: (e) => setSort(e.target.value) },
            h('option', { value: 'category' }, '按分类'),
            h('option', { value: 'title' }, '按标题'),
            h('option', { value: 'updated' }, '按更新'),
          ),
        ),
        searching
          ? hits.length === 0
            ? h('div', { style: { ...muted, padding: 12, textAlign: 'center' } }, '没命中。换个词试试，或看下面的全部条目——命中不了说明库里还缺这篇，值得补。')
            : hits.map((hit) => h(HitCard, { key: hit.path, hit, terms, onPick }))
          : null,
        !searching && searching === false && filtered.length === 0
          ? h('div', { style: { ...muted, padding: 12, textAlign: 'center' } }, state?.bound ? '没有符合条件的条目。' : '库根未绑定。')
          : null,
        searching
          ? null
          : sort === 'category'
            ? groups.map((group) =>
                h(
                  'div',
                  { key: group.category, style: { marginBottom: 10 } },
                  h(
                    'div',
                    { style: { ...row, margin: '2px 0 6px' } },
                    dot(group.category),
                    h('span', { style: { fontWeight: 700, fontSize: 12.5, color: accentOf(group.category) } }, group.category),
                    h('span', { style: { ...mono, opacity: 0.55 } }, String(group.items.length)),
                    h('span', { style: { flex: 1, height: 1, background: T.lineSoft } }),
                  ),
                  group.items.map((entry) => h(EntryRow, { key: entry.path, entry, terms, onPick })),
                ),
              )
            : filtered.map((entry) => h(EntryRow, { key: entry.path, entry, terms, onPick })),
      )

      return h(
        'div',
        { style: { margin: '8px 0 4px', flexShrink: 0 } },
        h(
          'div',
          { style: { ...row, marginBottom: 10, flexWrap: 'nowrap' } },
          h(
            'div',
            { style: { position: 'relative', flex: 1, minWidth: 0 } },
            h('span', { style: { position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', opacity: 0.45, fontSize: 12 } }, '⌕'),
            h('input', {
              style: { ...input, width: '100%', boxSizing: 'border-box', padding: '7px 9px 7px 24px' },
              value: query,
              placeholder: '关键词：射线检测 / 蓝湖 / 打包…（自动检索，命中片段会高亮）',
              onChange: (e) => setQuery(e.target.value),
            }),
          ),
          query === '' ? null : h('button', { style: ghost, onClick: () => setQuery('') }, '清除'),
        ),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'flex-start', flexWrap: 'wrap', gap: 0 } },
          h('div', { style: { flex: '1 1 200px', minWidth: 180, maxWidth: '100%' } }, nav),
          h('div', { style: { flex: '999 1 320px', minWidth: 0 } }, list),
        ),
      )
    }

    /* ---------------- 整库搬运 ---------------- */
    function LibraryTab({ state, onChanged, onError }) {
      const [dump, setDump] = React.useState('')
      const [paste, setPaste] = React.useState('')
      const [msg, setMsg] = React.useState('')
      const [from, setFrom] = React.useState('')
      const [to, setTo] = React.useState('')

      function run(task) {
        setMsg('处理中…')
        task()
          .then((text) => {
            setMsg(text)
            onChanged && onChanged()
          })
          .catch((e) => setMsg(String(e.message || e)))
      }

      return h(
        'div',
        { style: box },
        h('div', { style: { fontWeight: 600, marginBottom: 8 } }, '整库搬运'),
        h('div', { style: { ...muted, marginBottom: 8 } }, '导出是一份 JSON（路径/标题/分类/标签/正文），可以备份、换机器，或者交给共享枢纽。导入默认跳过已存在的同路径条目。'),
        h(
          'div',
          { style: row },
          h('a', { href: BASE + '/export?download=1', target: '_blank', rel: 'noreferrer', style: { ...button, textDecoration: 'none', color: 'inherit' } }, '下载整库 JSON'),
          h(
            'button',
            {
              style: button,
              onClick: () =>
                run(() =>
                  call('export').then((data) => {
                    setDump(JSON.stringify(data, null, 2))
                    return '已读出 ' + data.count + ' 篇（下面是预览，复制走也可以）'
                  }),
                ),
            },
            '在页面里看 JSON',
          ),
        ),
        dump === '' ? null : h('textarea', { style: { ...area, height: 160, marginTop: 8 }, value: dump, readOnly: true }),
        h('div', { style: { ...muted, margin: '10px 0 4px' } }, '导入'),
        h('textarea', {
          style: { ...area, height: 120 },
          value: paste,
          placeholder: '把整库 JSON（{entries:[…]}）粘到这里',
          onChange: (e) => setPaste(e.target.value),
        }),
        h(
          'div',
          { style: row },
          h(
            'button',
            {
              style: primary,
              disabled: paste.trim() === '',
              onClick: () => run(() => call('import', { payload: paste }).then((data) => '导入完成：新增 ' + data.imported + '，跳过 ' + data.skipped + '，失败 ' + data.failed)),
            },
            '导入',
          ),
        ),
        h('div', { style: { ...muted, margin: '12px 0 4px' } }, '分类改名 / 合并（把所有条目从 left 搬到 right）'),
        h(
          'div',
          { style: row },
          h('input', { style: { ...input, flex: 1 }, value: from, placeholder: '原分类', onChange: (e) => setFrom(e.target.value) }),
          h('span', { style: muted }, '→'),
          h('input', { style: { ...input, flex: 1 }, value: to, placeholder: '新分类', onChange: (e) => setTo(e.target.value) }),
          h(
            'button',
            {
              style: button,
              disabled: from.trim() === '' || to.trim() === '',
              onClick: () => run(() => call('category', { from, to }).then((data) => '已搬 ' + data.moved + ' 篇：' + data.from + ' → ' + data.to)),
            },
            '执行',
          ),
        ),
        msg === '' ? null : h('div', { style: { ...muted, marginTop: 8 } }, msg),
      )
    }

    /* ---------------- 写入 ---------------- */
    function AddEntry({ state, onSaved, onError }) {
      const categories = (state?.categories || []).map((item) => item.name)
      const [title, setTitle] = React.useState('')
      const [category, setCategory] = React.useState(categories[0] || '')
      const [tags, setTags] = React.useState('')
      const [content, setContent] = React.useState('')
      const [busy, setBusy] = React.useState(false)

      async function save() {
        setBusy(true)
        try {
          const data = await call('add', {
            title,
            category,
            tags: tags.split(/[,，\s]+/).filter(Boolean),
            content,
            mode: 'upsert',
          })
          setTitle('')
          setContent('')
          onSaved(data)
        } catch (e) {
          onError(String(e.message || e))
        } finally {
          setBusy(false)
        }
      }

      return h(
        'div',
        { style: box },
        h('div', { style: { ...row, marginBottom: 8 } }, h('span', { style: { fontWeight: 600 } }, '新增 / 更新条目'), h('span', { style: { ...muted, marginLeft: 'auto' } }, '写入后自动重建 索引.md')),
        h(SettingRow, { label: '标题', value: title, onChange: setTitle, placeholder: '条目标题' }),
        h(SettingRow, { label: '分类', value: category, onChange: setCategory, placeholder: categories[0] || '通用' }),
        categories.length === 0
          ? null
          : h('div', { style: { ...row, gap: 4, margin: '0 0 8px 82px' } }, categories.map((name) => h('button', { key: name, style: { ...chip, ...(category === name ? chipOn : {}) }, onClick: () => setCategory(name) }, name))),
        h(SettingRow, { label: '标签', value: tags, onChange: setTags, placeholder: '用逗号分隔' }),
        h('textarea', {
          style: { ...area, minHeight: 160, marginTop: 4 },
          value: content,
          placeholder: '正文 markdown：\n## 触发条件\n## 先做\n## 为什么\n## 违规症状',
          onChange: (e) => setContent(e.target.value),
        }),
        h(
          'div',
          { style: { ...row, marginTop: 8 } },
          h('button', { style: primary, disabled: busy || !title || !content, onClick: save }, busy ? '写入中…' : '写入并重建索引'),
          h('span', { style: muted }, content.length + ' 字'),
        ),
      )
    }

    function CreateWizard({ state, onSaved, onError }) {
      const [name, setName] = React.useState('')
      const [root, setRoot] = React.useState(state?.config?.root || '')
      const [categories, setCategories] = React.useState('通用')
      const [tags, setTags] = React.useState('')
      const [plan, setPlan] = React.useState(null)
      const [busy, setBusy] = React.useState(false)

      function payload() {
        return {
          name,
          root,
          categories: categories.split(/[,，\s]+/).filter(Boolean),
          tags: tags.split(/[,，\s]+/).filter(Boolean),
          permissions: state?.config?.permissions || 'private',
        }
      }

      async function run(action) {
        setBusy(true)
        try {
          const data = await call(action, payload())
          if (action === 'design') setPlan(data.plan)
          else {
            setPlan(null)
            onSaved(data)
          }
        } catch (e) {
          onError(String(e.message || e))
        } finally {
          setBusy(false)
        }
      }

      return h(
        'div',
        { style: box },
        h('div', { style: { fontWeight: 600, marginBottom: 8 } }, '设计 / 新建知识库'),
        h(SettingRow, { label: '库名', value: name, onChange: setName, placeholder: '团队知识库' }),
        h(SettingRow, { label: '库根', value: root, onChange: setRoot, placeholder: 'D:\\path\\to\\知识库' }),
        h(SettingRow, { label: '分类', value: categories, onChange: setCategories, placeholder: '通用, 交互, 渲染' }),
        h(SettingRow, { label: '标签', value: tags, onChange: setTags, placeholder: 'unity, webgl' }),
        h(
          'div',
          { style: { ...row, marginTop: 6 } },
          h('button', { style: button, disabled: busy, onClick: () => run('design') }, '① 出草案'),
          h('button', { style: primary, disabled: busy || !plan || (plan.conflicts || []).length > 0, onClick: () => run('create') }, '② 确认建库'),
          h('span', { style: muted }, '建库会写盘；共享库由协同层审批'),
        ),
        plan
          ? h(
              'div',
              { style: { marginTop: 10, padding: 10, borderRadius: 8, background: T.soft } },
              h('div', { style: mono }, ...(plan.layout || []).map((line, index) => h('div', { key: index }, line))),
              h('div', { style: { ...muted, marginTop: 6 } }, plan.note),
              (plan.conflicts || []).map((item, index) => h('div', { key: index, style: { ...muted, color: T.danger } }, '冲突：' + item)),
            )
          : null,
      )
    }

    /* ---------------- 详情抽屉 ---------------- */
    function Drawer({ path, onClose, onError, onChanged }) {
      const [data, setData] = React.useState(null)
      const [confirmDelete, setConfirmDelete] = React.useState(false)
      const [busy, setBusy] = React.useState(false)
      const [editing, setEditing] = React.useState(false)
      const [title, setTitle] = React.useState('')
      const [category, setCategory] = React.useState('')
      const [tags, setTags] = React.useState('')
      const [body, setBody] = React.useState('')
      const [appendText, setAppendText] = React.useState('')
      const [msg, setMsg] = React.useState('')
      const [revisions, setRevisions] = React.useState([])
      const [showHistory, setShowHistory] = React.useState(false)

      function load(relPath) {
        call('entry', { path: relPath })
          .then((result) => {
            setData(result)
            setTitle(result.entry.title)
            setCategory(result.entry.category)
            setTags((result.entry.tags || []).join('、'))
            setBody(result.body)
          })
          .catch((e) => onError(String(e.message || e)))
      }

      function loadHistory(relPath) {
        call('history?path=' + encodeURIComponent(relPath))
          .then((payload) => setRevisions(Array.isArray(payload.revisions) ? payload.revisions : []))
          .catch(() => setRevisions([]))
      }

      React.useEffect(() => {
        setData(null)
        setConfirmDelete(false)
        setEditing(false)
        setRevisions([])
        setShowHistory(false)
        setMsg('')
        load(path)
      }, [path])

      function act(task, success) {
        setBusy(true)
        setMsg('')
        return task()
          .then(() => {
            setBusy(false)
            setMsg(success)
            onChanged && onChanged()
          })
          .catch((e) => {
            setBusy(false)
            setMsg(String((e && e.message) || e))
          })
      }

      const tagList = tags
        .split(/[、,，\s]+/)
        .map((word) => word.trim())
        .filter((word) => word !== '')
      const accent = data ? accentOf(data.entry.category) : '#3b82f6'

      return h(
        'div',
        {
          style: {
            position: 'fixed',
            top: 0,
            right: 0,
            bottom: 0,
            width: 'min(560px, 94vw)',
            zIndex: 60,
            display: 'flex',
            flexDirection: 'column',
            background: T.panel,
            borderLeft: '1px solid ' + T.line,
            boxShadow: '-16px 0 48px rgba(0,0,0,0.16)',
          },
        },
        h('div', { style: { height: 3, background: accent, flexShrink: 0 } }),
        h(
          'div',
          { style: { padding: '12px 16px', borderBottom: '1px solid ' + T.lineSoft, flexShrink: 0 } },
          h(
            'div',
            { style: { ...row, flexWrap: 'nowrap', marginBottom: 4 } },
            data ? dot(data.entry.category, 8) : null,
            h('div', { style: { fontWeight: 700, fontSize: 14, flex: 1, minWidth: 0 } }, data ? data.entry.title : '读取中…'),
            h('button', { style: ghost, onClick: onClose, title: '关闭' }, '✕'),
          ),
          data
            ? h(
                'div',
                { style: { ...mono, opacity: 0.6 } },
                data.entry.category + ' · ' + ((data.entry.tags || []).join('、') || '无标签') + ' · 更新 ' + (data.entry.updated ? formatAt(data.entry.updated) : '未知'),
              )
            : null,
          data ? h('div', { style: { ...mono, opacity: 0.45, marginTop: 2 } }, data.entry.path) : null,
        ),
        h(
          'div',
          { style: { flex: 1, overflowY: 'auto', padding: '12px 16px', fontSize: 13 } },
          data
            ? h(
                'div',
                { style: { ...row, marginBottom: 10 } },
                h('button', { style: editing ? button : primary, onClick: () => setEditing(!editing) }, editing ? '退出编辑' : '编辑 / 追加'),
                h(
                  'button',
                  { style: button, disabled: busy, onClick: () => act(() => call('archive', { path }), '已归档（可在「归档」页恢复）') },
                  '归档',
                ),
                h(
                  'button',
                  {
                    style: { ...button, borderColor: T.danger, color: T.danger },
                    disabled: busy,
                    onClick: () => {
                      if (!confirmDelete) {
                        setConfirmDelete(true)
                        return
                      }
                      act(() => call('delete', { path, confirm: true }), '已彻底删除').then(() => onClose())
                    },
                  },
                  confirmDelete ? '确认彻底删除' : '删除',
                ),
                h(
                  'button',
                  {
                    style: { ...ghost, marginLeft: 'auto' },
                    onClick: () => {
                      const next = !showHistory
                      setShowHistory(next)
                      if (next) loadHistory(data.entry.path)
                    },
                  },
                  (showHistory ? '收起' : '历史版本') + '（' + revisions.length + '）',
                ),
              )
            : null,
          confirmDelete ? h('div', { style: { ...muted, color: T.danger, marginBottom: 8 } }, '彻底删除不可恢复（归档可以恢复）。再点一次按钮确认。') : null,
          msg === '' ? null : h('div', { style: { ...muted, padding: '6px 10px', borderRadius: 8, background: T.soft, marginBottom: 8 } }, msg),
          showHistory
            ? h(
                'div',
                { style: { marginBottom: 10 } },
                revisions.length === 0
                  ? h('div', { style: muted }, '还没有历史版本：这个条目保存过之后才会有。')
                  : revisions.map((item) =>
                      h(
                        'div',
                        { key: item.version, style: { ...row, justifyContent: 'space-between', marginBottom: 4, padding: '4px 8px', borderRadius: 8, background: T.softer } },
                        h('span', { style: mono }, item.version + '（' + item.chars + ' 字）'),
                        h(
                          'button',
                          {
                            style: { ...ghost, border: '1px solid ' + T.lineSoft },
                            disabled: busy,
                            onClick: () =>
                              act(() => call('revert', { path: data.entry.path, version: item.version }), '已回退到 ' + item.version).then(() => {
                                load(data.entry.path)
                                loadHistory(data.entry.path)
                              }),
                          },
                          '回退',
                        ),
                      ),
                    ),
              )
            : null,
          editing && data
            ? h(
                'div',
                { style: { marginBottom: 8 } },
                h('div', { style: { ...muted, marginBottom: 2 } }, '标题'),
                h('input', { style: { ...input, width: '100%', boxSizing: 'border-box' }, value: title, onChange: (e) => setTitle(e.target.value) }),
                h('div', { style: { ...muted, margin: '8px 0 2px' } }, '分类'),
                h('input', { style: { ...input, width: '100%', boxSizing: 'border-box' }, value: category, placeholder: '分类名（改分类会把它搬到对应目录）', onChange: (e) => setCategory(e.target.value) }),
                h('div', { style: { ...muted, margin: '8px 0 2px' } }, '标签'),
                h('input', { style: { ...input, width: '100%', boxSizing: 'border-box' }, value: tags, placeholder: '用顿号或逗号分隔', onChange: (e) => setTags(e.target.value) }),
                h('div', { style: { ...muted, margin: '8px 0 2px' } }, '正文（改这里会整篇替换）'),
                h('textarea', { style: { ...area, height: 260 }, value: body, onChange: (e) => setBody(e.target.value) }),
                h(
                  'div',
                  { style: { ...row, marginTop: 6 } },
                  h('button', { style: primary, disabled: busy, onClick: () => act(() => call('update', { path: data.entry.path, title, category, tags: tagList, content: body }), '已保存（索引已重建）') }, '保存修改'),
                  h('button', { style: button, disabled: busy, onClick: () => load(data.entry.path) }, '放弃修改'),
                ),
                h('div', { style: { ...muted, margin: '14px 0 2px' } }, '追加一段（不动原文，记在末尾）'),
                h('textarea', { style: { ...area, height: 90 }, value: appendText, placeholder: '新结论、新的坑、补充说明…', onChange: (e) => setAppendText(e.target.value) }),
                h(
                  'div',
                  { style: { ...row, marginTop: 6 } },
                  h(
                    'button',
                    {
                      style: button,
                      disabled: busy || appendText.trim() === '',
                      onClick: () =>
                        act(() => call('update', { path: data.entry.path, append: appendText }), '已追加').then(() => {
                          setAppendText('')
                          load(data.entry.path)
                        }),
                    },
                    '追加到末尾',
                  ),
                ),
              )
            : null,
          data && !editing ? h(Markdown, { text: data.body }) : null,
        ),
      )
    }

    /* ---------------- 兜底与宿主旧代码提示 ---------------- */
    function StaleBanner({ build }) {
      if (!build || !build.stale) return null
      return h(
        'div',
        { style: { border: '1px solid rgba(217,83,79,0.6)', background: 'rgba(217,83,79,0.10)', borderRadius: 8, padding: '8px 10px', marginBottom: 10, fontSize: 12 } },
        h('strong', null, '宿主里跑的是旧代码。'),
        ' 磁盘上的版本（' + build.onDisk + '）比载入的（' + build.loaded + '）新——接口和界面都还是旧的。到「插件」页把这个插件关再开，或重启 DSH。',
      )
    }

    class Safe extends React.Component {
      constructor(props) {
        super(props)
        this.state = { err: '' }
      }
      static getDerivedStateFromError(error) {
        return { err: String((error && error.message) || error) }
      }
      render() {
        if (this.state.err !== '') {
          return h(
            'div',
            { style: { padding: 12, border: '1px solid rgba(127,127,127,0.3)', borderRadius: 8 } },
            h('strong', { style: { color: T.danger } }, '面板渲染出错'),
            h('div', { style: { fontSize: 12, opacity: 0.75, marginTop: 4, whiteSpace: 'pre-wrap' } }, this.state.err),
            h('button', { style: button, marginTop: 8, onClick: () => this.setState({ err: '' }) }, '重试'),
          )
        }
        return this.props.children
      }
    }

    function PanelGuard() {
      return h(Safe, null, h(Panel))
    }

    /* ---------------- 主面板 ---------------- */
    const TABS = [
      ['browse', '浏览'],
      ['write', '写入'],
      ['create', '建库'],
      ['settings', '设置'],
      ['library', '搬运'],
      ['archive', '归档'],
      ['audit', '审计'],
      ['discipline', '纪律'],
    ]

    function Panel() {
      const [state, setState] = React.useState(null)
      const [error, setError] = React.useState('')
      const [openPath, setOpenPath] = React.useState('')
      const [tab, setTab] = React.useState('browse')
      const [busy, setBusy] = React.useState(false)
      const [focus, setFocus] = React.useState({})

      const refresh = React.useCallback(() => {
        setBusy(true)
        call('state')
          .then((data) => {
            setState(data)
            setError('')
          })
          .catch((e) => setError(String(e.message || e)))
          .finally(() => setBusy(false))
      }, [])

      React.useEffect(() => {
        refresh()
      }, [refresh])

      const jump = (next) => {
        setFocus({ ...next, at: Date.now() })
        setTab('browse')
      }

      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', minHeight: '100vh', padding: '8px 10px 10px', boxSizing: 'border-box' } },
        h(
          'div',
          { style: { ...GLASS, padding: '14px 18px 6px', fontSize: 13, flex: '0 0 auto', overflow: 'visible' } },
          h(StaleBanner, { build: state && state.build }),
          h(
            'div',
            { style: { ...row, flexWrap: 'nowrap', marginBottom: 2 } },
            h(
              'div',
              { style: { flex: 1, minWidth: 0 } },
              h('div', { style: { fontSize: 17, fontWeight: 700, lineHeight: 1.3 } }, state?.config?.name || '知识库'),
              h(
                'div',
                { style: { ...mono, opacity: 0.55, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                state ? (state.bound ? state.config.root : '未绑定库根') + ' · ' + state.config.permissions : '加载中…',
              ),
            ),
            state
              ? h('span', { style: { ...muted, whiteSpace: 'nowrap' } }, String((state.counts && state.counts.entries) || 0) + ' 篇 · ' + String((state.categories || []).length) + ' 类')
              : null,
            h('button', { style: { ...button, opacity: busy ? 0.6 : 1 }, onClick: refresh }, busy ? '刷新中…' : '刷新'),
          ),
          h(
            'div',
            { style: tabBar, role: 'tablist' },
            TABS.map(([key, label]) =>
              h('button', { key: key, type: 'button', role: 'tab', 'aria-selected': tab === key, style: tab === key ? tabOn : tabOff, onClick: () => setTab(key) }, label),
            ),
          ),
          error ? h('div', { style: { ...box, ...muted, color: T.danger } }, '出错：' + error) : null,
          state === null ? h('div', { style: { ...muted, padding: '4px 0' } }, '加载中…') : null,
        ),
        tab === 'browse' && state
          ? h(
              'div',
              { style: pane },
              h(Overview, { state, onPickCategory: (name) => jump({ category: name, tag: '' }), onPickTag: (name) => jump({ category: '', tag: name }) }),
              h(BrowseTab, { key: (focus && focus.at) || 0, state, focus, onFocus: setFocus, onPick: setOpenPath, onChanged: refresh, onError: setError }),
            )
          : null,
        tab !== 'browse'
          ? h(
              'div',
              { style: pane },
              tab === 'write' ? h(AddEntry, { state, onSaved: (data) => setState(data), onError: setError }) : null,
              tab === 'create' ? h(CreateWizard, { state, onSaved: (data) => setState(data), onError: setError }) : null,
              tab === 'settings' ? h(Settings, { state, onSaved: (data) => setState(data) }) : null,
              tab === 'library' ? h(LibraryTab, { state, onChanged: refresh, onError: setError }) : null,
              tab === 'archive' ? h(ArchiveTab, { onSaved: (data) => setState(data), onError: setError }) : null,
              tab === 'audit' ? h(AuditTab, null) : null,
              tab === 'discipline' ? h(DisciplinePane, { items: DISCIPLINES }) : null,
            )
          : null,
        openPath ? h(Drawer, { path: openPath, onClose: () => setOpenPath(''), onError: setError, onChanged: refresh }) : null,
      )
    }

    /* ---------------- 归档 ---------------- */
    function ArchiveTab({ onSaved, onError }) {
      const [rows, setRows] = React.useState(null)
      const [confirming, setConfirming] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const load = React.useCallback(() => {
        call('archived?limit=100')
          .then((data) => setRows(data.rows || []))
          .catch((e) => onError(String((e && e.message) || e)))
      }, [onError])
      React.useEffect(() => {
        load()
      }, [load])

      const restore = (item) => {
        setBusy(item.path)
        call('restore', { path: item.path })
          .then((data) => {
            setBusy('')
            onSaved && onSaved(data)
            load()
          })
          .catch((e) => {
            setBusy('')
            onError(String((e && e.message) || e))
          })
      }
      const remove = (item) => {
        setBusy(item.path)
        call('delete', { path: item.path, confirm: true })
          .then((data) => {
            setBusy('')
            setConfirming('')
            onSaved && onSaved(data)
            load()
          })
          .catch((e) => {
            setBusy('')
            onError(String((e && e.message) || e))
          })
      }

      return h(
        'div',
        null,
        h(
          'div',
          { style: { ...row, marginBottom: 8 } },
          h('div', { style: { ...muted, flex: 1 } }, '归档的条目不在索引里、不参与检索，可随时恢复回原分类目录。'),
          h('button', { style: button, onClick: load }, '刷新'),
        ),
        rows === null
          ? h('div', { style: muted }, '读取中…')
          : rows.length === 0
            ? h('div', { style: { ...box, ...muted } }, '归档区是空的。用 kb_archive（或条目里的「归档」按钮）把条目挪进来。')
            : rows.map((item) =>
                h(
                  'div',
                  { key: item.path, style: { ...box, background: T.surface } },
                  h(
                    'div',
                    { style: row },
                    h('span', { style: { flex: 1, fontWeight: 600 } }, item.title),
                    h('span', { style: { ...muted, marginRight: 8 } }, item.category || '未分类'),
                    busy === item.path
                      ? h('span', { style: muted }, '处理中…')
                      : h('button', { style: button, onClick: () => restore(item) }, '恢复'),
                    busy === item.path
                      ? null
                      : confirming === item.path
                        ? h('button', { style: { ...button, borderColor: T.danger, color: T.danger }, onClick: () => remove(item) }, '确认删除')
                        : h('button', { style: ghost, onClick: () => setConfirming(item.path) }, '彻底删除'),
                  ),
                  h('div', { style: { ...mono, ...muted, marginTop: 4 } }, item.path),
                ),
              ),
      )
    }

    /* ---------------- 审计 ---------------- */
    function AuditTab() {
      const [rows, setRows] = React.useState(null)
      const [error, setError] = React.useState('')
      const load = React.useCallback(() => {
        call('audit?limit=80')
          .then((data) => {
            setRows(data.rows || [])
            setError('')
          })
          .catch((e) => setError(String((e && e.message) || e)))
      }, [])
      React.useEffect(() => {
        load()
      }, [load])

      const actionLabel = { create: '建库', add: '入库', upsert: '覆盖', append: '追加', update: '更新', archive: '归档', delete: '删除', restore: '恢复', revert: '回退', category: '改名' }
      return h(
        'div',
        null,
        h(
          'div',
          { style: { ...row, marginBottom: 8 } },
          h('div', { style: { ...muted, flex: 1 } }, '每次写入都追加一行；只追加不改写。'),
          h('a', { style: { ...button, textDecoration: 'none', color: 'inherit' }, href: BASE + '/audit/export?limit=500', target: '_blank', rel: 'noreferrer' }, '导出 CSV'),
          h('button', { style: button, onClick: load }, '刷新'),
        ),
        error ? h('div', { style: { ...box, ...muted, color: T.danger } }, '出错：' + error) : null,
        rows === null
          ? h('div', { style: muted }, '读取中…')
          : rows.length === 0
            ? h('div', { style: { ...box, ...muted } }, '还没有写入记录。入库、更新、归档之后这里会出现流水。')
            : rows.map((item, index) =>
                h(
                  'div',
                  { key: String(index), style: { ...box, padding: '8px 10px', background: T.surface } },
                  h(
                    'div',
                    { style: row },
                    h('span', { style: { ...mono, padding: '1px 7px', borderRadius: 999, border: '1px solid ' + T.line }, }, actionLabel[item.action] || item.action),
                    h('span', { style: { flex: 1, fontWeight: 600 } }, item.title || item.path),
                    h('span', { style: muted }, formatAt(item.at)),
                  ),
                  h('div', { style: { ...muted, marginTop: 4 } }, item.path + (item.note ? '（' + item.note + '）' : '')),
                ),
              ),
      )
    }

    /* ---------------- 设置页摘要 ---------------- */
    function Section() {
      const [state, setState] = React.useState(null)
      React.useEffect(() => {
        call('state')
          .then(setState)
          .catch(() => {})
      }, [])
      return h(
        'div',
        { style: { padding: 8, fontSize: 13 } },
        h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '知识库'),
        h(
          'div',
          { style: muted },
          state ? (state.bound ? state.config.root : '未绑定库根') + ' · ' + state.counts.entries + ' 篇条目 · ' + state.config.permissions : '读取中…',
        ),
      )
    }

    /* ---- 工作台注册表：本面板登记到全局表，由「我的工作台」统一呈现 ---- */
    const WORKBENCH_KEY = '__DSH_SUITE_WORKBENCH__'
    function workbenchRegistry() {
      return (globalThis[WORKBENCH_KEY] = globalThis[WORKBENCH_KEY] || { panels: {}, listeners: [] })
    }
    function registerWorkbenchPanel(entry) {
      const box = workbenchRegistry()
      box.panels[entry.id] = entry
      box.listeners.slice().forEach((fn) => {
        try { fn(entry) } catch (err) { /* 订阅方自己兜错 */ }
      })
    }

    registerWorkbenchPanel({ id: ID, label: LABEL, order: 41, Component: PanelGuard })

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: ID, order: 41, label: () => LABEL }, Section))
      },
    }
}
// ===== merged from dsh-suite-workflow =====
function suiteFactory_workflow(require) {
    const React = require('react')
    const h = React.createElement

    /**
     * 纪律页：正文来自对应纪律插件的只读接口，与系统提示里生效的那段同源，
     * 所以这里不另抄文案——纪律插件改了，这里跟着变。
     */
    const DISCIPLINES = [
      { label: '流程纪律', api: 'api/dsh-workflowAN-agent/state', note: 'workflow-agent-law' },
      { label: '流程造物', api: 'api/dsh-workflowMakerAN-agent/state', note: 'workflow-maker-law' },
    ]

    function DisciplinePane(props) {
      const items = props.items
      const [views, setViews] = React.useState(items.map(() => ({ status: 'loading' })))
      const load = React.useCallback(() => {
        items.forEach((item, index) => {
          fetch(item.api, { headers: { accept: 'application/json' } })
            .then((response) => {
              if (!response.ok) throw new Error('HTTP ' + response.status)
              return response.json()
            })
            .then((data) =>
              setViews((current) => current.map((view, position) => (position === index ? { status: 'ready', data } : view))),
            )
            .catch((error) =>
              setViews((current) =>
                current.map((view, position) =>
                  position === index
                    ? { status: 'failed', message: String(error && error.message ? error.message : error) }
                    : view,
                ),
              ),
            )
        })
      }, [items])
      React.useEffect(() => {
        load()
      }, [load])
      return h(
        'div',
        { style: { display: 'grid', gap: 16 } },
        items.map((item, index) => {
          const view = views[index] || { status: 'loading' }
          const data = view.status === 'ready' ? view.data : undefined
          return h(
            'div',
            {
              key: item.label,
              style: {
                border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,0.28))',
                borderRadius: 12,
                padding: '14px 16px',
                background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.06))',
              },
            },
            h(
              'div',
              { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 } },
              h('strong', { style: { fontSize: 14 } }, item.label),
              item.note ? h('span', { style: { fontSize: 12, opacity: 0.65 } }, item.note) : null,
              h(
                'button',
                {
                  type: 'button',
                  onClick: load,
                  style: {
                    marginLeft: 'auto',
                    fontSize: 12,
                    padding: '2px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,0.28))',
                    background: 'transparent',
                    color: 'inherit',
                    cursor: 'pointer',
                  },
                },
                '刷新',
              ),
            ),
            view.status === 'failed'
              ? h('p', { style: { fontSize: 12, opacity: 0.75, margin: '0 0 8px' } }, '读不到接口（' + view.message + '）：纪律本身仍然生效，这里只是展示。')
              : null,
            data && item.fields
              ? h(
                  'div',
                  { style: { display: 'grid', gap: 4, marginBottom: 10, fontSize: 12.5 } },
                  item.fields.map(([label, key]) =>
                    h(
                      'div',
                      { key: key },
                      h('span', { style: { opacity: 0.65 } }, label + '：'),
                      String(data[key] === undefined || data[key] === '' ? '未配置' : data[key]),
                    ),
                  ),
                )
              : null,
            view.status === 'loading'
              ? h('p', { style: { fontSize: 12, opacity: 0.7, margin: 0 } }, '读取中…')
              : null,
            data
              ? h(
                  'pre',
                  {
                    style: {
                      margin: 0,
                      fontSize: 12.5,
                      lineHeight: 1.75,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontFamily: 'inherit',
                    },
                  },
                  String(data.text || ''),
                )
              : null,
          )
        }),
      )
    }

    const PHASE_COLORS = ['#3b82f6', '#f59e0b', '#ec4899', '#14b8a6', '#8b5cf6', '#22c55e', '#ef4444', '#06b6d4']
    function phaseColor(index) { return PHASE_COLORS[index % PHASE_COLORS.length] }

    const ID = 'dsh-suite-workflow'
    const LABEL = '工作流'
    const API = 'api/' + ID

    /* ---- 视觉令牌：与知识库面板同源（宿主 --dsw-* 变量优先，缺了退回中性灰） ---- */
    const T = {
      surface: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      soft: 'rgba(127,127,127,0.08)',
      softer: 'rgba(127,127,127,0.05)',
      line: 'var(--dsw-alias-border-l2, rgba(127,127,127,0.22))',
      lineSoft: 'rgba(127,127,127,0.14)',
      text: 'var(--dsw-alias-text-l1, var(--dsw-alias-label-primary, #1f2328))',
      sub: 'var(--dsw-alias-text-l2, var(--dsw-alias-label-secondary, rgba(127,127,127,0.95)))',
      faint: 'rgba(127,127,127,0.72)',
      danger: '#d9534f',
      radius: 12,
      mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    }
    const FLAT = { appearance: 'none', WebkitAppearance: 'none', lineHeight: 1.45, fontFamily: 'inherit', font: 'inherit' }

    const GLASS = {
      background: 'color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 72%, transparent)',
      backdropFilter: 'blur(18px) saturate(140%)',
      WebkitBackdropFilter: 'blur(18px) saturate(140%)',
      border: '1px solid ' + T.line,
      borderRadius: 16,
      boxShadow: '0 8px 28px rgba(0, 0, 0, 0.08)',
      display: 'flex',
      flexDirection: 'column',
      flex: '1 1 auto',
      minHeight: 0,
      minWidth: 0,
      boxSizing: 'border-box',
      overflow: 'hidden',
    }
    /* 面板滚动容器：铺满剩余高度，内容超出纵向滚动 */
    const pane = { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', paddingRight: 4, marginRight: -4 }

    const S = {
      wrap: { display: 'flex', flexDirection: 'column', minHeight: '100vh', padding: '8px 10px 10px', boxSizing: 'border-box' },
      head: { ...GLASS, padding: '14px 18px 6px', fontSize: 13, flex: '0 0 auto', overflow: 'visible' },
      body: { ...pane, paddingTop: 10 },
      title: { margin: 0, fontSize: 17, fontWeight: 700, lineHeight: 1.3 },
      muted: { opacity: 0.68, margin: '2px 0 8px', fontSize: 12 },
      tabs: { display: 'flex', gap: 2, flexWrap: 'wrap', padding: 3, borderRadius: 10, background: T.soft, marginBottom: 8 },
      tab: { ...FLAT, padding: '5px 12px', cursor: 'pointer', border: '1px solid transparent', borderRadius: 8, background: 'transparent', color: 'inherit', fontSize: 12.5, opacity: 0.7, whiteSpace: 'nowrap' },
      tabOn: { ...FLAT, padding: '5px 12px', cursor: 'pointer', border: '1px solid ' + T.line, borderRadius: 8, background: T.surface, color: 'inherit', fontSize: 12.5, fontWeight: 700, boxShadow: '0 1px 3px rgba(0,0,0,0.10)', whiteSpace: 'nowrap' },
      card: { border: '1px solid ' + T.line, borderRadius: T.radius, padding: '11px 14px', marginBottom: 10, background: T.softer, minWidth: 0 },
      row: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' },
      field: { ...FLAT, display: 'block', width: '100%', boxSizing: 'border-box', padding: '6px 9px', borderRadius: 8, border: '1px solid ' + T.line, background: T.surface, color: 'inherit', fontSize: 12.5, outline: 'none', minWidth: 0 },
      label: { display: 'block', margin: '10px 0 4px', fontSize: 12, opacity: 0.7 },
      btn: { ...FLAT, padding: '5px 11px', borderRadius: 8, border: '1px solid ' + T.line, background: T.surface, color: 'inherit', cursor: 'pointer', fontSize: 12.5, whiteSpace: 'nowrap' },
      primary: { ...FLAT, padding: '5px 12px', borderRadius: 8, border: '1px solid transparent', background: 'color-mix(in srgb, #3b82f6 88%, transparent)', color: '#ffffff', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' },
      danger: { ...FLAT, padding: '5px 11px', borderRadius: 8, border: '1px solid transparent', background: '#d9534f', color: '#ffffff', cursor: 'pointer', fontSize: 12.5, whiteSpace: 'nowrap' },
      bad: { color: T.danger, fontSize: 12.5, margin: '2px 0 8px' },
      ok: { color: '#16a34a', fontSize: 12.5, margin: '2px 0 8px' },
      pill: { display: 'inline-block', padding: '1px 8px', borderRadius: 999, border: '1px solid ' + T.line, fontSize: 11, opacity: 0.9, whiteSpace: 'nowrap' },
      pre: { margin: '6px 0 0', padding: 10, borderRadius: 8, border: '1px solid ' + T.lineSoft, background: T.soft, overflowX: 'auto', fontSize: 11, fontFamily: T.mono, maxHeight: 220 },
      empty: { padding: '28px 16px', textAlign: 'center', fontSize: 12.5, opacity: 0.68, border: '1px dashed ' + T.line, borderRadius: T.radius, background: T.softer },
    }
    function request(path, options) {
      const init = options || {}
      return fetch(API + '/' + path, {
        method: init.method || 'GET',
        headers: Object.assign({ accept: 'application/json' }, init.body === undefined ? {} : { 'content-type': 'application/json' }),
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }).then((res) =>
        res.json().then(
          (data) => (res.ok ? data : Promise.reject(new Error((data && data.message) || 'HTTP ' + res.status))),
          () => Promise.reject(new Error('HTTP ' + res.status)),
        ),
      )
    }

    function useSnapshot() {
      const [snap, setSnap] = React.useState({ loading: true, error: '', data: undefined })
      const reload = React.useCallback(() => {
        request('state')
          .then((data) => setSnap({ loading: false, error: '', data }))
          .catch((err) => setSnap({ loading: false, error: String((err && err.message) || err), data: undefined }))
      }, [])
      React.useEffect(() => {
        reload()
      }, [reload])
      return [snap, reload]
    }

    /** 把 "标题 | 出口条件 | 工具1,工具2 | 负责智能体" 每行一个阶段解析成对象。 */
    function parsePhases(text) {
      return String(text || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== '')
        .map((line) => {
          const parts = line.split('|').map((part) => part.trim())
          const tools = parts[2] ? parts[2].split(/[,，、]/).map((t) => t.trim()).filter(Boolean) : []
          const evidence = (parts[4] || '').trim()
          return {
            title: parts[0] || '',
            exit: parts[1] || '',
            tools,
            owner: parts[3] || '',
            evidence: evidence === '' ? undefined : evidence,
          }
        })
    }

    function splitList(text) {
      return String(text || '')
        .split(/[,，、\n]/)
        .map((part) => part.trim())
        .filter(Boolean)
    }

    function PanelIcon() {
      return h(
        'svg',
        { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('rect', { x: 3, y: 3, width: 7, height: 6, rx: 1.5 }),
        h('rect', { x: 14, y: 3, width: 7, height: 6, rx: 1.5 }),
        h('rect', { x: 8.5, y: 15, width: 7, height: 6, rx: 1.5 }),
        h('path', { d: 'M6.5 9v3.5h11V9M12 12.5V15' }),
      )
    }

    function Banner(props) {
      if (!props.text) return null
      return h('div', { style: props.bad ? S.bad : S.ok, role: 'status' }, props.text)
    }

    function ListTab(props) {
      const snap = props.snap
      const [confirming, setConfirming] = React.useState('')
      const [error, setError] = React.useState('')
      const [dump, setDump] = React.useState('')
      const [routeText, setRouteText] = React.useState('')
      const [routeHits, setRouteHits] = React.useState([])
      const doExport = (flow) => {
        setError('')
        request('export', { method: 'POST', body: flow ? { ids: [flow.id] } : {} })
          .then((data) => setDump(JSON.stringify(data.workflows, null, 2)))
          .catch((err) => setError(String((err && err.message) || err)))
      }
      if (snap.loading) return h('div', { style: S.empty }, '正在读取流程注册表…')
      if (snap.error) return h('p', { style: S.bad }, 'Host 状态不可用：' + snap.error)
      const workflows = (snap.data && snap.data.workflows) || []
      if (workflows.length === 0) return h('div', { style: S.empty }, '还没有注册任何流程。切到「设计」页出草案，确认后注册。')
      return h(
        'div',
        null,
        error && h('p', { style: S.bad }, error),
        h('div', { style: Object.assign({}, S.row, { marginBottom: 8 }) },
          h('span', { style: { fontSize: 12, opacity: 0.7 } }, '共 ' + workflows.length + ' 条流程'),
          h('button', { style: S.btn, onClick: () => doExport(undefined) }, '导出全部'),
        ),
        h('div', { style: Object.assign({}, S.card, { marginBottom: 8 }) },
          h('div', { style: { fontSize: 12, opacity: 0.7, marginBottom: 4 } }, '这条路该走哪条流程'),
          h('div', { style: S.row },
            h('input', {
              style: S.field,
              value: routeText,
              placeholder: '一句话：给登录页做个蓝湖还原的界面',
              onChange: (event) => setRouteText(event.target.value),
            }),
            h('button', {
              style: S.btn,
              onClick: () => request('route?text=' + encodeURIComponent(routeText), { method: 'POST', body: {} })
                .then((data) => setRouteHits(data.hits || []))
                .catch((err) => setError(String((err && err.message) || err))),
            }, '看该走哪条'),
          ),
          routeHits.length > 0 && h('div', { style: { fontSize: 12, marginTop: 4 } },
            routeHits.map((hit, index) => h('div', { key: hit.id }, String(index + 1) + '. ' + hit.name + '（' + hit.score + '）')),
          ),
        ),
        dump !== '' && h('div', { style: S.card },
          h('div', { style: S.row },
            h('strong', null, '导出的 JSON（可复制保存）'),
            h('button', { style: S.btn, onClick: () => setDump('') }, '收起'),
          ),
          h('textarea', { style: Object.assign({}, S.field, { minHeight: 120, fontFamily: 'monospace', fontSize: 11 }), readOnly: true, value: dump }),
        ),
        workflows.map((flow) =>
          h(
            'div',
            { key: flow.id, style: S.card },
            h('div', { style: S.row },
              h('strong', null, flow.name),
              h('span', { style: S.pill }, flow.phaseCount + ' 阶段'),
              flow.id === (snap.data.current && snap.data.current.workflowId) && h('span', { style: S.pill }, '运行中'),
            ),
            flow.trigger && h('div', { style: { opacity: 0.75, fontSize: 12.5 } }, '触发：' + flow.trigger),
            h(
              'div',
              { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 8 } },
              flow.phases.map((phase, index) =>
                h(
                  'span',
                  { key: index, style: { display: 'inline-flex', alignItems: 'center', gap: 4 } },
                  h(
                    'span',
                    {
                      style: {
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '2px 9px',
                        borderRadius: 999,
                        border: '1px solid ' + phaseColor(index),
                        color: phaseColor(index),
                        fontSize: 11.5,
                        whiteSpace: 'nowrap',
                      },
                    },
                    h('span', { style: { width: 5, height: 5, borderRadius: 999, background: phaseColor(index), display: 'inline-block' } }),
                    phase.title,
                    phase.owner ? h('span', { style: { opacity: 0.65 } }, '·' + phase.owner) : null,
                  ),
                  index < flow.phases.length - 1 ? h('span', { style: { opacity: 0.35, fontSize: 11 } }, '›') : null,
                ),
              ),
            ),
            h('div', { style: S.row, marginTop: 8 },
              h('button', { style: S.primary, onClick: () => props.onAction('start', { workflow: flow.id }) }, '启动'),
              h('button', { style: S.btn, onClick: () => props.onEdit(flow) }, '编辑'),
              h('button', {
                style: S.btn,
                onClick: () => {
                  setError('')
                  request('clone', { method: 'POST', body: { from: flow.id } })
                    .then(() => props.reload ? props.reload() : null)
                    .catch((err) => setError(String((err && err.message) || err)))
                },
              }, '克隆'),
              h('button', { style: S.btn, onClick: () => doExport(flow) }, '导出'),
              confirming === flow.id
                ? h('span', { style: S.row },
                    h('span', { style: { fontSize: 12, opacity: 0.75 } }, '连同历史运行一起删除？'),
                    h('button', {
                      style: S.danger,
                      onClick: () => {
                        setError('')
                        props.onAction('remove', { workflow: flow.id })
                          .then(() => setConfirming(''))
                          .catch((err) => setError(String((err && err.message) || err)))
                      },
                    }, '确认删除'),
                    h('button', { style: S.btn, onClick: () => setConfirming('') }, '取消'),
                  )
                : h('button', { style: S.btn, onClick: () => setConfirming(flow.id) }, '删除'),
            ),
          ),
        ),
      )
    }

    function formOf(flow) {
      if (!flow) return { name: '', trigger: '', inputs: '', phases: '', tools: '' }
      const phases = (flow.phases || [])
        .map((phase) => [phase.title, phase.exit, (phase.tools || []).join(' '), phase.owner].filter((part) => String(part || '') !== '').join(' | '))
        .join('\n')
      return {
        name: flow.name || '',
        trigger: flow.trigger || '',
        inputs: (flow.inputs || []).join(', '),
        phases,
        tools: (flow.tools || []).join(', '),
      }
    }

    function DesignTab(props) {
      const initial = props.initial
      const [form, setForm] = React.useState(formOf(initial))
      const [imp, setImp] = React.useState({ text: '', mode: 'skip', msg: '' })
      const [tpls, setTpls] = React.useState([])
      const [versions, setVersions] = React.useState([])
      React.useEffect(() => {
        request('templates', { method: 'POST', body: {} }).then((data) => setTpls(data.templates || [])).catch(() => {})
      }, [])
      React.useEffect(() => {
        if (!initial) { setVersions([]); return }
        request('versions?workflow=' + encodeURIComponent(initial.id), { method: 'POST', body: {} })
          .then((data) => setVersions(data.versions || []))
          .catch(() => setVersions([]))
      }, [initial])
      const [plan, setPlan] = React.useState(undefined)
      const [note, setNote] = React.useState({ text: '', bad: false })
      const set = (key) => (event) => setForm(Object.assign({}, form, { [key]: event.target.value }))
      const payload = () => ({
        name: form.name,
        trigger: form.trigger,
        inputs: splitList(form.inputs),
        phases: parsePhases(form.phases),
        tools: splitList(form.tools),
        replace: initial !== undefined,
      })

      const onDesign = () => {
        setNote({ text: '', bad: false })
        request('design', { method: 'POST', body: payload() })
          .then((data) => setPlan(data.plan))
          .catch((err) => setNote({ text: String((err && err.message) || err), bad: true }))
      }

      const onCreate = () => {
        request('create', { method: 'POST', body: payload() })
          .then((data) => {
            setNote({ text: (initial !== undefined ? '已更新流程「' : '已注册流程「') + data.workflow.name + '」', bad: false })
            setPlan(undefined)
            props.reload()
            if (initial !== undefined && props.onDone) props.onDone()
          })
          .catch((err) => setNote({ text: String((err && err.message) || err), bad: true }))
      }

      return h(
        'div',
        null,
        initial === undefined && tpls.length > 0 && h('div', { style: { marginBottom: 8 } },
          h('div', { style: { fontSize: 12, opacity: 0.7 } }, '从模板开始（会覆盖下面已填内容）'),
          h('div', { style: S.row },
            tpls.map((item) => h('button', {
              key: item.key,
              style: S.btn,
              title: item.note,
              onClick: () => setForm({
                name: item.preset.name,
                trigger: item.preset.trigger,
                inputs: (item.preset.inputs || []).join(', '),
                phases: (item.preset.phases || []).map((phase) => [phase.title, phase.exit, (phase.tools || []).join(' '), phase.owner, phase.evidence === 'required' ? '必须' : ''].join(' | ').replace(/ \| $/, '')).join('\n'),
                tools: '',
              }),
            }, item.label)),
          ),
        ),
        h('label', { style: S.label }, '流程名称'),
        h('input', { style: S.field, value: form.name, onChange: set('name'), placeholder: '例如：知识库建库流程' }),
        h('label', { style: S.label }, '触发场景'),
        h('input', { style: S.field, value: form.trigger, onChange: set('trigger'), placeholder: '什么情况下该进入这个流程' }),
        h('label', { style: S.label }, '所需输入（逗号分隔）'),
        h('input', { style: S.field, value: form.inputs, onChange: set('inputs'), placeholder: '库名, 库根路径' }),
        h('label', { style: S.label }, '阶段（每行一个：标题 | 出口条件 | 工具 | 负责智能体 | 证据要求）'),
        h('textarea', {
          style: Object.assign({}, S.field, { minHeight: 96 }),
          value: form.phases,
          onChange: set('phases'),
          placeholder: '出草案 | 草案含分类与模板 | kb_design | design\n建库 | 目录与索引已创建 | kb_create | design | 必须',
        }),
        h('label', { style: S.label }, '所需工具（逗号分隔）'),
        h('input', { style: S.field, value: form.tools, onChange: set('tools'), placeholder: 'kb_design, kb_create' }),
        h('div', { style: Object.assign({}, S.row, { marginTop: 12 }) },
          h('button', { style: S.btn, onClick: onDesign }, '出草案'),
          h('button', { style: S.primary, onClick: onCreate }, initial !== undefined ? '保存修改' : '注册流程'),
          initial !== undefined && h('button', { style: S.btn, onClick: () => props.onDone && props.onDone() }, '取消编辑'),
        ),
        initial !== undefined && h('p', { style: S.muted }, '正在编辑「' + initial.name + '」：保存会用同名的定义覆盖它（replace），历史运行记录不受影响。'),
        initial !== undefined && versions.length > 0 && h('details', { style: { marginTop: 8 } },
          h('summary', { style: { cursor: 'pointer', fontSize: 12, opacity: 0.8 } }, '版本快照（' + versions.length + ' 份）'),
          versions.map((item) => h('div', { key: item.version, style: { display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, padding: '2px 0' } },
            h('span', { style: { flex: 1 } }, item.version + ' · ' + item.reason + ' · ' + item.phaseCount + ' 阶段'),
            h('button', {
              style: S.btn,
              onClick: () => {
                if (!window.confirm) return
                request('rollback', { method: 'POST', body: { workflow: initial.id, version: item.version } })
                  .then(() => { props.reload(); if (props.onDone) props.onDone() })
                  .catch((err) => setNote({ text: String((err && err.message) || err), bad: true }))
              },
            }, '回滚到此版'),
          )),
        ),
        h('details', { style: { marginTop: 12 } },
          h('summary', { style: { cursor: 'pointer', fontSize: 12, opacity: 0.8 } }, '从 JSON 导入流程'),
          h('textarea', {
            style: Object.assign({}, S.field, { minHeight: 90, fontFamily: 'monospace', fontSize: 11, marginTop: 6 }),
            value: imp.text,
            placeholder: '粘贴 workflow_export 产出的数组或 {workflows:[...]}',
            onChange: (event) => setImp(Object.assign({}, imp, { text: event.target.value, msg: '' })),
          }),
          h('div', { style: S.row },
            h('select', {
              style: S.field,
              value: imp.mode,
              onChange: (event) => setImp(Object.assign({}, imp, { mode: event.target.value })),
            },
              h('option', { value: 'skip' }, '重名跳过'),
              h('option', { value: 'rename' }, '重名自动改名'),
              h('option', { value: 'overwrite' }, '重名覆盖'),
            ),
            h('button', {
              style: S.btn,
              onClick: () => {
                let payload
                try {
                  payload = JSON.parse(imp.text)
                } catch (error) {
                  setImp(Object.assign({}, imp, { msg: '不是合法 JSON：' + String((error && error.message) || error) }))
                  return
                }
                request('import', { method: 'POST', body: { payload, mode: imp.mode } })
                  .then((data) => {
                    const names = (data.imported || []).map((item) => item.name).join('、')
                    setImp(Object.assign({}, imp, { msg: '导入 ' + (data.imported || []).length + ' 条：' + (names || '（无）') }))
                    props.reload()
                  })
                  .catch((error) => setImp(Object.assign({}, imp, { msg: String((error && error.message) || error) })))
              },
            }, '导入'),
          ),
          imp.msg !== '' && h('p', { style: S.bad }, imp.msg),
        ),
        h(Banner, { text: note.text, bad: note.bad }),
        plan !== undefined &&
          h(
            'div',
            { style: Object.assign({}, S.card, { marginTop: 12 }) },
            h('div', { style: S.row }, h('strong', null, '草案'), h('span', { style: S.pill }, plan.ready ? '可注册' : '待补齐')),
            plan.warnings.length > 0 && h('div', { style: S.bad }, '待补：' + plan.warnings.join('；')),
            h('ol', { style: { margin: '8px 0 0', paddingLeft: 18 } },
              plan.phases.map((phase, index) =>
                h('li', { key: index }, h('strong', null, phase.title),
                  phase.owner ? h('span', { style: S.pill }, phase.owner) : null,
                  phase.exit ? h('span', { style: { opacity: 0.7 } }, ' — 出口：' + phase.exit) : null),
              ),
            ),
          ),
      )
    }

    function minutesBetween(from, to) {
      if (!from || !to) return ''
      const delta = (new Date(to).getTime() - new Date(from).getTime()) / 60000
      if (!isFinite(delta) || delta < 0) return ''
      return delta < 1 ? '不到 1 分钟' : Math.round(delta) + ' 分钟'
    }

    function RunTab(props) {
      const snap = props.snap
      const [note, setNote] = React.useState('')
      const [reason, setReason] = React.useState('')
      const [msg, setMsg] = React.useState({ text: '', bad: false })
      const [detail, setDetail] = React.useState(undefined)
      const [artifacts, setArtifacts] = React.useState('')
      const currentId = snap.data && snap.data.current ? snap.data.current.id : ''
      React.useEffect(() => {
        if (!currentId) return
        request('run', { method: 'POST', body: { runId: currentId } })
          .then((data) => setDetail(data))
          .catch(() => setDetail(undefined))
      }, [currentId, snap.data && snap.data.updatedAt])
      if (snap.loading) return h('div', { style: S.empty }, '正在读取运行状态…')
      if (snap.error) return h('p', { style: S.bad }, 'Host 状态不可用：' + snap.error)
      const current = snap.data && snap.data.current
      const act = (action, body) =>
        props
          .onAction(action, body)
          .then((data) => setMsg({ text: (data && data.message) || '已完成', bad: false }))
          .catch((err) => setMsg({ text: String((err && err.message) || err), bad: true }))

      if (!current) {
        return h(
          'div',
          null,
          h('div', { style: S.empty }, '当前没有运行中的流程。在「列表」页点启动，或先用 workflow_start。'),
          h(Banner, { text: msg.text, bad: msg.bad }),
        )
      }

      const progressOf = (() => {
        const parts = String(current.progress || '0/0').split('/')
        const done = Number(parts[0]) || 0
        const total = Number(parts[1]) || 0
        return { done, total, pct: total === 0 ? 0 : Math.min(100, Math.round((done / total) * 100)) }
      })()

      return h(
        'div',
        null,
        current.stale ? h('p', { style: S.bad }, '这条运行超过 24 小时没有推进了：确认还在做就继续，不做了就中止它，别让「当前流程」一直占着。') : null,
        h(
          'div',
          { style: { ...S.card, padding: '12px 16px' } },
          h(
            'div',
            { style: { ...S.row, marginBottom: 4 } },
            h('span', { style: { fontSize: 15, fontWeight: 700 } }, current.workflowName),
            h('span', { style: { ...S.pill, borderColor: phaseColor(Math.max(0, progressOf.done - 1)), color: phaseColor(Math.max(0, progressOf.done - 1)) } }, current.progress),
            h('span', { style: S.pill }, current.status),
          ),
          current.phase
            ? h(
                'div',
                { style: { fontSize: 12.5, marginTop: 2 } },
                h('span', { style: { opacity: 0.62 } }, '当前阶段 '),
                h('strong', { style: { color: phaseColor(Math.max(0, progressOf.done - 1)) } }, current.phase.title),
                current.phase.owner ? h('span', { style: S.pill }, current.phase.owner) : null,
              )
            : null,
          current.phase && current.phase.exit ? h('div', { style: { opacity: 0.72, fontSize: 12, marginTop: 2 } }, '出口条件：' + current.phase.exit) : null,
          h(
            'div',
            { style: { marginTop: 10 } },
            h(
              'div',
              { style: { height: 6, borderRadius: 999, background: 'rgba(127,127,127,0.18)', overflow: 'hidden' } },
              h('div', { style: { height: '100%', width: progressOf.pct + '%', background: phaseColor(Math.max(0, progressOf.done - 1)), borderRadius: 999, transition: 'width .25s' } }),
            ),
            h('div', { style: { fontSize: 11, opacity: 0.62, marginTop: 4 } }, '第 ' + progressOf.done + ' / ' + progressOf.total + ' 阶段 · ' + progressOf.pct + '%'),
          ),
        ),
        detail && detail.phases
          ? h(
              'div',
              { style: { ...S.card, marginTop: 10 } },
              h('div', { style: { fontSize: 12, opacity: 0.62, marginBottom: 6 } }, '阶段时间线'),
              detail.phases.map((row) => {
                const mark = row.state === 'passed' ? '✓' : row.state === 'current' ? '▶' : row.state === 'skipped' ? '⏭' : '·'
                const spent = minutesBetween(row.enteredAt, row.passedAt)
                const tone = row.state === 'pending' ? 'rgba(127,127,127,0.45)' : phaseColor(row.index)
                return h(
                  'div',
                  {
                    key: row.index,
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '4px 6px',
                      marginLeft: row.state === 'current' ? 0 : 2,
                      borderRadius: 8,
                      background: row.state === 'current' ? 'rgba(59,130,246,0.10)' : 'transparent',
                      fontSize: 12,
                      opacity: row.state === 'pending' ? 0.5 : 1,
                    },
                  },
                  h('span', { style: { width: 14, textAlign: 'center', color: tone } }, mark),
                  h('span', { style: { flex: 1, minWidth: 0, color: tone, fontWeight: row.state === 'current' ? 700 : 600 } }, row.title),
                  row.owner ? h('span', { style: S.pill }, row.owner) : null,
                  row.artifacts && row.artifacts.length > 0 ? h('span', { style: { color: '#16a34a', fontSize: 11.5 } }, '证据 ' + row.artifacts.length + ' 项') : null,
                  spent ? h('span', { style: { opacity: 0.6 } }, spent) : null,
                )
              }),
            )
          : null,
        snap.data.runningRuns && snap.data.runningRuns.length > 1
          ? h('div', { style: Object.assign({}, S.card, { marginTop: 8 }) },
              h('div', { style: { opacity: 0.7, marginBottom: 4 } }, '并行运行中的流程（' + snap.data.runningRuns.length + ' 条）'),
              snap.data.runningRuns.map((run) =>
                h('div', { key: run.id, style: { fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' } },
                  h('span', { style: { flex: 1 } }, run.workflowName + ' · ' + run.phase + '（' + run.progress + '）'),
                  run.id === current.id ? h('span', { style: S.pill }, '当前') : null,
                  run.id === current.id
                    ? null
                    : h('button', {
                        style: S.btn,
                        onClick: () => act('advance', { runId: run.id, note: '并行推进：' + run.workflowName }),
                      }, '推进它'),
                ),
              ),
            )
          : null,
        h('label', { style: S.label }, '本阶段产出（推进时记录）'),
        h('input', { style: S.field, value: note, onChange: (e) => setNote(e.target.value), placeholder: '例如：目录与索引已创建' }),
        h('label', { style: S.label }, '产物 / 证据（一行一条：文件路径、链接、测试输出）'),
        h('textarea', {
          style: Object.assign({}, S.field, { minHeight: 56, fontFamily: 'monospace', fontSize: 12 }),
          value: artifacts,
          onChange: (e) => setArtifacts(e.target.value),
          placeholder: 'D:/DSHWooK/知识库/索引.md\nhttps://example.com/报告',
        }),
        current.phase && current.phase.requireEvidence
          ? h('p', { style: S.bad }, '这一阶段要求带证据：不填产物会被拒绝；确实没有可点「强制通过」。')
          : null,
        current.phase && current.phase.requireEvidence
          ? h('button', {
              style: S.btn,
              onClick: () => act('advance', { note: note + '（强制通过）', force: true }),
            }, '强制通过（无证据）')
          : null,
        h('div', { style: Object.assign({}, S.row, { marginTop: 10 }) },
          h('button', {
            style: S.primary,
            onClick: () => act('advance', {
              note,
              artifacts: artifacts.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
            }),
          }, '推进到下一阶段'),
          h('button', { style: S.btn, onClick: () => act('back', { note }) }, '回退上一阶段'),
          h('button', {
            style: S.btn,
            title: '整段跳过本阶段（不记录出口），需要写上为什么跳过',
            onClick: () => {
              if (!note.trim()) {
                setMsg({ text: '跳过阶段必须写原因：先在上面的输入框里写清楚为什么这一阶段不适用。', bad: true })
                return
              }
              act('skip', { note })
            },
          }, '跳过本阶段'),
        ),
        h('label', { style: S.label }, '中止原因'),
        h('input', { style: S.field, value: reason, onChange: (e) => setReason(e.target.value), placeholder: '例如：用户改主意了' }),
        h('div', { style: Object.assign({}, S.row, { marginTop: 10 }) },
          h('button', { style: S.btn, onClick: () => act('abort', { reason }) }, '中止流程'),
        ),
        h(Banner, { text: msg.text, bad: msg.bad }),
        current.log && current.log.length > 0 &&
          h('div', { style: S.card },
            h('div', { style: { opacity: 0.7 } }, '最近日志'),
            current.log.slice(-8).map((item, index) =>
              h('div', { key: index, style: { fontSize: 12, opacity: 0.8 } }, item.phase + ' · ' + (item.note || '（无说明）')),
            ),
          ),
        h('div', { style: { fontSize: 11, opacity: 0.55, marginTop: 8 } }, '注册表：' + (snap.data.path || '')),
      )
    }


    // 渲染兜底：任何子组件抛错时显示原因，而不是整块空白
    // 宿主里跑的是旧代码时给出的提示（重复注册会让旧 handler 继续服务，rebuild 后不重载就看不到新行为）
    function StaleBanner({ build }) {
      if (!build || !build.stale) return null
      return h(
        'div',
        {
          style: {
            border: '1px solid rgba(217,83,79,0.6)',
            background: 'rgba(217,83,79,0.10)',
            borderRadius: 8,
            padding: '8px 10px',
            marginBottom: 10,
            fontSize: 12,
          },
        },
        h('strong', null, '宿主里跑的是旧代码。'),
        ' 磁盘上的版本（' + build.onDisk + '）比载入的（' + build.loaded + '）新——接口和界面都还是旧的。到「插件」页把这个插件关再开，或重启 DSH。',
      )
    }

    class Safe extends React.Component {
      constructor(props) {
        super(props)
        this.state = { err: '' }
      }
      static getDerivedStateFromError(error) {
        return { err: String((error && error.message) || error) }
      }
      render() {
        if (this.state.err !== '') {
          return h('div', { style: { padding: 12, border: '1px solid rgba(127,127,127,0.3)', borderRadius: 8 } },
            h('strong', { style: { color: '#c0392b' } }, '面板渲染出错'),
            h('div', { style: { fontSize: 12, opacity: 0.75, marginTop: 4 } }, this.state.err),
            h('button', { style: { marginTop: 8 }, onClick: () => this.setState({ err: '' }) }, '重试'),
          )
        }
        return this.props.children
      }
    }

    function PanelGuard() {
      return h(Safe, null, h(Panel))
    }

    function Panel() {
      const [snap, reload] = useSnapshot()
      const [tab, setTab] = React.useState('list')
      const onAction = (action, body) =>
        request(action, { method: 'POST', body: body || {} }).then((data) => {
          reload()
          return data
        })
      const [editing, setEditing] = React.useState(undefined)
      const data = snap.data
      const flows = (data && data.workflows) || []
      const running = (data && data.runningRuns && data.runningRuns.length) || (data && data.current ? 1 : 0)
      const tabBtn = (key, text) => h('button', { key, style: tab === key ? S.tabOn : S.tab, onClick: () => setTab(key) }, text)
      return h(
        'div',
        { style: S.wrap },
        h(
          'div',
          { style: S.head },
          h(StaleBanner, { build: data && data.build }),
          h(
            'div',
            { style: { ...S.row, flexWrap: 'nowrap', marginBottom: 2 } },
            h(
              'div',
              { style: { flex: 1, minWidth: 0 } },
              h('div', { style: S.title }, LABEL),
              h('div', { style: { ...S.muted, margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, '流程设计 · 注册 · 阶段推进'),
            ),
            snap.loading ? h('span', { style: { ...S.pill } }, '读取中…') : null,
            snap.error ? h('span', { style: { ...S.pill, color: T.danger } }, 'Host 不可用') : h('span', { style: S.pill }, flows.length + ' 条流程'),
            running > 0 ? h('span', { style: { ...S.pill, borderColor: '#3b82f6', color: '#3b82f6' } }, '运行中 ' + running) : null,
            h('button', { style: S.btn, onClick: reload }, '刷新'),
          ),
          h('div', { style: S.tabs, role: 'tablist' }, tabBtn('list', '列表'), tabBtn('design', editing ? '编辑中' : '设计'), tabBtn('run', '运行'), tabBtn('discipline', '纪律')),
        ),
        h(
          'div',
          { style: S.body },
          snap.error && tab !== 'design' ? h('p', { style: S.bad }, 'Host 状态不可用：' + snap.error) : null,
          tab === 'list' && h(ListTab, {
            snap,
            reload,
            onAction: (a, b) => onAction(a, b).then(() => setTab('run')).catch(() => {}),
            onEdit: (flow) => {
              setEditing(flow)
              setTab('design')
            },
          }),
          tab === 'design' && h(DesignTab, {
            key: editing ? 'edit-' + editing.id + '@' + editing.updatedAt : 'new',
            reload,
            initial: editing,
            onDone: () => {
              setEditing(undefined)
              setTab('list')
            },
          }),
          tab === 'run' && h(RunTab, { snap, onAction }),
          tab === 'discipline' && h(DisciplinePane, { items: DISCIPLINES }),
        ),
      )
    }

    /**
     * 全局状态浮标：挂在 shell.overlay（框架级浮层，本身 click-through）。
     * 只有运行中的流程存在时才渲染；没有流程就返回 null，不占位、不挡点击。
     */
    function StatusPill() {
      const [snap] = useSnapshot()
      const current = snap.data && snap.data.current
      if (!current) return null
      return h(
        'div',
        {
          style: {
            position: 'fixed',
            right: 16,
            bottom: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 12px',
            borderRadius: 999,
            border: '1px solid ' + T.line,
            background: 'color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 82%, transparent)',
            boxShadow: '0 6px 20px rgba(0,0,0,0.12)',
            backdropFilter: 'blur(10px) saturate(140%)',
            WebkitBackdropFilter: 'blur(10px) saturate(140%)',
            fontSize: 12,
            pointerEvents: 'auto',
          },
          title: current.phase
            ? current.phase.title + (current.phase.owner ? '［' + current.phase.owner + '］' : '') + (current.phase.exit ? ' · 出口：' + current.phase.exit : '')
            : '',
        },
        h('span', { style: S.pill }, '流程'),
        h('span', null, current.workflowName + ' · ' + current.progress),
        current.phase && h('span', { style: { opacity: 0.7 } }, current.phase.title + (current.phase.owner ? '［' + current.phase.owner + '］' : '')),
      )
    }

    /** 设置页里的精简入口：显示注册表位置与流程数。 */
    function SettingsSection() {
      const [snap, reload] = useSnapshot()
      const count = (snap.data && snap.data.workflows && snap.data.workflows.length) || 0
      return h(
        'div',
        { style: { padding: '4px 0' } },
        h('div', { style: S.row }, h('strong', null, LABEL), h('span', { style: S.pill }, count + ' 个流程')),
        h('div', { style: { fontSize: 12, opacity: 0.7 } }, snap.error ? 'Host 状态不可用：' + snap.error : '注册表：' + ((snap.data && snap.data.path) || '—')),
        h('button', { style: Object.assign({}, S.btn, { marginTop: 8 }), onClick: reload }, '刷新'),
      )
    }

    /* ---- 工作台注册表：本面板登记到全局表，由「我的工作台」统一呈现 ---- */
    const WORKBENCH_KEY = '__DSH_SUITE_WORKBENCH__'
    function workbenchRegistry() {
      return (globalThis[WORKBENCH_KEY] = globalThis[WORKBENCH_KEY] || { panels: {}, listeners: [] })
    }
    function registerWorkbenchPanel(entry) {
      const box = workbenchRegistry()
      box.panels[entry.id] = entry
      box.listeners.slice().forEach((fn) => {
        try { fn(entry) } catch (err) { /* 订阅方自己兜错 */ }
      })
    }

    registerWorkbenchPanel({ id: ID, label: LABEL, order: 42, Component: PanelGuard })

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: ID, order: 42 }, StatusPill),
        )
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: ID, order: 42, label: () => LABEL }, SettingsSection),
        )
      },
    }
}
// ===== merged from dsh-suite-agent =====
function suiteFactory_agent(require) {
    const React = require('react')
    const h = React.createElement

    /**
     * 纪律页：正文来自对应纪律插件的只读接口，与系统提示里生效的那段同源，
     * 所以这里不另抄文案——纪律插件改了，这里跟着变。
     */
    const DISCIPLINES = [
      { label: '调度纪律', api: 'api/dsh-agentAN-orchestrator/state', note: 'agent-orchestrator-law' },
    ]

    function DisciplinePane(props) {
      const items = props.items
      const [views, setViews] = React.useState(items.map(() => ({ status: 'loading' })))
      const load = React.useCallback(() => {
        items.forEach((item, index) => {
          fetch(item.api, { headers: { accept: 'application/json' } })
            .then((response) => {
              if (!response.ok) throw new Error('HTTP ' + response.status)
              return response.json()
            })
            .then((data) =>
              setViews((current) => current.map((view, position) => (position === index ? { status: 'ready', data } : view))),
            )
            .catch((error) =>
              setViews((current) =>
                current.map((view, position) =>
                  position === index
                    ? { status: 'failed', message: String(error && error.message ? error.message : error) }
                    : view,
                ),
              ),
            )
        })
      }, [items])
      React.useEffect(() => {
        load()
      }, [load])
      return h(
        'div',
        { style: { display: 'grid', gap: 16 } },
        items.map((item, index) => {
          const view = views[index] || { status: 'loading' }
          const data = view.status === 'ready' ? view.data : undefined
          return h(
            'div',
            {
              key: item.label,
              style: {
                border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,0.28))',
                borderRadius: 12,
                padding: '14px 16px',
                background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.06))',
              },
            },
            h(
              'div',
              { style: { display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 } },
              h('strong', { style: { fontSize: 14 } }, item.label),
              item.note ? h('span', { style: { fontSize: 12, opacity: 0.65 } }, item.note) : null,
              h(
                'button',
                {
                  type: 'button',
                  onClick: load,
                  style: {
                    marginLeft: 'auto',
                    fontSize: 12,
                    padding: '2px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,0.28))',
                    background: 'transparent',
                    color: 'inherit',
                    cursor: 'pointer',
                  },
                },
                '刷新',
              ),
            ),
            view.status === 'failed'
              ? h('p', { style: { fontSize: 12, opacity: 0.75, margin: '0 0 8px' } }, '读不到接口（' + view.message + '）：纪律本身仍然生效，这里只是展示。')
              : null,
            data && item.fields
              ? h(
                  'div',
                  { style: { display: 'grid', gap: 4, marginBottom: 10, fontSize: 12.5 } },
                  item.fields.map(([label, key]) =>
                    h(
                      'div',
                      { key: key },
                      h('span', { style: { opacity: 0.65 } }, label + '：'),
                      String(data[key] === undefined || data[key] === '' ? '未配置' : data[key]),
                    ),
                  ),
                )
              : null,
            view.status === 'loading'
              ? h('p', { style: { fontSize: 12, opacity: 0.7, margin: 0 } }, '读取中…')
              : null,
            data
              ? h(
                  'pre',
                  {
                    style: {
                      margin: 0,
                      fontSize: 12.5,
                      lineHeight: 1.75,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontFamily: 'inherit',
                    },
                  },
                  String(data.text || ''),
                )
              : null,
          )
        }),
      )
    }

    const ID = 'dsh-suite-agent'
    const LABEL = '智能体'
    const API = 'api/' + ID

    const S = {
      wrap: {
        padding: '20px 24px',
        fontSize: 13,
        lineHeight: 1.65,
        // 毛玻璃：半透明底层 + 背景模糊 + 细描边 + 投影
        background: 'color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 58%, transparent)',
        backdropFilter: 'blur(18px) saturate(140%)',
        WebkitBackdropFilter: 'blur(18px) saturate(140%)',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.28))',
        borderRadius: 16,
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.14)',
        margin: 12,
        maxHeight: 'calc(100vh - 24px)',
        overflow: 'auto',
      },
      title: { margin: '0 0 2px', fontSize: 18 },
      muted: { opacity: 0.62, margin: '0 0 14px' },
      tabs: { display: 'flex', gap: 4, marginBottom: 14, borderBottom: '1px solid rgba(128,128,128,0.28)' },
      tab: { padding: '6px 10px', cursor: 'pointer', border: 'none', background: 'transparent', fontSize: 13, opacity: 0.65, borderBottom: '2px solid transparent' },
      tabOn: { padding: '6px 10px', cursor: 'pointer', border: 'none', background: 'transparent', fontSize: 13, opacity: 1, borderBottom: '2px solid currentColor', fontWeight: 600 },
      card: { border: '1px solid rgba(128,128,128,0.26)', borderRadius: 8, padding: '10px 12px', marginBottom: 10 },
      row: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' },
      field: { display: 'block', width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', fontSize: 13, fontFamily: 'inherit' },
      area: { display: 'block', width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.4)', background: 'transparent', color: 'inherit', fontSize: 13, fontFamily: 'inherit', minHeight: 90, resize: 'vertical' },
      label: { display: 'block', margin: '10px 0 4px', fontSize: 12, opacity: 0.7 },
      btn: { padding: '5px 12px', borderRadius: 6, border: '1px solid rgba(128,128,128,0.45)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13 },
      primary: { padding: '5px 12px', borderRadius: 6, border: '1px solid currentColor', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13, fontWeight: 600 },
      danger: { padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(217,83,79,0.6)', background: 'transparent', color: '#d9534f', cursor: 'pointer', fontSize: 12 },
      bad: { color: '#d9534f', margin: '6px 0' },
      ok: { color: '#3a9a5b', margin: '6px 0' },
      pill: { display: 'inline-block', padding: '1px 8px', borderRadius: 10, border: '1px solid rgba(128,128,128,0.4)', fontSize: 11, opacity: 0.85 },
      pre: { margin: '6px 0 0', padding: 10, borderRadius: 6, border: '1px solid rgba(128,128,128,0.28)', overflowX: 'auto', fontSize: 11, maxHeight: 220 },
      mono: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 11, wordBreak: 'break-all', opacity: 0.8 },
      checkRow: { display: 'flex', alignItems: 'flex-start', gap: 8, padding: '4px 0' },
      grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(228px, 1fr))', gap: 10 },
      tile: { display: 'flex', flexDirection: 'column', gap: 8, border: '1px solid rgba(128,128,128,0.26)', borderRadius: 10, padding: '12px 14px', cursor: 'pointer', textAlign: 'left', background: 'transparent', color: 'inherit', font: 'inherit' },
      tileOn: { borderColor: 'currentColor' },
      avatar: { width: 40, height: 40, borderRadius: '50%', border: '1px solid rgba(128,128,128,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' },
      avatarMain: { border: '2px solid currentColor' },
      mainBadge: { padding: '0 7px', borderRadius: 9, border: '1px solid currentColor', fontSize: 10, fontWeight: 700, letterSpacing: 1 },
      clamp2: { fontSize: 12, opacity: 0.72, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' },
      back: { padding: 0, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 13, opacity: 0.8, marginBottom: 10 },
      bar: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', marginBottom: 10, border: '1px solid rgba(128,128,128,0.26)', borderRadius: 8 },
      pick: { width: 15, height: 15, margin: 0, cursor: 'pointer', accentColor: 'currentColor' },
    }

    function request(path, options) {
      const init = options || {}
      return fetch(API + '/' + path, {
        method: init.method || 'GET',
        headers: Object.assign({ accept: 'application/json' }, init.body === undefined ? {} : { 'content-type': 'application/json' }),
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }).then((res) =>
        res.json().then(
          (data) => (res.ok ? data : Promise.reject(new Error((data && data.message) || 'HTTP ' + res.status))),
          () => Promise.reject(new Error('HTTP ' + res.status)),
        ),
      )
    }

    function useSnapshot() {
      const [snap, setSnap] = React.useState({ loading: true, error: '', data: undefined })
      const reload = React.useCallback(() => {
        request('state')
          .then((data) => setSnap({ loading: false, error: '', data }))
          .catch((err) => setSnap({ loading: false, error: String((err && err.message) || err), data: undefined }))
      }, [])
      React.useEffect(() => {
        reload()
      }, [reload])
      return [snap, reload]
    }

    function PanelIcon() {
      return h(
        'svg',
        { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('circle', { cx: 12, cy: 8, r: 3.4 }),
        h('path', { d: 'M4.8 20c0-3.4 3.2-5.6 7.2-5.6s7.2 2.2 7.2 5.6' }),
        h('path', { d: 'M18.5 5.2 19.6 3l1.1 2.2 2.3 1-2.3 1.1-1.1 2.2-1.1-2.2L16.2 6.2z' }),
      )
    }

    function ToolPicker({ catalog, selected, onToggle }) {
      if (!catalog || catalog.length === 0) return h('p', { style: S.muted }, '工具目录为空')
      return h(
        'div',
        null,
        catalog.map((group) =>
          h(
            'div',
            { key: group.group, style: { marginBottom: 10 } },
            h('div', { style: { fontSize: 12, opacity: 0.7, marginBottom: 4 } }, group.group),
            group.entries.map((entry) =>
              h(
                'label',
                { key: entry.key, style: S.checkRow },
                h('input', {
                  type: 'checkbox',
                  checked: selected.indexOf(entry.key) >= 0,
                  onChange: () => onToggle(entry.key),
                  style: { marginTop: 2 },
                }),
                h(
                  'span',
                  null,
                  h('strong', null, entry.label),
                  h('span', { style: { opacity: 0.7 } }, ' · ' + entry.note),
                  h('div', { style: S.mono }, entry.key + ' → ' + entry.module),
                ),
              ),
            ),
          ),
        ),
      )
    }

    /** 把一段文本按句读切开，去掉空段。 */
    function toSentences(text) {
      return String(text || '')
        .split(/[。；;/\n]/)
        .map((line) => line.trim().replace(/^[-*·\d.、]+/, '').trim())
        .filter((line) => line !== '')
    }

    /** 职责：优先取提示词里以「负责/职责/你的角色」开头的句子，否则用第一段的前两句。 */
    function dutiesOf(preset) {
      const persona = String(preset.persona || '')
      const explicit = toSentences(persona).filter((line) => /^(你|)负责|^职责|^主要职责|^你是/.test(line))
      if (explicit.length > 0) return explicit.slice(0, 4)
      const firstBlock = persona.split(/\n\s*\n/)[0] || ''
      return toSentences(firstBlock).slice(0, 3)
    }

    /** 边界：优先用 boundaries 字段，没填就从提示词里找含「不」的句子。 */
    function boundariesOf(preset) {
      const boundaries = toSentences(preset.boundaries)
      if (boundaries.length > 0) return boundaries.slice(0, 5)
      return toSentences(preset.persona)
        .filter((line) => /不要|不能|不得|不做|不负责|禁止|不碰|不替/.test(line))
        .slice(0, 5)
    }

    function BulletList({ items, empty }) {
      if (!items || items.length === 0) return h('div', { style: S.muted }, empty || '未填写')
      return h(
        'ul',
        { style: { margin: '2px 0 0', paddingLeft: 18 } },
        items.map((item, index) => h('li', { key: String(index), style: { marginBottom: 2 } }, item)),
      )
    }

    // 只有大李（dali）是统筹；其余成员之间可以互相协作，交付统一由大李审核
    const MAIN_PRESET_ID = 'dali'
    function isMainPreset(preset) {
      return preset.id === MAIN_PRESET_ID
    }
    function roleLabel(preset) {
      return isMainPreset(preset) ? '统筹' : '成员'
    }
    // 头像：先按角色关键字给一个图形，没有匹配就用名字首字，保证每个智能体都不一样
    const AVATAR_RULES = [
      [/大李|主智能体|项目经理|lead|统筹/i, '★'],
      [/测试|qa|质量|缺陷/i, '✓'],
      [/ui|视觉|交互|美术|蓝湖/i, '◧'],
      [/策划|剧情|关卡|叙事/i, '✎'],
      [/资产|音频|视频|影音|asset/i, '♪'],
      [/three|3d|渲染|webgl/i, '◈'],
      [/unity|开发|程序|engineering|dev/i, '⌗'],
    ]
    // 工种配色：同一个角色在所有视图里用同一个色相，扫一眼就能分出是谁
    const ROLE_COLORS = {
      dali: '#8b5cf6',
      design: '#f59e0b',
      ui: '#ec4899',
      asset: '#14b8a6',
      'unity-dev': '#3b82f6',
      'three-dev': '#22c55e',
      qa: '#ef4444',
    }
    const ROLE_TINT = {
      dali: 'rgba(139,92,246,0.16)',
      design: 'rgba(245,158,11,0.16)',
      ui: 'rgba(236,72,153,0.16)',
      asset: 'rgba(20,184,166,0.16)',
      'unity-dev': 'rgba(59,130,246,0.16)',
      'three-dev': 'rgba(34,197,94,0.16)',
      qa: 'rgba(239,68,68,0.16)',
    }
    function roleColor(preset) {
      const known = ROLE_COLORS[preset && preset.id]
      if (known) return known
      // 未知角色按名字散列出一个稳定色相，保证每次打开都是同一色
      const text = String((preset && preset.id) || (preset && preset.name) || '')
      let hash = 0
      for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) % 360
      return 'hsl(' + hash + ', 62%, 52%)'
    }
    function roleTint(preset) {
      const known = ROLE_TINT[preset && preset.id]
      if (known) return known
      const text = String((preset && preset.id) || '')
      let hash = 0
      for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) % 360
      return 'hsla(' + hash + ', 62%, 52%, 0.16)'
    }

    // 头像：按工种画人物形象（纯 SVG，不依赖任何外部图片/网络地址）
    // 同一个角色永远同一张脸：人物主体 + 发型 + 右下角工种徽记
    const AVATAR_KIND = {
      dali: 'chief',
      design: 'writer',
      ui: 'designer',
      asset: 'artist',
      'unity-dev': 'dev',
      'three-dev': 'webdev',
      qa: 'tester',
    }
    const AVATAR_KINDS = ['chief', 'writer', 'designer', 'artist', 'dev', 'webdev', 'tester']
    function avatarKind(preset) {
      const known = AVATAR_KIND[preset && preset.id]
      if (known) return known
      const text = String((preset && preset.id) || '')
      let hash = 0
      for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) % 9973
      return AVATAR_KINDS[hash % AVATAR_KINDS.length]
    }
    function avatarHair(kind, color) {
      const shade = { fill: 'rgba(0, 0, 0, 0.22)' }
      if (kind === 'chief') return h('path', { d: 'M15.6 17.2 C17.6 12.6 30.4 12.6 32.4 17.2 L32.4 19.4 C29.6 15.6 18.4 15.6 15.6 19.4 Z', fill: shade.fill })
      if (kind === 'writer') return h('g', null,
        h('ellipse', { cx: 24, cy: 12.4, rx: 9.6, ry: 3.2, fill: color, opacity: 0.95 }),
        h('circle', { cx: 24, cy: 9.4, r: 1.6, fill: color, opacity: 0.95 }))
      if (kind === 'designer') return h('g', null,
        h('circle', { cx: 24, cy: 9.2, r: 3.4, fill: color, opacity: 0.95 }),
        h('path', { d: 'M15.8 17.4 C18 13.4 30 13.4 32.2 17.4 Z', fill: shade.fill }))
      if (kind === 'artist') return h('g', null,
        h('path', { d: 'M14.8 20 C14.8 12.6 33.2 12.6 33.2 20 L33.2 26 C31 22 17 22 14.8 26 Z', fill: color, opacity: 0.95 }),
        h('path', { d: 'M15 21 C15.6 28 18 31 18.6 33 L16.4 33 C15.4 29 14.8 25 14.8 21 Z', fill: color, opacity: 0.8 }))
      if (kind === 'dev') return h('path', { d: 'M15.6 17.6 C18.4 13.2 29.6 13.2 32.4 17.6 Z', fill: shade.fill })
      if (kind === 'webdev') return h('g', null,
        h('path', { d: 'M15.4 17.8 C18 13 30 13 32.6 17.8 Z', fill: shade.fill }),
        h('path', { d: 'M15.2 15.4 L32.8 15.4', stroke: color, strokeWidth: 2, strokeLinecap: 'round', opacity: 0.9 }))
      // tester：耳机
      return h('g', null,
        h('path', { d: 'M15.2 19.6 C15.2 11.6 32.8 11.6 32.8 19.6', stroke: color, strokeWidth: 2.4, fill: 'none', strokeLinecap: 'round', opacity: 0.9 }),
        h('circle', { cx: 15.4, cy: 20.4, r: 2.2, fill: color }),
        h('circle', { cx: 32.6, cy: 20.4, r: 2.2, fill: color }))
    }
    function avatarBadge(kind, color) {
      const cap = { stroke: color, strokeWidth: 1.7, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }
      let glyph = null
      if (kind === 'chief') glyph = [h('path', { key: 't', d: 'M34.2 33.6 L39.8 33.6 L37.6 38.2 L37 40 L36.4 38.2 Z', fill: color })]
      else if (kind === 'writer') glyph = [
        h('path', { key: 'p', d: 'M33.4 40.4 L39.4 34.4 L40.6 35.6 L34.6 41.6 Z', fill: color }),
        h('path', { key: 'n', d: 'M33 41.8 L33.4 40.4 L34.2 41.2 Z', fill: color }),
      ]
      else if (kind === 'designer') glyph = [
        h('circle', { key: 'c', cx: 37, cy: 37.2, r: 4.2, ...cap }),
        h('circle', { key: 'd1', cx: 35.6, cy: 35.8, r: 0.9, fill: color }),
        h('circle', { key: 'd2', cx: 38.4, cy: 36, r: 0.9, fill: color }),
      ]
      else if (kind === 'artist') glyph = [
        h('ellipse', { key: 'e', cx: 35.2, cy: 39.4, rx: 2, ry: 1.6, fill: color }),
        h('path', { key: 's', d: 'M37.2 39.2 L37.2 33.8 L40.4 35', ...cap }),
      ]
      else if (kind === 'dev') glyph = [
        h('path', { key: 'b', d: 'M37 33.8 L41.2 36.1 L41.2 40.3 L37 42.4 L32.8 40.3 L32.8 36.1 Z', ...cap }),
        h('path', { key: 'i', d: 'M37 33.8 L37 38 L41.2 36.1 M37 38 L32.8 36.1', ...cap }),
      ]
      else if (kind === 'webdev') glyph = [
        h('circle', { key: 'a', cx: 37, cy: 34.6, r: 1.6, fill: color }),
        h('circle', { key: 'b', cx: 33.4, cy: 39.6, r: 1.6, fill: color }),
        h('circle', { key: 'c', cx: 40.6, cy: 39.6, r: 1.6, fill: color }),
        h('path', { key: 'l', d: 'M37 34.6 L33.4 39.6 L40.6 39.6 Z', stroke: color, strokeWidth: 1.1, fill: 'none', opacity: 0.8 }),
      ]
      else glyph = [
        h('circle', { key: 'c', cx: 36.2, cy: 36.2, r: 3, ...cap }),
        h('path', { key: 'h', d: 'M38.4 38.4 L41.2 41.2', ...cap }),
      ]
      return h('g', null,
        h('circle', { cx: 37, cy: 37.2, r: 7.2, fill: 'var(--dsw-alias-bg-layer-1, #ffffff)', stroke: color, strokeWidth: 1.2, strokeOpacity: 0.55 }),
        glyph)
    }
    function avatarArt(preset, size) {
      const color = roleColor(preset)
      const kind = avatarKind(preset)
      const gradientId = 'av-' + String((preset && preset.id) || 'x').replace(/[^a-zA-Z0-9_-]/g, '')
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 48 48', role: 'img', 'aria-label': ((preset && preset.name) || '') + ' 的头像', style: { display: 'block', borderRadius: '50%' } },
        h('defs', null,
          h('linearGradient', { id: gradientId, x1: '0', y1: '0', x2: '1', y2: '1' },
            h('stop', { offset: '0%', stopColor: color, stopOpacity: 0.34 }),
            h('stop', { offset: '100%', stopColor: color, stopOpacity: 0.07 }))),
        h('rect', { x: 0, y: 0, width: 48, height: 48, fill: 'url(#' + gradientId + ')' }),
        h('path', { d: 'M8.4 48 C11.4 36.4 17.2 31.2 24 31.2 C30.8 31.2 36.6 36.4 39.6 48 Z', fill: color, opacity: 0.9 }),
        h('rect', { x: 21.2, y: 26.2, width: 5.6, height: 5.4, rx: 2.4, fill: color, opacity: 0.82 }),
        h('circle', { cx: 24, cy: 20.4, r: 8.4, fill: color }),
        avatarHair(kind, color),
        avatarBadge(kind, color),
      )
    }

    function avatarChar(preset) {
      const hay = (preset.name || '') + ' ' + (preset.id || '') + ' ' + (preset.description || '')
      for (const rule of AVATAR_RULES) if (rule[0].test(hay)) return rule[1]
      const first = Array.from((preset.name || preset.id || '?').trim())[0] || '?'
      return first.toUpperCase()
    }

    /** 紧凑卡片：一眼看到「是谁、干什么、有几个工具包」，点开才看详情。 */
    // 谁常跟谁对接（在团队里用，不是上下级）
    const PARTNERS = {
      'unity-dev': ['qa', 'ui', 'asset'],
      qa: ['unity-dev', 'three-dev'],
      ui: ['design', 'unity-dev'],
      design: ['ui', 'asset'],
      'three-dev': ['unity-dev', 'qa'],
      asset: ['design', 'unity-dev', 'three-dev'],
    }

    function partnerNames(preset, presets) {
      const ids = PARTNERS[preset.id] || []
      const names = []
      for (const id of ids) {
        const hit = presets.find((item) => item.id === id)
        if (hit) names.push(hit.name.replace(/（.*$/, ''))
      }
      return names
    }

    function installBadge(preset) {
      if (preset.dirExists === false || preset.packageOk === false) return { text: '文件缺失', hint: 'bundle 目录或 package.json 不完整，跑一次体检看看' }
      if (preset.patchOk === false) return { text: '待重新生成', hint: 'cordis.patch.yml 与提示词不一致' }
      if (preset.installed === true) return { text: '已安装', hint: '已装进 profile' }
      return { text: '未安装', hint: '生成好了但还没 install_bundle' }
    }

    function PresetTile({ preset, main, onOpen, checked, onToggle, partners }) {
      return h(
        'div',
        { style: Object.assign({}, S.tile, checked ? S.tileOn : null, { borderLeft: '3px solid ' + roleColor(preset) }), onClick: () => onOpen(preset) },
        h(
          'div',
          { style: Object.assign({}, S.row, { marginBottom: 0, flexWrap: 'nowrap' }) },
          h('input', {
            type: 'checkbox',
            checked: checked === true,
            title: '选中后可批量改共享范围',
            style: S.pick,
            onClick: (event) => event.stopPropagation(),
            onChange: () => onToggle(preset.id),
          }),
          h('div', { style: Object.assign({}, S.avatar, main ? S.avatarMain : null, { borderColor: roleColor(preset), background: roleTint(preset) }), title: preset.name + ' · ' + roleLabel(preset) }, avatarArt(preset, 40)),
          h(
            'div',
            { style: { minWidth: 0, flex: 1 } },
            h(
              'div',
              { style: Object.assign({}, S.row, { marginBottom: 2, gap: 6 }) },
              h('strong', { style: { fontSize: 14, color: roleColor(preset) } }, preset.name),
              h('span', { style: Object.assign({}, S.mainBadge, main ? null : { fontWeight: 500, letterSpacing: 0 }) }, roleLabel(preset)),
            ),
            h('div', { style: S.mono }, preset.id),
          ),
        ),
        preset.description ? h('div', { style: S.clamp2 }, preset.description) : null,
        h(
          'div',
          { style: Object.assign({}, S.row, { marginBottom: 0, gap: 6 }) },
          h('span', { style: S.pill }, (preset.tools || []).length + ' 个工具包'),
          h('span', { style: Object.assign({}, S.pill, { cursor: 'help' }), title: installBadge(preset).hint }, installBadge(preset).text),
          partners.length > 0 ? h('span', { style: Object.assign({}, S.pill, { border: 'none', opacity: 0.7 }) }, '常对接：' + partners.join('、')) : null,
          h('span', { style: Object.assign({}, S.pill, { border: 'none', opacity: 0.7 }) }, main ? '把控项目 · 审核交付' : '可与其他成员协作'),
        ),
      )
    }

    function PresetCard({ preset, catalog, onEdit, onRemove, onClone, busy, onClose, onMove, onChanged, canManage }) {
      const [open, setOpen] = React.useState(false)
      const [copied, setCopied] = React.useState('')
      const [versions, setVersions] = React.useState(undefined)
      const [rollbackMsg, setRollbackMsg] = React.useState('')
      const [confirmVersion, setConfirmVersion] = React.useState('')
      const [pubMsg, setPubMsg] = React.useState('')
      const [insMsg, setInsMsg] = React.useState('')
      const [installing, setInstalling] = React.useState('')
      // 安装/重新安装/卸载：走本机 Host 的安装桥（宿主 pluginManager 服务）
      const manage = (action, extra) => {
        setInsMsg((action === 'uninstall' ? '卸载中…' : action === 'reinstall' ? '重新生成并安装中…' : '安装中…'))
        setInstalling(action)
        const body = Object.assign({ ids: [preset.id] }, extra || {})
        const path = action === 'uninstall' ? 'uninstall' : 'install'
        fetch(API + '/' + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
          .then((response) => response.json())
          .then((data) => {
            setInstalling('')
            setInsMsg(String((data && data.message) || '已提交').split('\n').join(' · '))
            if (onChanged) onChanged()
          })
          .catch(() => {
            setInstalling('')
            setInsMsg('没连上本机 Host 接口')
          })
      }
      const doPublish = () => {
        setPubMsg('发布中…')
        fetch('api/dsh-suite-hub/publish', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind: 'agent', keys: [preset.id] }),
        })
          .then((response) => response.json())
          .then((data) => setPubMsg(data && data.ok === false ? '发布失败：' + (data.message || '未知原因') : '已提交到共享枢纽：' + preset.id))
          .catch(() => setPubMsg('没连上共享枢纽（hub 插件未装或未启用）'))
      }
      const loadVersions = () => {
        setRollbackMsg('')
        request('versions?id=' + encodeURIComponent(preset.id))
          .then((data) => setVersions((data && data.versions) || []))
          .catch((error) => setRollbackMsg('读不到版本：' + String((error && error.message) || error)))
      }
      const doRollback = (version) => {
        setRollbackMsg('回滚中…')
        request('rollback', { method: 'POST', body: { id: preset.id, version } })
          .then(() => { setRollbackMsg('已回滚到 ' + version + '，关掉重开详情看新内容'); setConfirmVersion(''); loadVersions() })
          .catch((error) => setRollbackMsg('回滚失败：' + String((error && error.message) || error)))
      }
      const find = (key) => {
        for (const group of catalog) {
          for (const entry of group.entries || []) if (entry.key === key) return { entry, group: group.group }
        }
        return undefined
      }
      const labelOf = (key) => (find(key) ? find(key).entry.label : key)
      const noteOf = (key) => (find(key) ? find(key).entry.note : '')
      const groupOf = (key) => (find(key) ? find(key).group : '其他')
      // 按目录分组展示能力，一眼能看出「它能干什么」
      const byGroup = new Map()
      for (const key of preset.tools || []) {
        const group = groupOf(key)
        const list = byGroup.get(group) || []
        list.push(key)
        byGroup.set(group, list)
      }
      const duties = dutiesOf(preset)
      const boundaries = boundariesOf(preset)
      const copy = (text, tag) => {
        const done = () => {
          setCopied(tag)
          setTimeout(() => setCopied(''), 1600)
        }
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(() => {})
          else done()
        } catch {
          done()
        }
      }
      const installCmd = 'plugin_manager → install_bundle，target = ' + preset.dir
      const badge = installBadge(preset)

      const main = isMainPreset(preset)
      return h(
        'div',
        { style: Object.assign({}, S.card, { borderLeft: '4px solid ' + roleColor(preset) }) },
        onClose ? h('button', { style: S.back, onClick: onClose }, '← 返回智能体列表') : null,
        h(
          'div',
          { style: Object.assign({}, S.muted, { margin: '0 0 8px' }) },
          main
            ? '统筹（大李）：把控整个项目的口径与节奏，负责给成员分派任务、并逐项审核每份交付。'
            : '团队成员：可以和其他成员直接分工协作；交付完成后由大李（dali）审核确认。',
        ),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginBottom: 4 }) },
          h('div', { style: Object.assign({}, S.avatar, S.avatarMain, { width: 34, height: 34, borderColor: roleColor(preset), background: roleTint(preset) }) }, avatarArt(preset, 34)),
          h('strong', { style: { fontSize: 15, color: roleColor(preset) } }, preset.name),
          h('span', { style: Object.assign({}, S.mainBadge, main ? null : { fontWeight: 500, letterSpacing: 0 }) }, roleLabel(preset)),
          h('span', { style: S.pill }, preset.id),
          h('span', { style: S.pill }, preset.scope === 'shared' ? '共享' : '私有'),
          h('span', { style: S.pill }, (preset.tools || []).length + ' 个工具包'),
        ),
        preset.description ? h('div', { style: { opacity: 0.78, marginBottom: 8 } }, preset.description) : null,
        h(
          'div',
          { style: Object.assign({}, S.row, { marginBottom: 6 }) },
          h('span', { style: S.pill }, badge.text),
          h('span', { style: S.pill }, preset.dirExists ? '目录在' : '目录缺'),
          h('span', { style: S.pill }, preset.packageOk ? 'package.json 正常' : 'package.json 异常'),
          h('span', { style: S.pill }, preset.patchOk ? 'patch 与提示词一致' : 'patch 需重新生成'),
          h('span', { style: S.mono }, preset.dir),
        ),

        h('div', { style: { fontSize: 12, opacity: 0.62, marginTop: 4 } }, '职责'),
        h(BulletList, { items: duties, empty: '提示词里没有明确的职责描述' }),

        h('div', { style: { fontSize: 12, opacity: 0.62, marginTop: 8 } }, '能力（工具包）'),
        byGroup.size === 0
          ? h('div', { style: S.muted }, '没有挂任何工具包')
          : h(
              'div',
              null,
              [...byGroup.entries()].map(([group, keys]) =>
                h(
                  'div',
                  { key: group, style: Object.assign({}, S.row, { marginBottom: 4 }) },
                  h('span', { style: { fontSize: 11, opacity: 0.6, minWidth: 64 } }, group),
                  keys.map((key) => h('span', { key, style: Object.assign({}, S.pill, { cursor: 'help' }), title: noteOf(key) || labelOf(key) }, labelOf(key))),
                ),
              ),
            ),

        h('div', { style: { fontSize: 12, opacity: 0.62, marginTop: 8 } }, '边界'),
        h('div', { style: { marginTop: 8, fontSize: 12, opacity: 0.75 } }, '路由触发词：' + (Array.isArray(preset.triggers) && preset.triggers.length > 0 ? preset.triggers.join(' · ') : '（未填，派活只能靠描述匹配）')),

        h(BulletList, { items: boundaries, empty: '未填写能力边界（建议写明不做什么）' }),

        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: 10, marginBottom: 0 }) },
          h('button', { style: S.primary, onClick: () => onEdit(preset) }, '编辑'),
          h('button', { style: S.btn, onClick: () => setOpen(!open) }, open ? '收起完整提示词' : '查看完整提示词'),
          canManage
            ? (preset.installed
              ? h('button', { style: S.btn, disabled: installing !== '', onClick: () => manage('reinstall', { reinstall: true }) }, installing === 'reinstall' ? '重装中…' : '重新安装')
              : h('button', { style: S.primary, disabled: installing !== '', onClick: () => manage('install') }, installing === 'install' ? '安装中…' : '安装到宿主'))
            : null,
          canManage && preset.installed
            ? h('button', { style: S.btn, disabled: installing !== '', onClick: () => manage('uninstall') }, installing === 'uninstall' ? '卸载中…' : '卸载')
            : null,
          !canManage ? h('span', { style: Object.assign({}, S.muted, { fontSize: 12 }) }, '当前宿主不让插件代管安装，用下面的安装入口（plugin_manager → install_bundle）') : null,
          h('button', { style: S.btn, onClick: () => copy(installCmd, 'install') }, copied === 'install' ? '已复制安装入口' : '复制安装入口'),
          insMsg !== '' ? h('span', { style: Object.assign({}, S.muted, { fontSize: 12, marginLeft: 4 }) }, insMsg) : null,
          onClone ? h('button', { style: S.btn, disabled: busy === 'clone', onClick: () => onClone(preset.id) }, busy === 'clone' ? '复制中…' : '复制成新预设') : null,
          onMove ? h('button', { style: S.btn, onClick: () => onMove(preset, -1) }, '↑ 上移') : null,
          onMove ? h('button', { style: S.btn, onClick: () => onMove(preset, 1) }, '↓ 下移') : null,
          h('button', { style: S.btn, onClick: doPublish }, '发布到共享枢纽'),
          pubMsg !== '' ? h('span', { style: Object.assign({}, S.muted, { fontSize: 12, marginLeft: 4 }) }, pubMsg) : null,
          h('button', { style: S.btn, onClick: loadVersions }, versions === undefined ? '版本与回滚' : '刷新版本'),
          h('button', { style: S.danger, disabled: busy === preset.id, onClick: () => onRemove(preset.id) }, busy === preset.id ? '删除中…' : '删除草稿'),
        ),
        open &&
          h(
            'div',
            null,
            h('div', { style: { fontSize: 12, opacity: 0.62, marginTop: 10 } }, '完整提示词'),
            h('pre', { style: S.pre }, preset.persona),
            preset.boundaries
              ? h('div', null,
                  h('div', { style: { fontSize: 12, opacity: 0.62, marginTop: 8 } }, '能力边界字段'),
                  h('pre', { style: S.pre }, preset.boundaries),
                )
              : null,
            versions !== undefined
              ? h(
                  'div',
                  { style: Object.assign({}, S.card, { padding: '8px 10px', marginTop: 8 }) },
                  h('div', { style: S.row },
                    h('strong', { style: { fontSize: 12 } }, '版本快照'),
                    h('span', { style: Object.assign({}, S.muted, { fontSize: 11 }) }, (versions ? versions.length : 0) + ' 份，每份是完整副本'),
                  ),
                  rollbackMsg !== '' ? h('div', { style: rollbackMsg.indexOf('已回滚') === 0 ? S.ok : S.bad }, rollbackMsg) : null,
                  (versions || []).length === 0 ? h('div', { style: S.muted }, '还没有快照；下次保存会自动留一份。') : null,
                  (versions || []).map((item, index) =>
                    h('div', { key: String(index), style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginTop: 5 } },
                      h('span', { style: Object.assign({}, S.pill, { fontSize: 10 }) }, item.reason),
                      h('span', { style: { fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 11 } }, item.version),
                      h('span', { style: S.muted }, '提示词 ' + item.personaLength + ' 字 · ' + item.tools.length + ' 个包'),
                      confirmVersion === item.version
                        ? h('button', { style: Object.assign({}, S.btn, { marginLeft: 'auto', borderColor: '#c0392b', color: '#c0392b' }), onClick: () => doRollback(item.version) }, '确认回滚')
                        : h('button', { style: Object.assign({}, S.btn, { marginLeft: 'auto' }), onClick: () => setConfirmVersion(item.version) }, '回滚到此版'),
                      confirmVersion === item.version ? h('button', { style: S.btn, onClick: () => setConfirmVersion('') }, '取消') : null,
                    ),
                  ),
                )
              : null,
            h('div', { style: { fontSize: 12, opacity: 0.62, marginTop: 8 } }, '安装入口'),
            h('div', { style: S.mono }, installCmd),
          ),
      )
    }

    const ACTION_LABEL = { create: '新建', update: '更新', remove: '删除', clone: '复制', import: '导入', scope: '改范围' }

    function HistoryTab() {
      const [state, setState] = React.useState({ loading: true, data: undefined, error: '' })
      const load = () => {
        setState({ loading: true, data: undefined, error: '' })
        request('history?limit=100')
          .then((data) => setState({ loading: false, data, error: '' }))
          .catch((err) => setState({ loading: false, data: undefined, error: String((err && err.message) || err) }))
      }
      React.useEffect(load, [])
      const data = state.data
      const events = (data && data.events) || []
      return h(
        'div',
        null,
        h(
          'div',
          { style: S.bar },
          h('strong', null, '变更历史'),
          h('span', { style: Object.assign({}, S.pill, { border: 'none', opacity: 0.75 }) }, events.length + ' 条'),
          h('button', { style: S.btn, onClick: load }, '刷新'),
        ),
        h('p', { style: S.muted }, '只增不改的追加流水：谁在什么时候新建／改名／改了工具包／删掉了哪个预设。文件：' + String((data && data.path) || '…')),
        state.loading ? h('p', { style: S.muted }, '读取中…') : null,
        state.error !== '' ? h('p', { style: S.bad }, '读不到历史：' + state.error) : null,
        events.length === 0 && !state.loading && !state.error ? h('p', { style: S.muted }, '还没有变更记录。') : null,
        events.map((event, index) =>
          h(
            'div',
            { key: String(index), style: Object.assign({}, S.card, { padding: '8px 10px', marginBottom: 6 }) },
            h(
              'div',
              { style: S.row },
              h('span', { style: Object.assign({}, S.pill, { fontSize: 11 }) }, ACTION_LABEL[event.action] || event.action),
              h('strong', { style: { fontSize: 13 } }, event.id),
              event.name ? h('span', { style: { fontSize: 12, opacity: 0.75 } }, event.name) : null,
              h('span', { style: Object.assign({}, S.muted, { marginLeft: 'auto', fontSize: 11 }) }, String(event.at || '').replace('T', ' ').slice(0, 19)),
            ),
            event.tools && event.tools.length > 0
              ? h('div', { style: { fontSize: 11, opacity: 0.7, marginTop: 4 } }, '工具包：' + event.tools.join('、'))
              : null,
            event.note ? h('div', { style: { fontSize: 11, opacity: 0.7, marginTop: 2 } }, event.note) : null,
          ),
        ),
      )
    }

    function MatrixTab({ snap, catalog }) {
      const presets = (snap.data && snap.data.presets) || []
      if (snap.loading) return h('p', { style: S.muted }, '读取中…')
      if (snap.error) return h('p', { style: S.bad }, 'Host 状态不可用：' + snap.error)
      if (presets.length === 0) return h('p', { style: S.muted }, '还没有预设，先建一个再看矩阵。')
      const sorted = presets.slice().sort((a, b) => (a.order || 0) - (b.order || 0))
      const rows = []
      for (const group of catalog) {
        for (const entry of group.entries || []) rows.push({ entry, group: group.group })
      }
      const owners = (key) => sorted.filter((preset) => (preset.tools || []).indexOf(key) >= 0)
      const [hidden, setHidden] = React.useState([])
      const unused = rows.filter((row) => owners(row.entry.key).length === 0)
      const single = rows.filter((row) => owners(row.entry.key).length === 1)
      return h(
        'div',
        null,
        h('p', { style: S.muted }, '工具包 × 智能体：绿点是具备该能力，空着说明这个包没分给任何人。竖着看是「谁有什么」，横着看是「这个包给了几个人」。'),
        h('div', { style: Object.assign({}, S.row, { marginBottom: 8, gap: 6 }) },
          h('span', { style: S.pill }, sorted.length + ' 个角色'),
          h('span', { style: S.pill }, rows.length + ' 个工具包'),
          h('span', { style: S.muted, fontSize: 12 }, '没有被使用的包 ' + unused.length + ' 个 · 只给一个人用的 ' + single.length + ' 个'),
        ),
        h('div', { style: Object.assign({}, S.row, { marginBottom: 6, gap: 6 }) },
          catalog.map((group) => {
            const off = hidden.indexOf(group.group) >= 0
            return h('button', {
              key: group.group,
              style: Object.assign({}, S.btn, { fontSize: 11, opacity: off ? 0.5 : 1 }),
              onClick: () => setHidden(off ? hidden.filter((one) => one !== group.group) : hidden.concat([group.group])),
            }, (off ? '▸ ' : '▾ ') + group.group)
          }),
        ),
        h(
          'div',
          { style: { overflowX: 'auto', border: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.28))', borderRadius: 10, background: 'var(--dsw-alias-bg-layer-1, transparent)' } },
          h(
            'table',
            { style: { borderCollapse: 'collapse', fontSize: 12, minWidth: 480 } },
            h('thead', null,
              h('tr', null,
                h('th', { style: { textAlign: 'left', padding: '6px 10px', borderBottom: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.28))', fontWeight: 600, whiteSpace: 'nowrap', color: 'var(--dsw-alias-label-secondary, inherit)' } }, '工具包'),
                sorted.map((preset) =>
                  h('th', { key: preset.id, title: preset.name + '（' + preset.id + '）', style: { color: roleColor(preset), borderTop: '3px solid ' + roleColor(preset), padding: '6px 8px', borderBottom: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.28))', whiteSpace: 'nowrap', paddingLeft: 10, paddingRight: 10 } },
                    (isMainPreset(preset) ? '★ ' : '') + preset.name,
                  ),
                ),
              ),
            ),
            h('tbody', null,
              [...new Set(rows.map((row) => row.group))]
                .filter((group) => hidden.indexOf(group) < 0)
                .map((group) => [
                  h('tr', { key: 'g-' + group },
                    h('td', { colSpan: sorted.length + 1, style: { padding: '4px 10px', fontSize: 11, fontWeight: 600, background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.12))', color: 'var(--dsw-alias-label-secondary, inherit)', borderBottom: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.28))' } }, group),
                  ),
                  ...rows.filter((row) => row.group === group).map((row, rowIndex) =>
                    h('tr', { key: row.entry.key, style: { background: rowIndex % 2 === 1 ? 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.07))' : 'transparent' } },
                      h('td', { title: row.entry.note || '', style: { padding: '5px 10px', borderBottom: '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.16))', whiteSpace: 'nowrap', color: 'var(--dsw-alias-label-primary, inherit)' } },
                        row.entry.label,
                      ),
                      sorted.map((preset) => {
                        const has = (preset.tools || []).indexOf(row.entry.key) >= 0
                        return h('td', { key: preset.id, style: { textAlign: 'center', borderBottom: '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.16))', color: has ? roleColor(preset) : 'var(--dsw-alias-label-tertiary, rgba(127,127,127,0.5))', fontWeight: has ? 700 : 400, fontSize: has ? 13 : 12 } }, has ? '●' : '·')
                      }),
                    ),
                  ),
                ]),
            ),
          ),
        ),
        unused.length > 0
          ? h('div', { style: Object.assign({}, S.muted, { fontSize: 12, marginTop: 8 }) }, '没分配给任何人的包：' + unused.map((row) => row.entry.label).join('、') + '（可能是确实不用，也可能漏了）')
          : null,
      )
    }

    function ListTab({ snap, reload, catalog, onEdit }) {
      // 宿主是否允许本插件代管安装（Host 端 pluginManager 服务是否可达）
      const [canManage, setCanManage] = React.useState(false)
      const [runtime, setRuntime] = React.useState(undefined)
      React.useEffect(() => {
        let alive = true
        fetch(API + '/runtime', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
          .then((response) => response.json())
          .then((data) => {
            if (alive) {
              setCanManage(Boolean(data && data.canManage))
              setRuntime(data)
            }
          })
          .catch(() => {
            if (alive) setCanManage(false)
          })
        return () => {
          alive = false
        }
      }, [snap.updatedAt])
      const [busy, setBusy] = React.useState('')
      const [error, setError] = React.useState('')
      const [note, setNote] = React.useState('')
      const [opened, setOpened] = React.useState('')
      const [picked, setPicked] = React.useState([])
      const [query, setQuery] = React.useState('')
      const [scopeFilter, setScopeFilter] = React.useState('all')
      const [sortBy, setSortBy] = React.useState('order')
      const [routeText, setRouteText] = React.useState('')
      const [routeHits, setRouteHits] = React.useState([])
      const runRoute = () => {
        const text = routeText.trim()
        if (text === '') { setRouteHits([]); return }
        request('route?text=' + encodeURIComponent(text), { method: 'POST', body: {} })
          .then((data) => setRouteHits((data && data.hits) || []))
          .catch(() => setRouteHits([]))
      }
      const [diag, setDiag] = React.useState(undefined)
      const [view, setView] = React.useState('tree')
      const [dump, setDump] = React.useState('')
      const [paste, setPaste] = React.useState('')
      const [importMsg, setImportMsg] = React.useState('')
      const [confirmRemove, setConfirmRemove] = React.useState(false)
      const presets = (snap.data && snap.data.presets) || []
      const remove = (id) => {
        setBusy(id)
        setError('')
        request('remove', { method: 'POST', body: { id } })
          .then(() => reload())
          .catch((err) => setError(String((err && err.message) || err)))
          .then(() => setBusy(''))
      }
      const removeBatch = () => {
        setBusy('removeMany')
        setError('')
        setNote('')
        request('removeMany', { method: 'POST', body: { ids: picked } })
          .then((data) => {
            const done = (data && data.removed ? data.removed.length : 0)
            const failed = (data && data.failed ? data.failed : []).map((item) => item.id).join('、')
            setNote('已删除 ' + done + ' 个' + (failed === '' ? '' : '；失败：' + failed))
            setPicked([])
            setConfirmRemove(false)
            reload()
          })
          .catch((err) => setError(String((err && err.message) || err)))
          .then(() => setBusy(''))
      }
      const cloneOne = (id) => {
        setBusy('clone')
        setError('')
        setNote('')
        request('clone', { method: 'POST', body: { from: id } })
          .then((data) => {
            const made = data && data.preset ? data.preset.id : ''
            setNote('已复制为 ' + made + '（未安装，去「预设」里点开它看安装入口）')
            reload()
          })
          .catch((err) => setError(String((err && err.message) || err)))
          .then(() => setBusy(''))
      }
      const toggle = (id) => {
        setNote('')
        setPicked((list) => (list.indexOf(id) >= 0 ? list.filter((item) => item !== id) : list.concat([id])))
      }
      const setScope = (scope, all) => {
        setBusy('scope')
        setError('')
        setNote('')
        request('scope', { method: 'POST', body: all ? { all: true, scope } : { ids: picked, scope } })
          .then((data) => {
            const done = (data && data.updated ? data.updated.length : 0)
            setNote('已把 ' + done + ' 个智能体设为「' + (scope === 'shared' ? '共享' : '私有') + '」')
            setPicked([])
            reload()
          })
          .catch((err) => setError(String((err && err.message) || err)))
          .then(() => setBusy(''))
      }
      if (snap.loading) return h('p', { style: S.muted }, '读取中…')
      if (snap.error) return h('p', { style: S.bad }, 'Host 状态不可用：' + snap.error)
      if (presets.length === 0) return h('p', { style: S.muted }, '还没有预设。切到「新建」写一个角色，或在对话里用 suite_agent_design → suite_agent_create。')
      const shared = presets.filter((preset) => preset.scope === 'shared').length
      const ordered = presets.slice().sort((a, b) => Number(isMainPreset(b)) - Number(isMainPreset(a)))
      const doExportPicked = () => {
        setError('')
        setNote('')
        request('export', { method: 'POST', body: { ids: picked } })
          .then((data) => setDump(JSON.stringify(data, null, 2)))
          .catch((err) => setError(String((err && err.message) || err)))
      }
      const moveOne = (preset, dir) => {
        const ordered = shown.map((item) => item.id)
        const at = ordered.indexOf(preset.id)
        if (at < 0) return
        const to = at + dir
        if (to < 0 || to >= ordered.length) return
        ordered.splice(at, 1)
        ordered.splice(to, 0, preset.id)
        setError('')
        request('reorder', { method: 'POST', body: { ids: ordered } })
          .then(() => reload())
          .catch((err) => setError(String((err && err.message) || err)))
      }
      const selected = presets.find((preset) => preset.id === opened)
      if (selected !== undefined) {
        return h(
          'div',
          null,
          error && h('p', { style: S.bad }, error),
          h(PresetCard, {
            key: selected.id + '@' + selected.updatedAt,
            preset: selected,
            catalog,
            onEdit,
            onRemove: remove,
            onClone: cloneOne,
            busy,
            onClose: () => setOpened(''),
            onChanged: reload,
            canManage,
            onMove: moveOne,
          }),
        )
      }
      const q = query.trim().toLowerCase()
      const filtered = presets.filter((preset) => {
        if (scopeFilter !== 'all' && (preset.scope || 'private') !== scopeFilter) return false
        if (q === '') return true
        const hay = (preset.name || '') + ' ' + (preset.id || '') + ' ' + (preset.description || '') + ' ' + (preset.tools || []).join(' ')
        return hay.toLowerCase().indexOf(q) >= 0
      })
      const shown = filtered.slice().sort((a, b) => {
        const mainDiff = Number(isMainPreset(b)) - Number(isMainPreset(a))
        if (mainDiff !== 0) return mainDiff
        if (sortBy === 'name') return String(a.name).localeCompare(String(b.name), 'zh-Hans-CN')
        return (a.order || 0) - (b.order || 0)
      })
      const allPicked = picked.length > 0 && picked.length === presets.length
      const doExport = (withHistory) => {
        setError('')
        setNote('')
        request('export', { method: 'POST', body: withHistory === true ? { withHistory: true } : {} })
          .then((data) => setDump(JSON.stringify(data, null, 2)))
          .catch((err) => setError(String((err && err.message) || err)))
      }
      const doImport = (dryRun) => {
        setError('')
        setNote('')
        setImportMsg('')
        request('import', { method: 'POST', body: { payload: paste, dryRun } })
          .then((data) => {
            if (dryRun) {
              const planned = data && data.planned ? data.planned : []
              setImportMsg('预检：将写入 ' + planned.length + ' 个（' + planned.map((item) => item.id + '/' + item.action).join('、') + '）')
            } else {
              const ids = data && data.imported ? data.imported : []
              const all = (data && data.presets) || []
              const where = ids.map((id) => {
                const found = all.find((item) => item.id === id)
                return id + (found && found.dir ? ' → ' + found.dir : '（目录未知）')
              })
              setImportMsg('已导入 ' + ids.length + ' 个：\n' + where.join('\n') + (where.length > 0 ? '\n装完记得去「预设」里看安装入口' : ''))
              setPaste('')
              reload()
            }
          })
          .catch((err) => setImportMsg('❌ ' + String((err && err.message) || err)))
      }
      const runCheck = () => {
        setError('')
        setNote('')
        request('diagnose')
          .then((data) => setDiag(data))
          .catch((err) => setError(String((err && err.message) || err)))
      }
      return h(
        'div',
        null,
        h('p', { style: S.muted }, '大李（dali）统筹整个项目并审核交付；其余成员之间可以直接分工协作。共 ' + presets.length + ' 位（共享 ' + shared + ' / 私有 ' + (presets.length - shared) + '）。点卡片看详情，勾选卡片左上角可批量改共享范围。'),
        runtime !== undefined && Array.isArray(runtime.installed)
          ? h('p', { style: Object.assign({}, S.muted, { marginTop: -4 }) }, '宿主 profile 里已安装 ' + runtime.installed.length + ' 个预设' + (runtime.installed.length > 0 ? '；当前会话用哪个，宿主没有暴露给插件（在宿主侧预设置里切换）' : ''))
          : null,
        error && h('p', { style: S.bad }, error),
        note && h('p', { style: S.ok }, note),
        h(
          'div',
          { style: Object.assign({}, S.bar, { gap: 6 }) },
          h('input', {
            style: Object.assign({}, S.field, { width: 180, flex: '0 1 180px' }),
            placeholder: '搜索名称 / id / 工具包',
            value: query,
            onChange: (event) => setQuery(event.target.value),
          }),
          h(
            'select',
            { style: Object.assign({}, S.field, { width: 108 }), value: scopeFilter, onChange: (event) => setScopeFilter(event.target.value) },
            h('option', { value: 'all' }, '全部范围'),
            h('option', { value: 'shared' }, '只看共享'),
            h('option', { value: 'private' }, '只看私有'),
          ),
          h(
            'select',
            { style: Object.assign({}, S.field, { width: 108 }), value: sortBy, onChange: (event) => setSortBy(event.target.value) },
            h('option', { value: 'order' }, '按顺序'),
            h('option', { value: 'name' }, '按名称'),
          ),
          h('button', { style: view === 'tree' ? S.primary : S.btn, onClick: () => setView('tree') }, '层级'),
          h('button', { style: view === 'flat' ? S.primary : S.btn, onClick: () => setView('flat') }, '平铺'),
          h('button', { style: S.btn, onClick: runCheck }, '体检'),
          h('button', { style: S.btn, onClick: () => doExport(false) }, '导出全部'),
          h('button', { style: S.btn, onClick: () => doExport(true) }, '导出全部（含版本）'),
          h('button', { style: Object.assign({}, S.btn, picked.length === 0 ? { opacity: 0.5 } : {}), disabled: picked.length === 0, onClick: doExportPicked }, '导出选中' + (picked.length > 0 ? '（' + picked.length + '）' : '')),
          h('button', { style: S.btn, onClick: () => setPaste(paste === '' ? '{\n  "presets": []\n}' : '') }, '导入'),
          h('span', { style: S.muted }, '匹配 ' + shown.length + ' / ' + presets.length),
        ),
        h(
          'div',
          { style: Object.assign({}, S.bar, { gap: 6 }) },
          h('span', { style: S.muted }, '派活建议'),
          h('input', {
            style: Object.assign({}, S.field, { width: 260, flex: '0 1 260px' }),
            placeholder: '一句话：这块 UI 按蓝湖还原',
            value: routeText,
            onChange: (event) => setRouteText(event.target.value),
          }),
          h('button', { style: S.btn, onClick: runRoute }, '看该派给谁'),
          routeHits.length > 0
            ? h('span', { style: S.muted }, routeHits.map((hit, index) => String(index + 1) + '. ' + hit.name + '（' + hit.score + '）').join('  ·  '))
            : null,
        ),
        diag &&
          h(
            'div',
            { style: Object.assign({}, S.card, { marginBottom: 10 }) },
            h('div', { style: Object.assign({}, S.row, { marginBottom: 4 }) },
              h('strong', null, diag.count === 0 ? '体检通过' : '体检发现 ' + diag.count + ' 个问题'),
              h('span', { style: S.pill }, '已装 ' + (diag.installed || []).length),
              h('span', { style: S.mono }, diag.profile || ''),
            ),
            diag.count === 0
              ? h('div', { style: S.muted }, '状态文件、bundle 目录与 profile 安装列表一致。')
              : diag.issues.map((issue, index) =>
                  h('div', { key: String(index), style: { fontSize: 12, margin: '2px 0' } },
                    (issue.level === 'error' ? '⛔ ' : '⚠️ ') + '[' + issue.id + '] ' + issue.message,
                  ),
                ),
          ),
        h(
          'div',
          { style: S.bar },
          h(
            'label',
            { style: Object.assign({}, S.row, { marginBottom: 0, gap: 6, cursor: 'pointer' }) },
            h('input', {
              type: 'checkbox',
              style: S.pick,
              checked: allPicked,
              onChange: () => setPicked(allPicked ? [] : presets.map((preset) => preset.id)),
            }),
            h('span', { style: { fontSize: 12 } }, '全选'),
          ),
          h('span', { style: Object.assign({}, S.pill, { border: 'none', opacity: 0.75 }) }, '已选 ' + picked.length + ' 个'),
          h('button', { style: S.primary, disabled: picked.length === 0 || busy === 'scope', onClick: () => setScope('shared', false) }, '批量设为共享'),
          h('button', { style: S.btn, disabled: picked.length === 0 || busy === 'scope', onClick: () => setScope('private', false) }, '批量设为私有'),
          h('button', { style: S.btn, disabled: busy === 'scope', onClick: () => setScope('shared', true) }, '全部设为共享'),
          h('button', { style: S.btn, disabled: busy === 'scope', onClick: () => setScope('private', true) }, '全部设为私有'),
          picked.length > 0
            ? confirmRemove
              ? h('button', { style: Object.assign({}, S.btn, { borderColor: '#c0392b', color: '#c0392b' }), disabled: busy === 'removeMany', onClick: removeBatch }, '确认删除 ' + picked.length + ' 个')
              : h('button', { style: S.btn, disabled: busy === 'removeMany', onClick: () => setConfirmRemove(true) }, '批量删除')
            : null,
          confirmRemove ? h('button', { style: S.btn, onClick: () => setConfirmRemove(false) }, '取消删除') : null,
          picked.length > 0 ? h('button', { style: S.btn, onClick: () => setPicked([]) }, '清空选择') : null,
        ),
        dump !== ''
          ? h(
              'div',
              { style: Object.assign({}, S.card, { marginBottom: 10 }) },
              h('div', { style: Object.assign({}, S.row, { marginBottom: 4 }) },
                h('strong', null, '导出结果'),
                h('button', { style: S.btn, onClick: () => { try { if (navigator.clipboard) navigator.clipboard.writeText(dump) } catch {} setNote('已复制导出 JSON') } }, '复制'),
                h('button', { style: S.btn, onClick: () => setDump('') }, '关闭'),
              ),
              h('textarea', { style: Object.assign({}, S.area, { minHeight: 140, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 11 }), readOnly: true, value: dump }),
            )
          : null,
        paste !== ''
          ? h(
              'div',
              { style: Object.assign({}, S.card, { marginBottom: 10 }) },
              h('strong', null, '导入预设'),
              h('div', { style: S.muted }, '粘贴导出的 JSON（对象 / 数组 / {presets:[...]} 都行）。先预检，再导入；重名默认拒绝。'),
              h('textarea', { style: Object.assign({}, S.area, { minHeight: 120, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 11 }), value: paste, onChange: (event) => setPaste(event.target.value) }),
              h('div', { style: Object.assign({}, S.row, { marginTop: 8, marginBottom: 0 }) },
                h('button', { style: S.primary, onClick: () => doImport(true) }, '预检'),
                h('button', { style: S.btn, onClick: () => doImport(false) }, '导入'),
                h('button', { style: S.btn, onClick: () => { setPaste(''); setImportMsg('') } }, '取消'),
              ),
              importMsg !== '' ? h('div', { style: importMsg.indexOf('❌') === 0 ? S.bad : S.ok }, importMsg) : '',
            )
          : null,
        view === 'tree'
          ? h(
              'div',
              null,
              h('div', { style: { fontSize: 12, opacity: 0.62, margin: '4px 0 6px' } }, '统筹 · 审核交付'),
              h(
                'div',
                { style: S.grid },
                shown.filter((preset) => isMainPreset(preset)).map((preset) =>
                  h(PresetTile, {
                    key: preset.id + '@' + preset.updatedAt,
                    preset,
                    main: true,
                    partners: partnerNames(preset, presets),
                    checked: picked.indexOf(preset.id) >= 0,
                    onToggle: toggle,
                    onOpen: (item) => setOpened(item.id),
                  }),
                ),
              ),
              h('div', { style: { fontSize: 12, opacity: 0.62, margin: '14px 0 6px' } }, '成员 · 可直接互相协作（' + shown.filter((preset) => !isMainPreset(preset)).length + ' 位）'),
              h(
                'div',
                { style: S.grid },
                shown.filter((preset) => !isMainPreset(preset)).map((preset) =>
                  h(PresetTile, {
                    key: preset.id + '@' + preset.updatedAt,
                    preset,
                    main: false,
                    partners: partnerNames(preset, presets),
                    checked: picked.indexOf(preset.id) >= 0,
                    onToggle: toggle,
                    onOpen: (item) => setOpened(item.id),
                  }),
                ),
              ),
            )
          : h(
              'div',
              { style: S.grid },
              shown.map((preset) =>
                h(PresetTile, {
                  key: preset.id + '@' + preset.updatedAt,
                  preset,
                  main: isMainPreset(preset),
                  partners: partnerNames(preset, presets),
                  checked: picked.indexOf(preset.id) >= 0,
                  onToggle: toggle,
                  onOpen: (item) => setOpened(item.id),
                }),
              ),
            ),
      )
    }

    function NewTab({ catalog, reload, initial, onDone }) {
      const editing = initial !== undefined && initial !== null
      const [form, setForm] = React.useState(
        editing
          ? {
              id: initial.id,
              name: initial.name || '',
              description: initial.description || '',
              persona: initial.persona || '',
              boundaries: initial.boundaries || '',
              triggers: Array.isArray(initial.triggers) ? initial.triggers.join('、') : '',
              order: initial.order === undefined ? 900 : initial.order,
            }
          : { id: '', name: '', description: '', persona: '', boundaries: '', triggers: '', order: 900 },
      )
      const [tools, setTools] = React.useState(editing && Array.isArray(initial.tools) ? initial.tools.slice() : [])
      const [result, setResult] = React.useState(undefined)
      const [busy, setBusy] = React.useState(false)
      const [preview, setPreview] = React.useState('')
      const [tpl, setTpl] = React.useState([])
      React.useEffect(() => {
        request('templates', { method: 'POST', body: {} })
          .then((data) => setTpl((data && data.templates) || []))
          .catch(() => setTpl([]))
      }, [])
      const useTemplate = (item) => {
        const preset = item.preset || {}
        setForm(
          Object.assign({}, form, {
            name: preset.name || form.name,
            description: preset.description || form.description,
            persona: preset.persona || form.persona,
            boundaries: preset.boundaries || form.boundaries,
          }),
        )
        if (Array.isArray(preset.tools)) setTools(preset.tools.slice())
      }
      const doPreview = () => {
        setBusy(true)
        setPreview('')
        request('preview', { method: 'POST', body: payload() })
          .then((data) => setPreview((data && data.packageJson ? '--- package.json ---\n' + data.packageJson + '\n--- cordis.patch.yml ---\n' + data.patch : '没有生成内容（先补全 id / 名称 / 提示词）')))
          .catch((err) => setPreview('预览失败：' + String((err && err.message) || err)))
          .then(() => setBusy(false))
      }
      const set = (key) => (event) => setForm(Object.assign({}, form, { [key]: event.target.value }))
      const parseTriggers = (value) => String(value || '').split(/[,，、;；\n]+/).map((word) => word.trim()).filter((word) => word !== '')
      const payload = () => Object.assign({}, form, { order: Number(form.order) || 900, tools, triggers: parseTriggers(form.triggers) })

      const doDesign = () => {
        setBusy(true)
        setResult(undefined)
        request('design', { method: 'POST', body: payload() })
          .then((data) => setResult({ kind: 'design', data }))
          .catch((err) => setResult({ kind: 'error', message: String((err && err.message) || err) }))
          .then(() => setBusy(false))
      }
      const doCreate = () => {
        setBusy(true)
        setResult(undefined)
        request(editing ? 'update' : 'create', { method: 'POST', body: payload() })
          .then((data) => {
            setResult({ kind: 'created', data })
            reload()
            if (editing && onDone) onDone()
          })
          .catch((err) => setResult({ kind: 'error', message: String((err && err.message) || err) }))
          .then(() => setBusy(false))
      }
      const [live, setLive] = React.useState(undefined)
      const [conflicts, setConflicts] = React.useState([])
      React.useEffect(() => {
        let alive = true
        if (tools.length === 0) {
          setConflicts([])
          return () => { alive = false }
        }
        const timer = setTimeout(() => {
          request('conflicts', { method: 'POST', body: { tools } })
            .then((data) => { if (alive) setConflicts((data && data.conflicts) || []) })
            .catch(() => { if (alive) setConflicts([]) })
        }, 400)
        return () => { alive = false; clearTimeout(timer) }
      }, [tools.join(',')])
      React.useEffect(() => {
        let alive = true
        const timer = setTimeout(() => {
          request('design', { method: 'POST', body: payload() })
            .then((data) => { if (alive) setLive(data) })
            .catch(() => { if (alive) setLive(undefined) })
        }, 600)
        return () => { alive = false; clearTimeout(timer) }
      }, [form.id, form.name, form.persona, form.boundaries, form.triggers, form.order, tools.join(',')])
      const toggle = (key) => setTools(tools.indexOf(key) >= 0 ? tools.filter((item) => item !== key) : tools.concat([key]))

      return h(
        'div',
        null,
        editing
          ? h('p', { style: { margin: '0 0 8px', fontSize: 12, opacity: 0.7 } }, '正在编辑「' + initial.name + '」（id ' + initial.id + '）：id 不可改，未填的字段沿用原值。')
          : null,
        tpl.length > 0 && !editing
          ? h(
              'div',
              { style: Object.assign({}, S.card, { marginBottom: 10 }) },
              h('div', { style: { fontSize: 12, opacity: 0.75, marginBottom: 6 } }, '从模板开始（会填好名称、提示词、边界与工具包，再按需改）'),
              h(
                'div',
                { style: Object.assign({}, S.row, { gap: 6, flexWrap: 'wrap' }) },
                tpl.map((item) =>
                  h('button', { key: item.key, style: S.btn, title: item.note, onClick: () => useTemplate(item) }, item.label),
                ),
              ),
            )
          : null,
        h('label', { style: S.label }, '预设 id（小写字母、数字、连字符）'),
        h('input', {
          style: Object.assign({}, S.field, editing ? { opacity: 0.65 } : {}),
          value: form.id,
          placeholder: 'review',
          disabled: editing,
          onChange: set('id'),
        }),
        h('label', { style: S.label }, '角色名'),
        h('input', { style: S.field, value: form.name, placeholder: '评审官', onChange: set('name') }),
        h('label', { style: S.label }, '一句话说明'),
        h('input', { style: S.field, value: form.description, placeholder: '只读代码评审，指出风险与遗漏', onChange: set('description') }),
        h('label', { style: S.label }, '系统提示词（你是谁、负责什么、不负责什么）'),
        h('textarea', { style: S.area, value: form.persona, placeholder: '你是一个只做代码评审的助手……', onChange: set('persona') }),
        h('label', { style: S.label }, '能力边界'),
        h('textarea', { style: Object.assign({}, S.area, { minHeight: 56 }), value: form.boundaries, placeholder: '不写文件、不执行命令、不碰工作区外的路径', onChange: set('boundaries') }),
        h('label', { style: S.label }, '路由触发词（逗号分隔；命中这些话时优先派给这个角色）'),
        h('input', { style: S.field, value: form.triggers, placeholder: '蓝湖、切图、UI 表、界面还原', onChange: set('triggers') }),
        h('label', { style: S.label }, '排序（小的排前面）'),
        h('input', { style: Object.assign({}, S.field, { width: 120 }), value: form.order, onChange: set('order') }),
        h('label', { style: S.label }, '工具包（勾选后会写进预设的 plugins 列表）'),
        live !== undefined && live.lint !== undefined && live.lint.length > 0
          ? h(
              'div',
              { style: Object.assign({}, S.card, { padding: '8px 10px', marginTop: 8 }) },
              h('strong', { style: { fontSize: 12 } }, '体检：' + live.lint.filter((item) => item.level === 'error').length + ' 必须修 / ' + live.lint.filter((item) => item.level === 'warn').length + ' 建议修'),
              live.lint.map((item, index) =>
                h('div', { key: String(index), style: { fontSize: 12, marginTop: 5 } },
                  (item.level === 'error' ? '⛔ ' : item.level === 'warn' ? '⚠️ ' : 'ℹ️ ') + item.message,
                  item.hint ? h('div', { style: Object.assign({}, S.muted, { fontSize: 11, marginLeft: 18 }) }, '→ ' + item.hint) : null,
                ),
              ),
            )
          : null,
        live !== undefined
          ? live.ready
            ? h('div', { style: Object.assign({}, S.muted, { fontSize: 12 }) }, '✅ 现在就能创建' + (live.warnings && live.warnings.length > 0 ? '（' + live.warnings.length + ' 条提醒，见下方校验结果）' : ''))
            : h('div', { style: Object.assign({}, S.bad, { fontSize: 12 }) }, '还差 ' + ((live.issues && live.issues.length) || 0) + ' 项：' + ((live.issues || []).map((issue) => issue.field).join('、') || '填写 id / 名称 / 提示词'))
          : null,
        h(ToolPicker, { catalog, selected: tools, onToggle: toggle }),
        h('div', { style: Object.assign({}, S.row, { marginTop: 8 }) },
          h('button', { style: S.btn, disabled: busy, onClick: doPreview }, '预览将生成的文件'),
          h('span', { style: S.muted, fontSize: 12 }, '不写盘，只看 patch 长什么样'),
        ),
        preview !== ''
          ? h('pre', { style: { marginTop: 6, maxHeight: 220, overflow: 'auto', fontSize: 11, lineHeight: 1.45, padding: 8, borderRadius: 8, background: 'rgba(127,127,127,0.10)' } }, preview)
          : null,
        conflicts.length > 0
          ? h(
              'div',
              { style: Object.assign({}, S.card, { padding: '8px 10px', marginTop: 8, background: 'rgba(214,150,32,0.10)' }) },
              h('strong', { style: { fontSize: 12 } }, '⚠️ 能力与已有预设重叠'),
              conflicts.map((item, index) =>
                h('div', { key: String(index), style: { fontSize: 11, marginTop: 3, opacity: 0.85 } },
                  item.id + '（' + item.name + '）重叠 ' + item.overlap + '%：' + item.sharedTools.join('、'),
                ),
              ),
              h('div', { style: Object.assign({}, S.muted, { fontSize: 11 }) }, '重叠高说明两个角色做的事接近，考虑合并，或在提示词里写清各自负责哪一段。'),
            )
          : null,
        h(
          'div',
          { style: Object.assign({}, S.row, { marginTop: 12 }) },
          h('button', { style: S.primary, disabled: busy, onClick: doDesign }, busy ? '…' : '校验'),
          h('button', { style: S.primary, disabled: busy, onClick: doCreate }, editing ? '保存修改' : '生成 bundle'),
          editing && onDone ? h('button', { style: S.tab, onClick: onDone }, '取消编辑') : null,
        ),
        result && result.kind === 'error' && h('p', { style: S.bad }, '❌ ' + result.message),
        result && result.kind === 'design' && result.data && h(
          'div',
          { style: S.card },
          h('div', { style: result.data.ready ? S.ok : S.bad }, result.data.ready ? '✅ 校验通过' : '⚠️ 校验未通过'),
          result.data.issues && result.data.issues.length > 0 &&
            h('ul', { style: { margin: '4px 0', paddingLeft: 18 } }, result.data.issues.map((issue, index) => h('li', { key: index }, issue.field + ' — ' + issue.message))),
          result.data.warnings && result.data.warnings.length > 0 &&
            h('ul', { style: { margin: '4px 0', paddingLeft: 18, opacity: 0.75 } }, result.data.warnings.map((warning, index) => h('li', { key: index }, warning))),
        ),
        result && result.kind === 'created' && result.data && h(
          'div',
          { style: S.card },
          h('div', { style: S.ok }, (editing ? '✅ 已更新 bundle：' : '✅ 已生成 bundle：') + result.data.preset.name),
          h('div', { style: S.mono }, result.data.dir),
          h('div', { style: { marginTop: 6, fontSize: 12, opacity: 0.8 } }, result.data.hint),
          h('pre', { style: S.pre }, (result.data.files || []).join('\n')),
        ),
      )
    }

    function CatalogTab({ catalog, catalogPath }) {
      const [groups, setGroups] = React.useState(Array.isArray(catalog) ? catalog : [])
      const [msg, setMsg] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      React.useEffect(() => {
        if (Array.isArray(catalog)) setGroups(catalog)
      }, [JSON.stringify(catalog)])
      const doRefresh = (prune) => {
        if (prune && !window.confirm) {
          // 不用 window.confirm（宿主里可能被拦），改成两步：第一次点只提示
          if (msg.indexOf('再点一次') < 0) {
            setMsg('再点一次「清理未使用的包」才会真的删掉那些条目（内置 13 条与预设在用的都保留）。')
            return
          }
        }
        setBusy(true)
        setMsg('')
        request('refresh', { method: 'POST', body: { prune: prune === true } })
          .then((data) => {
            setGroups((data && data.groups) || [])
            const added = (data && data.added) || []
            const removed = (data && data.removed) || []
            const tail =
              (added.length > 0 ? ' · 新增 ' + added.join('、') : '') +
              (removed.length > 0 ? ' · 清理 ' + removed.join('、') : '')
            setMsg('已刷新：共 ' + String((data && data.total) || 0) + ' 个工具包' + tail)
          })
          .catch((err) => setMsg('刷新失败：' + String((err && err.message) || err)))
          .then(() => setBusy(false))
      }
      const total = groups.reduce((sum, group) => sum + group.entries.length, 0)
      return h(
        'div',
        null,
        h('p', { style: S.muted }, '这些是能挂进预设的工具插件包：预设勾的是「提供工具的插件包」，不是工具名本身。装了新工具包后点刷新，会从 profile 的 package.json 里重新扫一遍。'),
        h(
          'div',
          { style: Object.assign({}, S.row, { marginBottom: 8 }) },
          h('button', { style: busy ? S.btn : S.primary, onClick: () => doRefresh(false), disabled: busy }, busy ? '刷新中…' : '从 profile 刷新目录'),
          h('button', { style: S.btn, onClick: () => doRefresh(true), disabled: busy }, '清理未使用的包'),
          h('span', { style: S.muted }, '共 ' + String(total) + ' 个 · ' + (catalogPath || '')),
        ),
        msg !== '' ? h('p', { style: { fontSize: 12, opacity: 0.8 } }, msg) : null,
        groups.map((group) =>
          h(
            'div',
            { key: group.group, style: S.card },
            h('div', { style: { fontSize: 12, opacity: 0.7, marginBottom: 6 } }, group.group + ' · ' + String(group.entries.length) + ' 个'),
            group.entries.map((entry) =>
              h(
                'div',
                { key: entry.key, style: { marginBottom: 6 } },
                h('strong', null, entry.label),
                h('span', { style: { opacity: 0.7 } }, ' · ' + entry.note),
                h('div', { style: S.mono }, entry.key + ' → ' + entry.module),
              ),
            ),
          ),
        ),
      )
    }

    // 渲染兜底：任何子组件抛错时显示原因，而不是整块空白
    // 宿主里跑的是旧代码时给出的提示（重复注册会让旧 handler 继续服务，rebuild 后不重载就看不到新行为）
    function StaleBanner({ build }) {
      if (!build || !build.stale) return null
      return h(
        'div',
        {
          style: {
            border: '1px solid rgba(217,83,79,0.6)',
            background: 'rgba(217,83,79,0.10)',
            borderRadius: 8,
            padding: '8px 10px',
            marginBottom: 10,
            fontSize: 12,
          },
        },
        h('strong', null, '宿主里跑的是旧代码。'),
        ' 磁盘上的版本（' + build.onDisk + '）比载入的（' + build.loaded + '）新——接口和界面都还是旧的。到「插件」页把这个插件关再开，或重启 DSH。',
      )
    }

    class Safe extends React.Component {
      constructor(props) {
        super(props)
        this.state = { err: '' }
      }
      static getDerivedStateFromError(error) {
        return { err: String((error && error.message) || error) }
      }
      render() {
        if (this.state.err !== '') {
          return h('div', { style: S.card },
            h('strong', { style: S.bad }, '面板渲染出错'),
            h('div', { style: S.muted }, this.state.err),
            h('button', { style: S.btn, onClick: () => this.setState({ err: '' }) }, '重试'),
          )
        }
        return this.props.children
      }
    }

    function PanelGuard() {
      return h(Safe, null, h(Panel))
    }

    function Panel() {
      const [snap, reload] = useSnapshot()
      const [tab, setTab] = React.useState('list')
      const [editing, setEditing] = React.useState(undefined)
      const catalog = (snap.data && snap.data.catalog) || []
      const tabBtn = (key, text) => h('button', { key, style: tab === key ? S.tabOn : S.tab, onClick: () => setTab(key) }, text)
      return h(
        'div',
        { style: S.wrap },
        h(StaleBanner, { build: snap.data && snap.data.build }),
        h('h2', { style: S.title }, LABEL),
        h('p', { style: S.muted }, '角色配置 · 工具包勾选 · 预设 bundle 生成'),
        h('div', { style: S.tabs }, tabBtn('list', '预设'), tabBtn('new', editing ? '编辑中' : '新建'), tabBtn('catalog', '工具目录'), tabBtn('history', '历史'), tabBtn('matrix', '能力矩阵'), tabBtn('discipline', '纪律')),
        tab === 'list' &&
          h(ListTab, {
            snap,
            reload,
            catalog,
            onEdit: (preset) => {
              setEditing(preset)
              setTab('new')
            },
          }),
        tab === 'matrix' && h(MatrixTab, { snap, catalog }),
        tab === 'new' &&
          h(NewTab, {
            key: editing ? editing.id + '@' + editing.updatedAt : 'new',
            catalog,
            reload,
            initial: editing,
            onDone: () => {
              setEditing(undefined)
              setTab('list')
            },
          }),
        tab === 'catalog' && h(CatalogTab, { catalog, catalogPath: snap.catalogPath }),
        tab === 'history' && h(HistoryTab, null),
        tab === 'discipline' && h(DisciplinePane, { items: DISCIPLINES }),
        snap.data && snap.data.path && h('p', { style: Object.assign({}, S.mono, { marginTop: 16 }) }, '状态文件：' + snap.data.path),
      )
    }

    function SettingsSection() {
      const [snap, reload] = useSnapshot()
      const count = (snap.data && snap.data.presets && snap.data.presets.length) || 0
      return h(
        'div',
        { style: { padding: '4px 0' } },
        h('div', { style: S.row }, h('strong', null, LABEL), h('span', { style: S.pill }, count + ' 个预设')),
        h('div', { style: { fontSize: 12, opacity: 0.7 } }, snap.error ? 'Host 状态不可用：' + snap.error : 'bundle 目录：' + ((snap.data && snap.data.bundleRoot) || '—')),
        h('div', { style: { fontSize: 12, opacity: 0.7 } }, '生成的 bundle 用 plugin_manager 的 install_bundle 安装后才进入预设列表。'),
        h('button', { style: Object.assign({}, S.btn, { marginTop: 8 }), onClick: reload }, '刷新'),
      )
    }

    /* ---- 工作台注册表：本面板登记到全局表，由「我的工作台」统一呈现 ---- */
    const WORKBENCH_KEY = '__DSH_SUITE_WORKBENCH__'
    function workbenchRegistry() {
      return (globalThis[WORKBENCH_KEY] = globalThis[WORKBENCH_KEY] || { panels: {}, listeners: [] })
    }
    function registerWorkbenchPanel(entry) {
      const box = workbenchRegistry()
      box.panels[entry.id] = entry
      box.listeners.slice().forEach((fn) => {
        try { fn(entry) } catch (err) { /* 订阅方自己兜错 */ }
      })
    }

    registerWorkbenchPanel({ id: ID, label: LABEL, order: 43, Component: PanelGuard })

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: ID, order: 43, label: () => LABEL }, SettingsSection),
        )
      },
    }
}
// ===== merged from dsh-suite-hub =====
function suiteFactory_hub(require) {
    const React = require('react')
    const h = React.createElement

    /* ---- 视觉令牌：与知识库 / 工作流面板同源 ---- */
    /* linear-notion-raycast-design：Linear 靛蓝强调 + Notion 清读排版 + Raycast 命令面板 */
    const T = {
      surface: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      soft: 'rgba(127,127,127,0.08)',
      softer: 'rgba(127,127,127,0.05)',
      line: 'var(--dsw-alias-border-l2, rgba(127,127,127,0.22))',
      lineSoft: 'rgba(127,127,127,0.12)',
      text: 'var(--dsw-alias-text-l1, var(--dsw-alias-label-primary, #1f2328))',
      sub: 'var(--dsw-alias-text-l2, var(--dsw-alias-label-secondary, rgba(127,127,127,0.95)))',
      accent: '#5e6ad2',
      accentSoft: 'rgba(94,106,210,0.12)',
      success: '#16a34a',
      warnLine: '#b45309',
      danger: '#d9534f',
      radius: 10,
      radiusSm: 7,
      mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    }
    const FLAT = { appearance: 'none', WebkitAppearance: 'none', lineHeight: 1.45, fontFamily: 'inherit', font: 'inherit' }

    const GLASS = {
      background: 'color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 86%, transparent)',
      backdropFilter: 'blur(20px) saturate(150%)',
      WebkitBackdropFilter: 'blur(20px) saturate(150%)',
      border: '1px solid ' + T.lineSoft,
      borderRadius: 14,
      boxShadow: '0 1px 0 rgba(255,255,255,0.35) inset, 0 10px 34px rgba(0,0,0,0.08)',
      display: 'flex',
      flexDirection: 'column',
      flex: '1 1 auto',
      minHeight: 0,
      minWidth: 0,
      boxSizing: 'border-box',
      overflow: 'hidden',
    }
    const pane = { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', paddingRight: 4, marginRight: -4 }

    const KIND_COLORS = { workflow: '#3b82f6', kb: '#f59e0b', agent: '#8b5cf6' }
    function kindColor(kind) { return KIND_COLORS[kind] || '#64748b' }
    const KIND_LABEL = { workflow: '工作流', kb: '知识库', agent: '智能体' }
    function kindLabelOf(kind) { return KIND_LABEL[kind] || kind }

    const ID = 'dsh-suite-hub'
    const API = 'api/' + ID + '/'
    const LABEL = '我的工作台'
    const SETTINGS_LABEL = '共享枢纽'

    /* ---- 工作台：五个面板合并到一个界面，其余四个面板由各自客户端登记到全局表 ---- */
    const MODULES = [
      { id: 'dsh-suite-collab', label: '协同审批' },
      { id: 'dsh-suite-kb', label: '知识库' },
      { id: 'dsh-suite-workflow', label: '工作流' },
      { id: 'dsh-suite-agent', label: '智能体' },
      { id: 'dsh-suite-hub', label: '共享枢纽' },
    ]
    /* team-workbench-dynamic-panels：页签从 __DSH_SUITE_WORKBENCH__.panels 动态合并，内置 5 个在前 */
    function moduleList() {
      const box = hubRegistry()
      const seen = new Set(MODULES.map((item) => item.id))
      const extra = Object.keys(box.panels || {})
        .map((key) => box.panels[key])
        .filter((entry) => entry && entry.id && !seen.has(entry.id))
        .map((entry) => ({
          id: entry.id,
          label: entry.label || entry.id,
          order: Number.isFinite(entry.order) ? entry.order : 999,
        }))
        .sort((a, b) => a.order - b.order)
      return MODULES.map((item, index) => ({ ...item, order: index })).concat(extra)
    }

    const WORKBENCH_KEY = '__DSH_SUITE_WORKBENCH__'
    function hubRegistry() {
      return (globalThis[WORKBENCH_KEY] = globalThis[WORKBENCH_KEY] || { panels: {}, listeners: [] })
    }

    const s = {
      warn: { color: '#b45309', fontSize: 12.5, margin: '6px 0' },
      pillHot: { background: 'rgba(239,68,68,0.12)', color: '#dc2626', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 999, padding: '1px 8px', fontSize: 11, whiteSpace: 'nowrap' },
      card: { border: '1px solid ' + T.lineSoft, borderRadius: T.radius, padding: '13px 15px', marginBottom: 10, background: T.surface, minWidth: 0 },
      row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 },
      muted: { opacity: 0.64, fontSize: 12, lineHeight: 1.6 },
      mono: { fontFamily: T.mono, fontSize: 11.5, wordBreak: 'break-all' },
      input: { ...FLAT, padding: '6px 10px', borderRadius: T.radiusSm, border: '1px solid ' + T.line, background: T.surface, color: 'inherit', fontSize: 12.5, outline: 'none', minWidth: 0 },
      btn: { ...FLAT, padding: '6px 11px', borderRadius: T.radiusSm, border: '1px solid ' + T.line, background: T.surface, color: 'inherit', cursor: 'pointer', fontSize: 12.5, whiteSpace: 'nowrap' },
      primary: { ...FLAT, padding: '6px 13px', borderRadius: T.radiusSm, border: '1px solid transparent', background: T.accent, color: '#ffffff', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' },
      danger: { ...FLAT, padding: '6px 11px', borderRadius: T.radiusSm, border: '1px solid transparent', background: T.danger, color: '#ffffff', cursor: 'pointer', fontSize: 12.5, whiteSpace: 'nowrap' },
      ok: { color: T.success, fontSize: 12.5, margin: '2px 0 8px' },
      bad: { color: T.danger, fontSize: 12.5, margin: '2px 0 8px' },
      pill: { fontSize: 11, padding: '1px 8px', borderRadius: 999, border: '1px solid ' + T.line, whiteSpace: 'nowrap', display: 'inline-block' },
      tabs: { display: 'flex', gap: 2, flexWrap: 'wrap', padding: 3, borderRadius: T.radius, background: T.soft, marginBottom: 8 },
      tab: { ...FLAT, flex: '1 1 auto', minWidth: 64, textAlign: 'center', padding: '6px 12px', borderRadius: T.radiusSm, border: '1px solid transparent', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12.5, opacity: 0.72, whiteSpace: 'nowrap' },
      tabOn: { ...FLAT, flex: '1 1 auto', minWidth: 64, textAlign: 'center', padding: '6px 12px', borderRadius: T.radiusSm, border: '1px solid ' + T.lineSoft, background: T.surface, color: 'inherit', cursor: 'pointer', fontSize: 12.5, fontWeight: 650, boxShadow: '0 1px 2px rgba(0,0,0,0.08)', whiteSpace: 'nowrap' },
      empty: { padding: '30px 18px', textAlign: 'center', fontSize: 12.5, lineHeight: 1.7, opacity: 0.68, border: '1px dashed ' + T.line, borderRadius: T.radius, background: T.softer },
      listRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', borderRadius: T.radiusSm, marginBottom: 2, borderTop: '1px solid ' + T.lineSoft },
      sectionTitle: { fontWeight: 650, fontSize: 13, marginBottom: 2, letterSpacing: '-0.01em' },
      pre: { margin: '6px 0 0', padding: 10, borderRadius: T.radiusSm, border: '1px solid ' + T.lineSoft, background: T.soft, overflowX: 'auto', fontSize: 11, fontFamily: T.mono, maxHeight: 260, whiteSpace: 'pre-wrap' },
    }

    function request(action, options) {
      const opts = options || {}
      return fetch(API + action, {
        method: opts.method || 'GET',
        headers: { 'content-type': 'application/json' },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      }).then((res) => res.json().then((data) => {
        if (!res.ok || data.ok === false) throw new Error((data && data.message) || ('HTTP ' + res.status))
        return data
      }))
    }

    function useHub() {
      const [data, setData] = React.useState(undefined)
      const [error, setError] = React.useState('')
      const load = React.useCallback(() => {
        setError('')
        request('state').then(setData).catch((err) => setError(String((err && err.message) || err)))
      }, [])
      React.useEffect(() => { load() }, [load])
      return { data, error, reload: load, setData }
    }

    let wbCssReady = false
    function ensureWorkbenchCss() {
      if (wbCssReady || typeof document === 'undefined') return
      wbCssReady = true
      const style = document.createElement('style')
      style.setAttribute('data-wb-design', 'linear-notion-raycast-design')
      style.textContent = [
        '.wb-tab { transition: background .14s ease, color .14s ease, border-color .14s ease, box-shadow .14s ease, opacity .14s ease; }',
        '.wb-tab:hover { opacity: .95; background: color-mix(in srgb, #5e6ad2 8%, transparent); }',
        '.wb-tab-on:hover { background: ' + T.surface + '; opacity: 1; }',
        '.wb-tab:focus-visible, .wb-btn:focus-visible, .wb-input:focus-visible { outline: 2px solid #5e6ad2; outline-offset: 2px; }',
        '.wb-btn { transition: background .14s ease, border-color .14s ease, box-shadow .14s ease; }',
        '.wb-btn:hover { border-color: color-mix(in srgb, #5e6ad2 40%, rgba(127,127,127,0.28)); background: color-mix(in srgb, #5e6ad2 6%, transparent); }',
        '.wb-root button { transition: background .14s ease, border-color .14s ease, box-shadow .14s ease, color .14s ease, opacity .14s ease; }',
        '.wb-root input, .wb-root select, .wb-root textarea { transition: border-color .14s ease, box-shadow .14s ease; }',
        '.wb-root input:focus, .wb-root select:focus, .wb-root textarea:focus { border-color: #5e6ad2 !important; box-shadow: 0 0 0 3px rgba(94,106,210,.16); outline: none !important; }',
        '.wb-pane { scrollbar-width: thin; scrollbar-color: rgba(127,127,127,.28) transparent; }',
        '.wb-pane::-webkit-scrollbar { width: 10px; height: 10px; }',
        '.wb-pane::-webkit-scrollbar-thumb { background: rgba(127,127,127,.24); border-radius: 999px; border: 2px solid transparent; background-clip: padding-box; }',
        '.wb-pane::-webkit-scrollbar-thumb:hover { background: rgba(127,127,127,.42); border: 2px solid transparent; background-clip: padding-box; }',
        '.wb-pane::-webkit-scrollbar-track { background: transparent; }',
        '.wb-palette-backdrop { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: flex-start; justify-content: center; padding: 12vh 16px 16px; background: rgba(15,17,22,0.28); backdrop-filter: blur(3px); animation: wb-fade .12s ease-out; }',
        '.wb-palette { width: min(560px, 100%); max-height: 62vh; display: flex; flex-direction: column; overflow: hidden; border-radius: 14px; border: 1px solid ' + T.line + '; background: color-mix(in srgb, ' + T.surface + ' 92%, transparent); box-shadow: 0 24px 70px rgba(0,0,0,0.24), 0 0 0 1px rgba(255,255,255,0.06) inset; backdrop-filter: blur(26px) saturate(160%); animation: wb-pop .14s cubic-bezier(.2,.8,.2,1); }',
        '.wb-palette-input { width: 100%; border: 0; outline: none; background: transparent; color: inherit; font: inherit; font-size: 15px; padding: 15px 16px; border-bottom: 1px solid ' + T.lineSoft + '; box-sizing: border-box; }',
        '.wb-palette-list { overflow-y: auto; padding: 6px; }',
        '.wb-palette-group { font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; opacity: .5; padding: 8px 10px 4px; font-weight: 600; }',
        '.wb-palette-item { display: flex; align-items: center; gap: 10px; width: 100%; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; padding: 9px 10px; border-radius: 8px; cursor: pointer; font-size: 13px; }',
        '.wb-palette-item[data-active="true"] { background: color-mix(in srgb, #5e6ad2 14%, transparent); }',
        '.wb-palette-item:hover { background: color-mix(in srgb, #5e6ad2 10%, transparent); }',
        '.wb-palette-hint { margin-left: auto; font-size: 11px; opacity: .45; white-space: nowrap; padding-left: 10px; }',
        '.wb-palette-foot { display: flex; gap: 14px; padding: 9px 14px; border-top: 1px solid ' + T.lineSoft + '; font-size: 11px; opacity: .55; flex-wrap: wrap; }',
        '.wb-kbd { font-family: ' + T.mono + '; font-size: 10.5px; padding: 1px 5px; border-radius: 4px; border: 1px solid ' + T.line + '; background: ' + T.soft + '; }',
        '@keyframes wb-fade { from { opacity: 0 } to { opacity: 1 } }',
        '@keyframes wb-pop { from { opacity: 0; transform: translateY(-6px) scale(.985) } to { opacity: 1; transform: none } }',
        '@media (prefers-reduced-motion: reduce) { .wb-palette-backdrop, .wb-palette { animation: none } }',
      ].join('\n')
      document.head.appendChild(style)
    }

    function CommandPalette({ open, items, onClose }) {
      const [query, setQuery] = React.useState('')
      const [active, setActive] = React.useState(0)
      const inputRef = React.useRef(null)
      React.useEffect(() => {
        if (!open) return undefined
        setQuery('')
        setActive(0)
        const t = setTimeout(() => { try { if (inputRef.current) inputRef.current.focus() } catch (e) {} }, 20)
        return () => clearTimeout(t)
      }, [open])
      const q = query.trim().toLowerCase()
      const filtered = items.filter((item) => !q || (item.label + ' ' + (item.group || '') + ' ' + (item.hint || '')).toLowerCase().indexOf(q) >= 0)
      React.useEffect(() => { setActive((i) => Math.min(i, Math.max(0, filtered.length - 1))) }, [query])
      if (!open) return null
      const groups = []
      filtered.forEach((item, idx) => {
        const g = groups.find((x) => x.name === item.group)
        if (g) g.rows.push({ item, idx })
        else groups.push({ name: item.group, rows: [{ item, idx }] })
      })
      function onKeyDown(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return }
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => filtered.length === 0 ? 0 : (i + 1) % filtered.length); return }
        if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => filtered.length === 0 ? 0 : (i - 1 + filtered.length) % filtered.length); return }
        if (e.key === 'Enter') { e.preventDefault(); const item = filtered[active]; if (item) { onClose(); item.run() } }
      }
      return h('div', { className: 'wb-palette-backdrop', onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'wb-palette', role: 'dialog', 'aria-label': '工作台命令面板', onKeyDown },
          h('input', { ref: inputRef, className: 'wb-input wb-palette-input', value: query, placeholder: '搜索面板、页面或操作…', onChange: (e) => { setQuery(e.target.value); setActive(0) } }),
          h('div', { className: 'wb-palette-list' },
            filtered.length === 0
              ? h('div', { className: 'wb-palette-foot', style: { borderTop: 0, justifyContent: 'center' } }, '没有匹配的结果')
              : groups.map((g) => h('div', { key: g.name },
                  h('div', { className: 'wb-palette-group' }, g.name),
                  g.rows.map(({ item, idx }) => h('button', {
                    key: item.key || item.label,
                    type: 'button',
                    className: 'wb-palette-item',
                    'data-active': idx === active ? 'true' : 'false',
                    onMouseEnter: () => setActive(idx),
                    onClick: () => { onClose(); item.run() },
                  },
                    h('span', { 'aria-hidden': 'true', style: { opacity: 0.5 } }, '\u203a'),
                    h('span', null, item.label),
                    item.hint ? h('span', { className: 'wb-palette-hint' }, item.hint) : null,
                  )),
                )),
          ),
          h('div', { className: 'wb-palette-foot' },
            h('span', null, h('span', { className: 'wb-kbd' }, '\u2191'), ' ', h('span', { className: 'wb-kbd' }, '\u2193'), ' 选择'),
            h('span', null, h('span', { className: 'wb-kbd' }, 'Enter'), ' 打开'),
            h('span', null, h('span', { className: 'wb-kbd' }, 'Esc'), ' 关闭'),
          ),
        ),
      )
    }
    function KindPill({ kind }) {
      const color = kindColor(kind)
      return h('span', { style: { ...s.pill, fontSize: 10.5, color, borderColor: color, background: 'color-mix(in srgb, ' + color + ' 12%, transparent)' } }, kindLabelOf(kind))
    }

    function msgLine(msg) {
      if (!msg) return null
      const bad = msg.indexOf('❌') >= 0 || msg.indexOf('⛔') >= 0
      return h('div', { style: { ...(bad ? s.bad : s.ok), whiteSpace: 'pre-wrap', marginTop: 6 } }, msg)
    }

    function Header({ data }) {
      const running = Boolean(data && data.running)
      const hub = (data && data.hub) || {}
      return h('div', null,
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 2 } },
          h('strong', { style: { fontSize: 14 } }, LABEL),
          h('span', { style: { ...s.pill, color: running ? '#16a34a' : 'inherit', borderColor: running ? 'rgba(22,163,74,0.5)' : T.line } }, running ? '监听中' : '未启动'),
          data && data.listening ? h('span', { style: s.muted }, data.listening) : null,
          hub.port ? h('span', { style: s.mono }, hub.bind + ':' + hub.port) : null,
        ),
        h('div', { style: s.muted }, '同事装同一个套件，在这里配对后就能拉取你的工作流 / 知识库 / 智能体；他们的建议回来走协同审批。'),
      )
    }

    function ConfigCard({ data, reload }) {
      const hub = (data && data.hub) || {}
      const [name, setName] = React.useState(hub.name || '')
      const [port, setPort] = React.useState(String(hub.port || 4318))
      const [bind, setBind] = React.useState(hub.bind || '127.0.0.1')
      const [msg, setMsg] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      React.useEffect(() => {
        setName(hub.name || '')
        setPort(String(hub.port || 4318))
        setBind(hub.bind || '127.0.0.1')
      }, [hub.name, hub.port, hub.bind])
      const save = () => {
        setMsg('')
        setBusy(true)
        request('config', { method: 'POST', body: { name, port: Number(port), bind } })
          .then(() => { setMsg('已保存；重启监听后生效'); reload() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
          .finally(() => setBusy(false))
      }
      const toggle = () => {
        const action = data && data.running ? 'stop' : 'start'
        setMsg('')
        setBusy(true)
        request(action, { method: 'POST', body: {} }).then(() => reload()).catch((err) => setMsg('❌ ' + String((err && err.message) || err))).finally(() => setBusy(false))
      }
      const lan = data && data.lan && data.lan.length > 0 ? data.lan.join('、') : '没检测到，检查网络连接'
      return h('div', { style: s.card },
        h('div', { style: { ...s.row, marginBottom: 6 } },
          h('strong', null, '监听设置'),
          h('span', { style: { ...s.pill, color: data && data.running ? '#16a34a' : 'inherit', borderColor: data && data.running ? 'rgba(22,163,74,0.5)' : T.line } }, data && data.running ? '运行中' : '已停止'),
          h('button', { style: { ...(data && data.running ? s.btn : s.primary), marginLeft: 'auto' }, disabled: busy, onClick: toggle }, data && data.running ? '停止监听' : '开始监听'),
        ),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, alignItems: 'end' } },
          h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, opacity: 0.75 } },
            '名称',
            h('input', { style: s.input, value: name, placeholder: '例如 小张家的工作台', onChange: (event) => setName(event.target.value) }),
          ),
          h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, opacity: 0.75 } },
            '端口',
            h('input', { style: s.input, value: port, onChange: (event) => setPort(event.target.value) }),
          ),
          h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, opacity: 0.75 } },
            '绑定地址',
            h('select', { style: s.input, value: bind, onChange: (event) => setBind(event.target.value) },
              h('option', { value: '127.0.0.1' }, '仅本机 127.0.0.1'),
              h('option', { value: '0.0.0.0' }, '局域网 0.0.0.0'),
            ),
          ),
          h('div', { style: { display: 'flex', gap: 8 } },
            h('button', { style: s.primary, disabled: busy, onClick: save }, '保存设置'),
          ),
        ),
        h('div', { style: { ...s.muted, marginTop: 8 } }, '本机局域网地址：' + lan + '；对外要放开防火墙入站。'),
        msgLine(msg),
      )
    }

    function PairCard({ reload }) {
      const [ticket, setTicket] = React.useState(undefined)
      const [label, setLabel] = React.useState('')
      const [kinds, setKinds] = React.useState([])
      const [msg, setMsg] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const create = () => {
        setMsg('')
        setBusy(true)
        request('pair', { method: 'POST', body: { label: label.trim() || '同事设备', ...(kinds.length > 0 ? { kinds } : {}) } })
          .then((data) => { setTicket(data); reload() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
          .finally(() => setBusy(false))
      }
      return h('div', { style: s.card },
        h('div', { style: { ...s.row, marginBottom: 6 } }, h('strong', null, '配对同事设备')),
        h('div', { style: s.row },
          h('input', { style: { ...s.input, flex: '1 1 200px' }, placeholder: '给谁用，例如「小张的笔记本」', value: label, onChange: (event) => setLabel(event.target.value) }),
          h('button', { style: s.primary, disabled: busy, onClick: create }, '生成配对码'),
        ),
        h('div', { style: { ...s.muted, marginTop: 4 } }, '只给这台设备看指定的东西（都不选 = 全部可拉）：'),
        h('div', { style: { ...s.row, gap: 6, marginTop: 4 } },
          [['agent', '智能体'], ['workflow', '工作流'], ['kb', '知识库']].map(([kind, text]) =>
            h('label', { key: kind, style: { ...s.pill, cursor: 'pointer', ...(kinds.indexOf(kind) >= 0 ? { borderColor: T.accent, color: T.accent } : {}) } },
              h('input', {
                type: 'checkbox',
                checked: kinds.indexOf(kind) >= 0,
                style: { marginRight: 4 },
                onChange: () => setKinds(kinds.indexOf(kind) >= 0 ? kinds.filter((row) => row !== kind) : kinds.concat([kind])),
              }),
              text,
            ),
          ),
        ),
        ticket !== undefined
          ? h('div', { style: { marginTop: 6, padding: '12px 14px', borderRadius: 10, border: '1px solid ' + T.line, background: T.surface, textAlign: 'center' } },
              h('div', { style: { fontSize: 26, letterSpacing: 8, fontFamily: T.mono, fontWeight: 700 } }, ticket.code),
              h('div', { style: { ...s.muted, marginTop: 4 } }, '5 分钟内有效 · 给「' + ticket.label + '」· 对方在共享枢纽面板填本机地址与这串码'),
              ticket.allow !== undefined
                ? h('div', { style: { ...s.muted, marginTop: 2 } }, '这台设备只能拿到：' + [...(ticket.allow.kinds || []), ...((ticket.allow.keys || []))].join('、'))
                : h('div', { style: { ...s.muted, marginTop: 2 } }, '这台设备可以拿到全部已发布资产。'),
            )
          : h('div', { style: s.muted }, '配对码只能用一次；用过就生成 token，对方设备只拿到 read + suggest。'),
        msgLine(msg),
      )
    }

    const ONLINE_WINDOW_MS = 3 * 60 * 1000
    const IDLE_WINDOW_MS = 60 * 60 * 1000

    function seenState(item) {
      if (item.expired) return { key: 'expired', text: '已过期', color: T.danger }
      const at = Date.parse(item.lastSeenAt || '')
      if (!Number.isFinite(at)) return { key: 'offline', text: '从未连接', color: 'inherit' }
      const age = Date.now() - at
      const mins = Math.max(0, Math.round(age / 60000))
      if (age <= ONLINE_WINDOW_MS) return { key: 'online', text: '在线' + (mins <= 0 ? ' · 刚刚' : ' · ' + mins + ' 分钟前'), color: '#16a34a' }
      if (age <= IDLE_WINDOW_MS) return { key: 'idle', text: '空闲 · ' + mins + ' 分钟前', color: '#b45309' }
      return { key: 'offline', text: '离线 · ' + mins + ' 分钟前', color: T.danger }
    }

    function TokensCard({ data, reload }) {
      const tokens = (data && data.tokens) || []
      const [check, setCheck] = React.useState(undefined)
      const [busy, setBusy] = React.useState(false)
      const revoke = (id) => {
        request('revoke', { method: 'POST', body: { id } }).then(() => reload()).catch(() => undefined)
      }
      const testAll = () => {
        setBusy(true)
        request('test-clients', { method: 'POST', body: {} })
          .then((res) => { setCheck(res.check); reload() })
          .catch((err) => setCheck({ ok: false, message: String((err && err.message) || err), rows: [] }))
          .finally(() => setBusy(false))
      }
      const expiredOf = (item) => Boolean(item.expiresAt) && Date.parse(item.expiresAt) <= Date.now()
      const rowsOf = () => {
        if (check !== undefined && Array.isArray(check.rows) && check.rows.length > 0) return check.rows
        return tokens.map((item) => ({ ...item, expired: expiredOf(item), state: seenState(item).key, ageMinutes: 0 }))
      }
      const rows = rowsOf()
      const expiry = (item) => {
        if (!item.expiresAt) return '未设期限'
        const left = Date.parse(item.expiresAt) - Date.now()
        if (!Number.isFinite(left)) return '未设期限'
        if (left <= 0) return '已过期（' + item.expiresAt + '）'
        const days = Math.floor(left / 86400000)
        return days >= 1 ? '还剩 ' + days + ' 天（至 ' + item.expiresAt.slice(0, 10) + '）' : '不到 1 天（至 ' + item.expiresAt + '）'
      }
      return h('div', { style: s.card },
        h('div', { style: { ...s.row, marginBottom: 6 } },
          h('strong', null, '已配对设备'),
          h('span', { style: s.pill }, String(tokens.length) + ' 台'),
          check !== undefined ? h('span', { style: { ...s.pill, color: '#16a34a', borderColor: 'rgba(22,163,74,0.5)' } }, '在线 ' + String(check.online || 0)) : null,
          h('button', { style: { ...s.btn, marginLeft: 'auto' }, disabled: busy }, busy ? '测试中…' : '测试连接'),
        ),
        h('div', { style: s.muted }, '主机没法主动拨号到同事电脑，所以这里测的是「对方最近还连着我吗」：对方的使用方面板开着时每 60 秒自动测一次；3 分钟内 = 在线，1 小时内 = 空闲，更早 = 离线。'),
        check !== undefined ? h('div', { style: check.ok ? { ...s.ok, margin: '6px 0 2px' } : { ...s.bad, margin: '6px 0 2px' } }, (check.ok ? '✅ ' : '⛔ ') + (check.message || '')) : null,
        tokens.length === 0
          ? h('div', { style: s.empty }, '还没有设备配对。')
          : h('div', null, rows.map((item) => {
              const seen = seenState(item)
              return h('div', { key: item.id, style: s.listRow },
                h('span', { style: { ...s.pill, fontSize: 10.5, color: seen.color, borderColor: seen.key === 'online' ? 'rgba(22,163,74,0.5)' : seen.key === 'offline' || seen.key === 'expired' ? 'rgba(220,38,38,0.45)' : T.line } }, seen.text),
                h('span', { style: { fontWeight: 600 } }, item.label),
                h('span', { style: { ...s.mono, opacity: 0.8 } }, item.prefix),
                h('span', { style: { ...s.pill, fontSize: 10.5 } }, (item.scopes || []).join(',')),
                item.allow !== null && item.allow !== undefined
                  ? h('span', { style: { ...s.pill, fontSize: 10.5, borderColor: T.warnLine } }, '仅限：' + [...(item.allow.kinds || []), ...(item.allow.keys || [])].join('、'))
                  : h('span', { style: { ...s.pill, fontSize: 10.5 } }, '全部资产'),
                h('span', { style: s.muted }, '地址：' + (item.lastRemote || '未知')),
                h('span', { style: s.muted }, '最近：' + (item.lastSeenAt || '从未')),
                h('span', { style: item.expired ? { color: T.danger, fontSize: 12 } : s.muted }, '有效：' + expiry(item)),
                h('button', { style: { ...s.btn, marginLeft: 'auto' }, onClick: () => revoke(item.id) }, '吊销'),
              )
            })),
      )
    }

    function AssetsCard({ data }) {
      const assets = (data && data.assets) || []
      return h('div', { style: s.card },
        h('div', { style: { ...s.row, marginBottom: 6 } }, h('strong', null, '已发布资产'), h('span', { style: s.pill }, String(assets.length))),
        assets.length === 0
          ? h('div', { style: s.empty }, '还没发布任何资产。发布后会出现在同事的清单里。')
          : h('div', null, assets.map((item) => h('div', { key: item.kind + '/' + item.key, style: s.listRow },
              h(KindPill, { kind: item.kind }),
              h('span', { style: { fontWeight: 600 } }, item.title),
              h('span', { style: { ...s.mono, opacity: 0.7 } }, 'v' + String(item.version)),
              h('span', { style: { ...s.mono, opacity: 0.45 } }, (item.fingerprint || '').slice(0, 10)),
            ))),
      )
    }

    function AuditCard({ data }) {
      const rows = (data && data.audit) || []
      return h('div', { style: s.card },
        h('div', { style: { ...s.row, marginBottom: 6 } }, h('strong', null, '最近访问'), h('span', { style: s.pill }, String(rows.length))),
        rows.length === 0
          ? h('div', { style: s.empty }, '还没有访问记录。')
          : h('div', { style: { maxHeight: 280, overflowY: 'auto' } }, rows.map((item, index) => h('div', { key: String(index), style: s.listRow },
              h('span', { style: { ...s.mono, opacity: 0.6 } }, String(item.at || '').slice(11, 19)),
              h('span', null, item.event),
              h('span', { style: s.muted }, (item.label || item.token || '') + ' ' + (item.remote || '')),
            ))),
        data && data.statePath ? h('div', { style: { ...s.muted, marginTop: 6, wordBreak: 'break-all' } }, '状态文件：' + data.statePath) : null,
        data && data.sharedKb ? h('div', { style: { ...s.muted, wordBreak: 'break-all' } }, '共享知识库落地目录：' + data.sharedKb + '（把知识库面板的「库根」指到这里就能直接浏览/咨询）') : null,
      )
    }
    function PublishTab({ data, reload }) {
      const [pool, setPool] = React.useState(undefined)
      const [msg, setMsg] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const load = React.useCallback(() => {
        request('publishable').then(setPool).catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }, [])
      React.useEffect(() => { load() }, [load])
      const published = (data && data.assets) || []
      const publishedKeys = published.map((item) => item.kind + '/' + item.key)
      const doPublish = (kind, key) => {
        setMsg('')
        setBusy(kind + '/' + key)
        request('publish', { method: 'POST', body: { kind, keys: [key] } })
          .then((res) => {
            const row = (res.results || [])[0]
            setMsg(row && row.ok ? '已发布 ' + kindLabelOf(kind) + ' ' + key + ' → v' + row.version : '⛔ 发布失败：' + key)
            reload()
            load()
          })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
          .finally(() => setBusy(''))
      }
      const doUnpublish = (kind, key) => {
        setBusy(kind + '/' + key)
        request('unpublish', { method: 'POST', body: { kind, key } })
          .then(() => { reload(); load() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
          .finally(() => setBusy(''))
      }
      const group = (title, kind, items) => h('div', { key: kind, style: { marginBottom: 12 } },
        h('div', { style: { ...s.row, marginBottom: 4 } },
          h('span', { style: s.sectionTitle }, title),
          h('span', { style: s.pill }, String(items.length)),
        ),
        items.length === 0
          ? h('div', { style: { ...s.muted, padding: '6px 2px' } }, '没有可发布的项')
          : items.map((item) => {
              const isPublished = publishedKeys.indexOf(kind + '/' + item.key) >= 0
              return h('div', { key: kind + '/' + item.key, style: s.listRow },
                h('span', { style: { fontWeight: 600 } }, item.title),
                item.detail ? h('span', { style: s.muted }, item.detail) : null,
                h('span', { style: { marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' } },
                  isPublished ? h('span', { style: { ...s.pill, fontSize: 10.5, color: '#16a34a', borderColor: 'rgba(22,163,74,0.5)' } }, '已发布') : null,
                  h('button', { style: busy === kind + '/' + item.key ? s.btn : s.primary, disabled: busy === kind + '/' + item.key, onClick: () => doPublish(kind, item.key) }, isPublished ? '重新发布' : '发布'),
                ),
              )
            }),
      )
      const poolMap = pool === undefined ? [] : [
        ['工作流', 'workflow', pool.workflows || []],
        ['知识库 · 按分类', 'kb', pool.kb || []],
        ['智能体预设', 'agent', pool.agents || []],
      ]
      return h('div', null,
        h('div', { style: s.card },
          h('div', { style: { ...s.row, marginBottom: 6 } },
            h('strong', null, '可以发布的东西'),
            h('span', { style: { ...s.muted, marginLeft: 'auto' } }, pool === undefined ? '' : '本机资产'),
            h('button', { style: s.btn, onClick: load }, '刷新清单'),
          ),
          pool === undefined
            ? h('div', { style: s.empty }, '正在读取本机资产…')
            : h('div', null, poolMap.map(([title, kind, items]) => group(title, kind, items))),
          msgLine(msg),
        ),
        h('div', { style: s.card },
          h('div', { style: { ...s.row, marginBottom: 6 } },
            h('strong', null, '已发布'),
            h('span', { style: s.pill }, String(published.length)),
          ),
          published.length === 0
            ? h('div', { style: s.empty }, '还没发布；发布后会出现在同事的清单里。')
            : published.map((item) => h('div', { key: item.kind + '/' + item.key, style: s.listRow },
                h(KindPill, { kind: item.kind }),
                h('span', { style: { fontWeight: 600 } }, item.title),
                h('span', { style: { ...s.mono, opacity: 0.7 } }, 'v' + String(item.version)),
                h('button', { style: { ...s.btn, marginLeft: 'auto' }, disabled: busy === item.kind + '/' + item.key, onClick: () => doUnpublish(item.kind, item.key) }, '下架'),
              )),
        ),
      )
    }
    function ConsumerTab({ data, reload }) {
      const consumer = (data && data.consumer) || {}
      const [url, setUrl] = React.useState(consumer.url || '')
      const [code, setCode] = React.useState('')
      const [remote, setRemote] = React.useState(undefined)
      const [msg, setMsg] = React.useState('')
      const [pool, setPool] = React.useState(undefined)
      const [busy, setBusy] = React.useState('')
      const [plugin, setPlugin] = React.useState(undefined)
      const [peer, setPeer] = React.useState(
        consumer.lastCheckAt
          ? { ok: Boolean(consumer.lastCheckOk), message: consumer.lastCheckMessage || '', latencyMs: consumer.lastCheckMs || 0, checkedAt: consumer.lastCheckAt }
          : undefined,
      )
      const [testing, setTesting] = React.useState(false)
      const pulled = (data && data.pulled) || []
      const contributions = (data && data.contributions) || []
      const doConnect = () => {
        setMsg('')
        request('connect', { method: 'POST', body: { url, code, label: '我的设备' } })
          .then((res) => { setMsg('已连接 ' + res.url); setCode(''); reload() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      const doSync = () => {
        setMsg('')
        request('sync', { method: 'POST', body: {} })
          .then((res) => {
            setRemote(res)
            const stale = (res.updates || []).length
            setMsg('对端「' + res.hub + '」发布 ' + (res.assets || []).length + ' 个资产' + (stale > 0 ? '，其中 ' + stale + ' 个你有新版本' : ''))
            reload()
          })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      const doPull = (kind, key) => {
        setMsg('')
        setBusy(kind + '/' + key)
        request('pull', { method: 'POST', body: { kind, key } })
          .then((res) => { setMsg('已拉取 ' + kindLabelOf(kind) + ' ' + key + '：' + res.landed); reload() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
          .finally(() => setBusy(''))
      }
      const loadPool = () => {
        request('publishable').then(setPool).catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      const doSubmit = (kind, key) => {
        setBusy(kind + '/' + key)
        setMsg('正在提交 ' + kindLabelOf(kind) + ' ' + key + '…')
        request('contribute', { method: 'POST', body: { kind, key } })
          .then((res) => { setMsg((res.ok ? '✅ ' : '⛔ ') + (res.message || '')); reload() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
          .finally(() => setBusy(''))
      }
      const poolGroups = pool === undefined ? [] : [
        ['智能体', 'agent', pool.agents || []],
        ['工作流', 'workflow', pool.workflows || []],
        ['知识库分类', 'kb', pool.kb || []],
      ]
      const doPullAll = () => {
        setMsg('正在拉全部…')
        request('pullall', { method: 'POST', body: {} })
          .then((res) => {
            const list = res.pulled || []
            const lines = ['对端「' + res.hub + '」共 ' + String(res.total) + ' 个资产：拉了 ' + String(list.length) + ' 个，已是最新 ' + String((res.unchanged || []).length) + ' 个' + ((res.failed || []).length === 0 ? '' : '，失败 ' + String(res.failed.length) + ' 个')]
            for (const item of list) lines.push('✅ ' + kindLabelOf(item.kind) + ' ' + item.key + ' v' + String(item.version))
            for (const item of res.failed || []) lines.push('⛔ ' + item.kind + '/' + item.key + '：' + item.reason)
            setMsg(lines.join('\n'))
            reload()
            doSync()
          })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      const doTest = (silent) => {
        if (!silent) {
          setMsg('正在测试连接…')
          setTesting(true)
        }
        request('test-peer', { method: 'POST', body: {} })
          .then((res) => {
            setPeer(res.check)
            if (!silent) setMsg((res.check.ok ? '✅ ' : '⛔ ') + (res.check.message || ''))
          })
          .catch((err) => {
            if (!silent) setMsg('❌ ' + String((err && err.message) || err))
          })
          .finally(() => {
            if (!silent) setTesting(false)
          })
      }
      const doCheckPlugin = () => {
        setMsg('正在检查插件版本…')
        request('plugin-update', { method: 'POST', body: { action: 'check' } })
          .then((res) => {
            setPlugin(res)
            const detail = res.remoteError ? '原因：' + res.remoteError : ''
            setMsg(res.missing
              ? '拿不到主机的插件清单（' + (res.hubUrl ? '已配对 ' + res.hubUrl : '未配对主机') + '）。' + (detail || '让主机跑一次 npm run payload，或先配对。')
              : '本机插件 v' + (res.localVersion || '?') + (res.localSemver ? '（包 ' + res.localSemver + '）' : '') + ' · 主机下发 v' + (res.remoteVersion || '?') + ' · ' + String(res.files) + ' 个文件' + (res.updateAvailable ? '（' + String(res.pendingFiles || 0) + ' 个文件不一致，有新版本）' : '（已是最新，全部一致）') + (detail ? ' · ' + detail : ''))
          })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      const doApplyPlugin = () => {
        setMsg('正在下载并覆盖插件文件…')
        request('plugin-update', { method: 'POST', body: { action: 'apply' } })
          .then((res) => {
            const lines = [res.message || '']
            for (const item of res.failed || []) lines.push('⛔ ' + item.pkg + '/' + item.path + '：' + item.reason)
            if ((res.failed || []).length > 0) lines.push('失败的这些可以用安装包里的同名文件手动覆盖。')
            setMsg(lines.join('\n'))
            doCheckPlugin()
          })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      React.useEffect(() => {
        if (!consumer.paired) return undefined
        let alive = true
        const run = () => {
          request('sync', { method: 'POST', body: {} })
            .then((res) => { if (alive) setRemote(res) })
            .catch(() => {})
        }
        run()
        // 主机随时可能发布新内容：面板开着就每 60 秒对一次清单，不用手点「拉清单」。
        const timer = setInterval(run, 60000)
        return () => { alive = false; clearInterval(timer) }
      }, [consumer.paired, consumer.lastSyncAt])
      const updates = (remote && remote.updates) || []
      const pending = (remote && remote.pending) || updates
      const freshCount = pending.filter((row) => row.pulledVersion === null).length
      const assets = (remote && remote.assets) || []
      return h('div', null,
        h('div', { style: s.card },
          h('div', { style: { ...s.row, marginBottom: 6 } },
            h('strong', null, '连到同事的枢纽'),
            h('span', {
              style: { ...s.pill, color: consumer.paired ? '#16a34a' : 'inherit', borderColor: consumer.paired ? 'rgba(22,163,74,0.5)' : T.line, marginLeft: 'auto' },
            }, consumer.paired ? '已配对' : '未配对'),
          ),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, alignItems: 'end' } },
            h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, opacity: 0.75 } },
              '对端地址',
              h('input', { style: s.input, placeholder: 'http://192.168.3.31:4318', value: url, onChange: (event) => setUrl(event.target.value) }),
            ),
            h('label', { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, opacity: 0.75 } },
              '配对码',
              h('input', { style: s.input, placeholder: '6 位配对码', value: code, onChange: (event) => setCode(event.target.value) }),
            ),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('button', { style: s.primary, onClick: doConnect }, '配对'),
              h('button', { style: s.btn, onClick: doSync }, '拉清单'),
              h('button', { style: s.btn, onClick: doPullAll }, '一键拉全部'),
            ),
          ),
          h('div', { style: { ...s.muted, marginTop: 8 } }, consumer.paired ? ('当前已配对：' + consumer.url + '（' + consumer.label + '），上次同步：' + (consumer.lastSyncAt || '从未')) : '还没有配对。要对方的地址与配对码。'),
          h('div', { style: { ...s.row, marginTop: 8, marginBottom: 2 } },
            h('button', { style: { ...s.btn, borderColor: peer !== undefined && peer.ok ? 'rgba(22,163,74,0.5)' : T.line }, disabled: testing, onClick: () => doTest(false) }, testing ? '测试中…' : '测试连接'),
            peer !== undefined
              ? h('span', { style: { ...(peer.ok ? s.ok : s.bad), margin: 0 } }, (peer.ok ? '✅ ' : '⛔ ') + (peer.message || ''))
              : h('span', { style: s.muted }, '测一下主机是否还通：先拨 /api/hub/ping 验证地址端口，再带身份拨 /api/hub/whoami 验证配对。'),
          ),
          h('div', { style: { ...s.muted, fontSize: 11.5 } }, peer !== undefined && peer.checkedAt ? '上次测试：' + peer.checkedAt + (peer.latencyMs ? '（' + String(peer.latencyMs) + ' ms）' : '') : ''),
          h('div', { style: { ...s.muted, fontSize: 11.5 } }, consumer.paired ? '面板开着时每 60 秒自动测一次，主机端的「已配对设备」据此显示在线/离线。' : ''),
          msgLine(msg),
        ),
        remote !== undefined
          ? h('div', { style: s.card },
              h('div', { style: { ...s.row, marginBottom: 6 } },
                h('strong', null, '对端资产'),
                h('span', { style: s.pill }, String(assets.length)),
                updates.length > 0 ? h('button', { style: { ...s.primary, marginLeft: 'auto' }, onClick: doPullAll }, '全部更新（' + updates.length + '）') : null,
                updates.length === 0 && pending.length > 0 ? h('button', { style: { ...s.primary, marginLeft: 'auto' }, onClick: doPullAll }, '全部拉取（' + pending.length + '）') : null,
              ),
              updates.length > 0
                ? h('div', { style: s.warn }, '有 ' + updates.length + ' 个资产在你拉过之后又更新了：' + updates.map((item) => item.title + ' v' + item.pulledVersion + '→v' + item.version).join('、'))
                : null,
              pending.length > 0
                ? h('div', { style: { ...s.muted, marginBottom: 6 } },
                    '待取 ' + String(pending.length) + ' 项（新增 ' + String(freshCount) + ' / 更新 ' + String(pending.length - freshCount) + '）：' + pending.map((item) => item.title + (item.pulledVersion === null ? '（新增）' : ' v' + item.pulledVersion + '→v' + item.version)).join('、'),
                  )
                : null,
              assets.length === 0
                ? h('div', { style: s.empty }, '对端还没有发布资产。')
                : assets.map((item) => {
                    const stale = pending.find((row) => row.kind === item.kind && row.key === item.key)
                    return h('div', { key: item.kind + '/' + item.key, style: s.listRow },
                      h(KindPill, { kind: item.kind }),
                      h('span', { style: { fontWeight: 600 } }, item.title),
                      h('span', { style: { ...s.mono, opacity: 0.7 } }, 'v' + String(item.version)),
                      stale !== undefined && stale.pulledVersion !== null ? h('span', { style: s.pillHot }, '本地 v' + String(stale.pulledVersion) + '，有新版本') : null,
                      stale !== undefined && stale.pulledVersion === null ? h('span', { style: s.pillHot }, '你还没拉过') : null,
                      h('button', { style: { ...(stale !== undefined ? s.primary : s.btn), marginLeft: 'auto' }, disabled: busy === item.kind + '/' + item.key, onClick: () => doPull(item.kind, item.key) }, stale !== undefined ? '更新' : '拉到本机'),
                    )
                  }),
            )
          : null,
        h('div', { style: s.card },
          h('div', { style: { ...s.row, marginBottom: 6 } },
            h('strong', null, '提交本机成果到主库'),
            h('button', { style: { ...s.btn, marginLeft: 'auto' }, onClick: loadPool }, pool === undefined ? '看看我有什么' : '重新读取'),
          ),
          h('div', { style: s.muted }, '你在这台机器上新建或改过的智能体、工作流、知识库，可以提交给主机审批；主管批准后才写进主库，并同步给所有人。'),
          poolGroups.length === 0
            ? null
            : poolGroups.map(([label, kind, items]) => h('div', { key: kind, style: { marginTop: 8 } },
                h('div', { style: { ...s.row, marginBottom: 4 } }, h('span', { style: s.sectionTitle }, label), h('span', { style: s.pill }, String(items.length))),
                items.length === 0
                  ? h('div', { style: { ...s.muted, padding: '4px 2px' } }, '（无）')
                  : items.map((item) => h('div', { key: kind + '/' + item.key, style: s.listRow },
                      h('span', { style: { fontWeight: 600 } }, item.title),
                      item.detail ? h('span', { style: s.muted }, item.detail) : null,
                      h('button', { style: { ...s.btn, marginLeft: 'auto' }, disabled: busy === kind + '/' + item.key, onClick: () => doSubmit(kind, item.key) }, '提交到主库'),
                    )),
              )),
          contributions.length === 0
            ? null
            : h('div', { style: { marginTop: 10 } },
                h('div', { style: { ...s.row, marginBottom: 4 } }, h('span', { style: s.sectionTitle }, '我提交过的'), h('span', { style: s.pill }, String(contributions.length))),
                contributions.slice(0, 8).map((item) => h('div', { key: item.id, style: s.listRow },
                  h('span', { style: { ...s.pill, fontSize: 10.5 } }, item.status === 'pending' ? '待批' : item.status === 'approved' ? '已入库' : '已驳回'),
                  h('span', null, kindLabelOf(item.kind) + ' · ' + item.key),
                  item.applyMessage ? h('span', { style: s.muted }, item.applyMessage) : null,
                )),
              ),
        ),
        h('div', { style: s.card },
          h('div', { style: { ...s.row, marginBottom: 6 } },
            h('strong', null, '插件本体更新'),
            h('span', {
              style: {
                ...s.pill,
                marginLeft: 'auto',
                color: plugin !== undefined && plugin.updateAvailable ? '#b45309' : plugin !== undefined ? '#16a34a' : 'inherit',
                borderColor: plugin !== undefined && plugin.updateAvailable ? 'rgba(180,83,9,0.5)' : plugin !== undefined ? 'rgba(22,163,74,0.5)' : T.line,
              },
            }, plugin === undefined ? '未检查' : plugin.updateAvailable ? '有新版本' : '已是最新'),
            h('button', { style: s.btn, onClick: doCheckPlugin }, '检查更新'),
            h('button', { style: plugin !== undefined && plugin.updateAvailable === false ? s.btn : s.primary, disabled: plugin !== undefined && plugin.updateAvailable === false, onClick: doApplyPlugin }, plugin !== undefined && plugin.updateAvailable === false ? '已是同类版本' : '立即更新'),
          ),
          h('div', { style: s.muted }, plugin === undefined
            ? '智能体、工作流、知识库的内容是自动同步的；只有插件功能（面板、工具、审批规则）需要更新代码。更新后重启 DSH 生效。'
            : '本机 v' + (plugin.localVersion || '?') + (plugin.localSemver ? '（包 ' + plugin.localSemver + '）' : '') + ' · 主机 v' + (plugin.remoteVersion || '?') + ' · ' + String(plugin.files) + ' 个文件 · 来源 ' + (plugin.source === 'host' ? plugin.hubUrl : '本机下发目录')),
          plugin !== undefined ? h('div', { style: { ...s.mono, opacity: 0.55, marginTop: 2 } }, '装到 ' + plugin.installRoot) : null,
          plugin !== undefined && plugin.updateAvailable
            ? h('div', { style: s.warn }, '有 ' + String(plugin.pendingFiles || 0) + ' 个文件和主机不一致（' + plugin.builtAt + ' 构建），点「立即更新」补齐，完事重启 DSH。')
            : plugin !== undefined
              ? h('div', { style: { ...s.muted, color: '#16a34a' } }, '本机文件和主机清单全部一致，不用再更新，也不用重启。')
              : null,
        ),
        h('div', { style: s.card },
          h('div', { style: { ...s.row, marginBottom: 6 } }, h('strong', null, '已拉取的资产'), h('span', { style: s.pill }, String(pulled.length))),
          pulled.length === 0
            ? h('div', { style: s.empty }, '还没拉过。')
            : pulled.map((item) => h('div', { key: item.kind + '/' + item.key, style: { ...s.listRow, alignItems: 'flex-start', flexDirection: 'column', gap: 3 } },
                h('div', { style: { ...s.row, marginBottom: 0, width: '100%' } },
                  h(KindPill, { kind: item.kind }),
                  h('span', { style: { fontWeight: 600 } }, item.title),
                  h('span', { style: { ...s.mono, opacity: 0.6 } }, 'v' + String(item.version)),
                ),
                h('div', { style: { ...s.muted, wordBreak: 'break-all' } }, item.landed),
              )),
        ),
      )
    }
    const STATUS_PILL = {
      pending: { text: '待批', color: '#b45309', border: 'rgba(180,83,9,0.5)' },
      approved: { text: '已批准', color: '#16a34a', border: 'rgba(22,163,74,0.5)' },
      rejected: { text: '已驳回', color: '#dc2626', border: 'rgba(220,38,38,0.45)' },
      accepted: { text: '已接受', color: '#16a34a', border: 'rgba(22,163,74,0.5)' },
    }
    function StatusPill({ status }) {
      const meta = STATUS_PILL[status] || { text: String(status), color: 'inherit', border: T.line }
      return h('span', { style: { ...s.pill, fontSize: 10.5, color: meta.color, borderColor: meta.border, background: 'color-mix(in srgb, ' + meta.color + ' 10%, transparent)' } }, meta.text)
    }

    function ApproveRow({ onApprove, onReject, approveText, rejectText }) {
      return h('div', { style: { ...s.row, marginTop: 8, marginBottom: 0 } },
        h('button', { style: s.primary, onClick: onApprove }, approveText || '批准'),
        h('button', { style: s.btn, onClick: onReject }, rejectText || '驳回'),
      )
    }

    function PanelHead({ title, count, desc }) {
      return h('div', { style: { marginBottom: 8 } },
        h('div', { style: { ...s.row, marginBottom: 2 } },
          h('strong', { style: { fontSize: 13.5 } }, title),
          h('span', { style: s.pill }, String(count)),
        ),
        desc ? h('div', { style: s.muted }, desc) : null,
      )
    }

    function SuggestTab({ data, reload }) {
      const rows = (data && data.suggestions) || []
      const requests = (data && data.requests) || []
      const contributions = (data && data.contributions) || []
      const [msg, setMsg] = React.useState('')
      const decideContribution = (id, status) => {
        setMsg('')
        request('contribute-decide', { method: 'POST', body: { id, status } })
          .then((res) => { setMsg(res.message || '已处理'); reload() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      const decide = (id, status) => {
        setMsg('')
        request('decide', { method: 'POST', body: { id, status } })
          .then(() => { setMsg('已处理'); reload() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      const decideRequest = (id, status) => {
        setMsg('')
        request('request-decide', { method: 'POST', body: { id, status } })
          .then(() => { setMsg('已处理'); reload() })
          .catch((err) => setMsg('❌ ' + String((err && err.message) || err)))
      }
      const toolLabel = {
        suite_agent_create: '新增智能体', suite_agent_update: '修改智能体', suite_agent_remove: '删除智能体',
        suite_agent_remove_many: '批量删除智能体', suite_agent_clone: '复制智能体', suite_agent_import: '导入智能体',
        suite_agent_reorder: '调整顺序', suite_agent_install: '安装智能体', suite_agent_uninstall: '卸载智能体',
        workflow_create: '新建/覆盖工作流', workflow_remove: '删除工作流', workflow_import: '导入工作流', workflow_rollback: '回滚工作流',
        kb_create: '新建知识库', kb_add: '写知识条目', kb_update: '改知识条目', kb_archive: '归档条目',
        kb_restore: '恢复条目', kb_delete: '删除条目', kb_import: '导入知识库', kb_rename_category: '改分类名',
      }
      const pendingReq = requests.filter((item) => item.status === 'pending')
      const pendingContrib = contributions.filter((item) => item.status === 'pending')
      const cardTop = { borderTop: '1px solid ' + T.lineSoft, paddingTop: 8, marginTop: 8 }
      return h('div', null,
        h('div', { style: s.card },
          h(PanelHead, { title: '同事提交的成果', count: pendingContrib.length, desc: '同事把他那边新建/改过的智能体、工作流、知识库提交上来。批准即写进主库并升版本，同事端下次 sync 会看到。' }),
          contributions.length === 0
            ? h('div', { style: s.empty }, '还没有人提交成果。')
            : contributions.slice(0, 20).map((item) => h('div', { key: item.id, style: cardTop },
                h('div', { style: { ...s.row, marginBottom: 2 } },
                  h(StatusPill, { status: item.status }),
                  h(KindPill, { kind: item.kind }),
                  h('span', { style: { fontWeight: 600 } }, item.title || item.key),
                  h('span', { style: s.muted }, (item.action === 'update' ? '修改' : '新增') + ' · ' + (item.from || '同事')),
                ),
                item.applyMessage ? h('div', { style: s.muted }, item.applyMessage) : null,
                h('details', { style: { marginTop: 4 } },
                  h('summary', { style: { cursor: 'pointer', fontSize: 12, opacity: 0.7 } }, '看内容'),
                  h('pre', { style: s.pre }, JSON.stringify(item.payload, null, 2)),
                ),
                item.status === 'pending'
                  ? h(ApproveRow, { onApprove: () => decideContribution(item.id, 'approved'), onReject: () => decideContribution(item.id, 'rejected'), approveText: '批准并写入主库' })
                  : null,
              )),
        ),
        h('div', { style: s.card },
          h(PanelHead, { title: '远程写操作申请', count: pendingReq.length, desc: '同事在他机器上新建/修改智能体、工作流、知识库时，会先提交到这里；批准后他用同样的参数重试才放行。' }),
          requests.length === 0
            ? h('div', { style: s.empty }, '还没有远程申请。')
            : requests.slice(0, 20).map((item) => h('div', { key: item.id, style: cardTop },
                h('div', { style: { ...s.row, marginBottom: 2 } },
                  h(StatusPill, { status: item.status }),
                  h('span', { style: { fontWeight: 600 } }, toolLabel[item.tool] || item.tool),
                  h('span', { style: s.muted }, (item.from || '同事') + ' · ' + String(item.at).slice(0, 16)),
                ),
                h('div', { style: { ...s.mono, opacity: 0.55 } }, '签名 ' + String(item.signature || '').slice(0, 12) + ' · ' + String(item.id)),
                item.status === 'pending'
                  ? h(ApproveRow, { onApprove: () => decideRequest(item.id, 'approved'), onReject: () => decideRequest(item.id, 'rejected') })
                  : null,
              )),
        ),
        h('div', { style: s.card },
          h(PanelHead, { title: '变更建议', count: rows.length, desc: '' }),
          rows.length === 0
            ? h('div', { style: s.empty }, '同事还没提建议。')
            : rows.map((item) => h('div', { key: item.id, style: cardTop },
                h('div', { style: { ...s.row, marginBottom: 2 } },
                  h(StatusPill, { status: item.status }),
                  h('span', { style: { fontWeight: 600 } }, item.kind + '/' + item.key),
                  h('span', { style: s.muted }, item.from + ' · ' + String(item.at).slice(0, 16)),
                ),
                h('div', { style: { fontSize: 13, whiteSpace: 'pre-wrap' } }, item.text),
                item.status === 'pending'
                  ? h(ApproveRow, { onApprove: () => decide(item.id, 'accepted'), onReject: () => decide(item.id, 'rejected'), approveText: '接受' })
                  : null,
              )),
        ),
        msgLine(msg),
      )
    }
    function Panel(props) {
      const { data, error, reload } = props
      const [paletteOpen, setPaletteOpen] = React.useState(false)
      React.useEffect(() => {
        ensureWorkbenchCss()
        const onKey = (e) => {
          const key = String(e.key || '').toLowerCase()
          if (key === 'k' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            setPaletteOpen((v) => !v)
          } else if (e.key === 'Escape') {
            setPaletteOpen(false)
          }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [])
      const tab = props.tab || 'hub'
      const moduleId = props.module || 'dsh-suite-hub'
      const registry = hubRegistry()
      const moduleBtn = (item) =>
        h('button', { key: item.id, className: moduleId === item.id ? 'wb-tab wb-tab-on' : 'wb-tab', style: moduleId === item.id ? s.tabOn : s.tab, onClick: () => props.onModule(item.id) }, item.label)
      const tabBtn = (key, text, badge) =>
        h('button', { key, className: tab === key ? 'wb-tab wb-tab-on' : 'wb-tab', style: tab === key ? s.tabOn : s.tab, onClick: () => props.onTab(key) },
          text,
          badge ? h('span', { style: { ...s.pillHot, marginLeft: 6, fontSize: 10.5 } }, String(badge)) : null,
        )
      const pendingSuggest = ((data && data.suggestions) || []).filter((item) => item.status === 'pending').length
      const pendingReq = ((data && data.requests) || []).filter((item) => item.status === 'pending').length
      const pendingContrib = ((data && data.contributions) || []).filter((item) => item.status === 'pending').length
      const pendingAll = pendingSuggest + pendingReq + pendingContrib
      const remotePending = (data && data.remotePending) || { checkedAt: '', hub: '', count: 0, fresh: 0, items: [] }
      const hubInfo = (data && data.hub) || {}
      const running = Boolean(data && data.running)
      /* team-workbench-dynamic-panels：别的插件登记面板后立刻重渲染页签 */
      const [, bumpModules] = React.useState(0)
      React.useEffect(() => {
        const box = hubRegistry()
        const fn = () => bumpModules((n) => n + 1)
        box.listeners.push(fn)
        return () => { box.listeners = box.listeners.filter((item) => item !== fn) }
      }, [])
      const Component = registry.panels[moduleId] ? registry.panels[moduleId].Component : null

      const commandItems = moduleList().map((item) => ({
        key: 'panel:' + item.id,
        group: '面板',
        label: item.label,
        hint: item.id === 'dsh-suite-hub' ? '枢纽' : '打开面板',
        run: () => props.onModule(item.id),
      })).concat([
        { key: 'hub:overview', group: '枢纽页面', label: '总览', hint: '五个插件状态', run: () => { props.onModule('dsh-suite-hub'); props.onTab('overview') } },
        { key: 'hub:hub', group: '枢纽页面', label: '枢纽', hint: '配置 / 配对 / 令牌', run: () => { props.onModule('dsh-suite-hub'); props.onTab('hub') } },
        { key: 'hub:publish', group: '枢纽页面', label: '发布', hint: '把本机资产发布出去', run: () => { props.onModule('dsh-suite-hub'); props.onTab('publish') } },
        { key: 'hub:consumer', group: '枢纽页面', label: '使用方', hint: '连到同事的枢纽', run: () => { props.onModule('dsh-suite-hub'); props.onTab('consumer') } },
        { key: 'hub:suggest', group: '枢纽页面', label: '建议', hint: '变更建议与待审批', run: () => { props.onModule('dsh-suite-hub'); props.onTab('suggest') } },
        { key: 'action:reload', group: '操作', label: '刷新状态', hint: '重新读取', run: () => reload() },
      ])
      const paired = Boolean(data && data.consumer && data.consumer.paired)
      React.useEffect(() => {
        // 心跳挂在外壳上：只要工作台开着就在测，不依赖当前停在哪一页签，
        // 主机端的「已配对设备」才看得到真实的在线/离线。
        if (!paired) return undefined
        const tick = () => { request('test-peer', { method: 'POST', body: {} }).catch(() => undefined) }
        const peek = () => {
          // 顺手对一次清单：外壳上的红点读的是 state，而 state 只读 sync 的缓存。
          request('sync', { method: 'POST', body: {} })
            .then(() => reload())
            .catch(() => undefined)
        }
        tick()
        peek()
        const timer = setInterval(() => { tick(); peek() }, 60000)
        return () => clearInterval(timer)
      }, [paired])

      const hubBody = () =>
        h('div', null,
          h('div', { style: { ...s.tabs, flexWrap: 'wrap', marginBottom: 10 }, role: 'tablist' },
            tabBtn('overview', '总览'),
            tabBtn('hub', '枢纽'),
            tabBtn('publish', '发布'),
            tabBtn('consumer', '使用方', remotePending.count),
            tabBtn('suggest', '建议', pendingAll),
          ),
          remotePending.count > 0
            ? h('div', { style: { ...s.warn, marginBottom: 10 } },
                '主机有新内容 ' + String(remotePending.count) + ' 项（新增 ' + String(remotePending.fresh) + ' / 更新 ' + String(remotePending.count - remotePending.fresh) + '）',
                (remotePending.items || []).length > 0
                  ? h('span', null, '：' + remotePending.items.map((row) => row.title).join('、'))
                  : null,
                h('button', { style: { ...s.btn, marginLeft: 8 }, onClick: () => props.onTab('consumer') }, '去拉取'),
              )
            : null,
          error !== '' && tab !== 'overview'
            ? h('div', { style: s.card },
                h('strong', null, '读不到枢纽状态'),
                h('div', { style: s.bad }, error),
                h('div', { style: s.muted }, 'Host 接口：' + API + 'state'),
                h('button', { style: s.btn, onClick: reload }, '重试'),
              )
            : null,
          !data && error === '' ? h('div', { style: s.empty }, '正在读取枢纽状态…') : null,
          data && tab === 'overview' ? h(OverviewTab) : null,
          data && tab === 'hub' ? h('div', null,
            h(ConfigCard, { data, reload }),
            h(PairCard, { reload }),
            h(TokensCard, { data, reload }),
            h(AssetsCard, { data }),
            h(AuditCard, { data }),
          ) : null,
          data && tab === 'publish' ? h(PublishTab, { data, reload }) : null,
          data && tab === 'consumer' ? h(ConsumerTab, { data, reload }) : null,
          data && tab === 'suggest' ? h(SuggestTab, { data, reload }) : null,
        )

      return h(
        'div',
        { className: 'wb-root', style: { display: 'flex', flexDirection: 'column', minHeight: '100vh', padding: '10px 12px 12px', boxSizing: 'border-box' } },
        h(
          'div',
          { className: 'wb-header', style: { ...GLASS, padding: '12px 16px 8px', fontSize: 13, flex: '0 0 auto', overflow: 'visible' } },
          data ? h(StaleBanner, { build: data.build }) : null,
          h(
            'div',
            { style: { ...s.row, flexWrap: 'wrap', rowGap: 6, marginBottom: 2 } },
            h(
              'div',
              { style: { flex: '1 1 240px', minWidth: 0 } },
              h(
                'div',
                { style: { display: 'flex', alignItems: 'center', gap: 9, fontSize: 16, fontWeight: 700, lineHeight: 1.3, letterSpacing: '-0.01em' } },
                h('span', { 'aria-hidden': 'true', style: { width: 20, height: 20, borderRadius: 6, background: 'linear-gradient(135deg, #5e6ad2, #8b5cf6)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 11, fontWeight: 700, flex: '0 0 auto' } }, 'W'),
                '我的工作台',
              ),
              h(
                'div',
                { style: { fontFamily: T.mono, fontSize: 11, opacity: 0.5, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                '一处进出 · 按 Ctrl K 快速跳转'
                  + (data && running ? ' · 枢纽监听 ' + (hubInfo.bind || '127.0.0.1') + ':' + (hubInfo.port || 4318) : ''),
              ),
            ),
            pendingAll > 0 ? h('span', { style: { ...s.pillHot, flex: '0 0 auto' } }, '待处理 ' + pendingAll) : null,
            h('button', { className: 'wb-btn', style: { ...s.btn, flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', gap: 6 }, onClick: () => setPaletteOpen(true) }, '命令', h('span', { className: 'wb-kbd' }, 'Ctrl K')),
            h('button', { className: 'wb-btn', style: { ...s.btn, flex: '0 0 auto' }, onClick: reload }, '刷新'),
          ),
          h(
            'div',
            { style: { ...s.tabs, flexWrap: 'wrap', marginBottom: 6 }, role: 'tablist' },
            moduleList().map(moduleBtn),
          ),
        ),
        h(
          'div',
          { className: 'wb-pane', style: { ...pane, paddingTop: 12, paddingLeft: 2, paddingRight: 6, marginRight: -6 } },
          moduleId === 'dsh-suite-hub'
            ? hubBody()
            : Component
              ? h(Component, { key: moduleId })
              : h('div', { style: s.empty }, '这个面板还没加载出来：对应的插件可能没启用，或刚改完还没刷新。'),
        ),
        h(CommandPalette, { open: paletteOpen, items: commandItems, onClose: () => setPaletteOpen(false) }),
      )
    }

    function StatCard({ label, value, hint, tone }) {
      return h('div', { style: { border: '1px solid ' + T.line, borderRadius: 10, padding: '10px 12px', background: T.softer, minWidth: 0 } },
        h('div', { style: { fontSize: 11, opacity: 0.6, marginBottom: 2 } }, label),
        h('div', { style: { fontSize: 20, fontWeight: 700, lineHeight: 1.2, color: tone || 'inherit' } }, String(value)),
        hint ? h('div', { style: { fontSize: 11, opacity: 0.55, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, hint) : null,
      )
    }

    // 总览：五个插件各一句话状态（各拉各的 /state，接口都只读）
    function OverviewTab() {
      const plugins = [
        { id: 'dsh-suite-collab', label: '协同层', tab: '审批与门禁' },
        { id: 'dsh-suite-kb', label: '知识库', tab: '条目与索引' },
        { id: 'dsh-suite-workflow', label: '工作流', tab: '流程与运行' },
        { id: 'dsh-suite-agent', label: '智能体', tab: '预设与工具包' },
        { id: 'dsh-suite-hub', label: '枢纽', tab: '发布与使用方' },
      ]
      const [states, setStates] = React.useState({})
      React.useEffect(() => {
        let alive = true
        plugins.forEach((item) => {
          fetch('api/' + item.id + '/state')
            .then((res) => res.json())
            .then((payload) => { if (alive) setStates((prev) => ({ ...prev, [item.id]: payload })) })
            .catch(() => { if (alive) setStates((prev) => ({ ...prev, [item.id]: null })) })
        })
        return () => { alive = false }
      }, [])

      function summaryOf(id, payload) {
        if (payload === undefined) return '正在读取…'
        if (payload === null) return '读不到（插件没装或没启用）'
        if (id === 'dsh-suite-collab') {
          const pending = (payload.approvals && payload.approvals.counts && payload.approvals.counts.pending) || 0
          const role = (payload.identity && (payload.identity.role || '未配置')) || '未配置'
          return '角色 ' + role + ' · 待审批 ' + pending + ' · 拒绝 ' + ((payload.denials || []).length)
        }
        if (id === 'dsh-suite-kb') {
          const counts = payload.counts || {}
          return (payload.bound ? String(payload.config && payload.config.root) : '未绑定库根') + ' · ' + (counts.entries || 0) + ' 篇 / ' + (counts.categories || 0) + ' 类' + (counts.archived ? ' · 归档 ' + counts.archived : '') + ' · ' + ((payload.config && payload.config.permissions) || '')
        }
        if (id === 'dsh-suite-workflow') {
          const current = payload.current
          return (payload.workflows || []).length + ' 条流程 · ' + (current ? '运行中 ' + current.workflowName + '（' + current.progress + '）' : '当前没有运行') + ((payload.runningRuns || []).length > 1 ? ' · 并行 ' + (payload.runningRuns || []).length : '')
        }
        if (id === 'dsh-suite-agent') {
          const counts = payload.counts || {}
          return (counts.total || (payload.presets || []).length) + ' 个预设 · 已安装 ' + (counts.installed || 0) + ' · 共享 ' + (counts.shared || 0) + (counts.broken ? ' · 异常 ' + counts.broken : '')
        }
        const hub = payload.hub || {}
        return (payload.running ? '监听 ' + hub.bind + ':' + hub.port : '未启动') + ' · 资产 ' + ((payload.assets || []).length) + ' · 已配对 ' + ((payload.tokens || []).length)
      }

      function statusOf(id, payload) {
        if (payload === undefined) return { text: '读取中', ok: false }
        if (payload === null) return { text: '未启用', ok: false }
        if (id === 'dsh-suite-hub') return { text: payload.running ? '监听中' : '未启动', ok: Boolean(payload.running) }
        return { text: '已接入', ok: true }
      }

      return h('div', null,
        h('p', { style: { ...s.muted, marginTop: 0 } }, '五个插件各自的状态。哪一项显示「读不到」，说明那个插件没装或没启用。'),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 } },
          plugins.map((item) => {
            const payload = states[item.id]
            const status = statusOf(item.id, payload)
            return h('div', { key: item.id, style: { ...s.card, margin: 0, background: T.surface } },
              h('div', { style: { ...s.row, marginBottom: 4, flexWrap: 'nowrap' } },
                h('span', { style: { fontWeight: 700, fontSize: 13.5 } }, item.label),
                h('span', {
                  style: {
                    ...s.pill,
                    fontSize: 10.5,
                    color: status.ok ? '#16a34a' : 'inherit',
                    borderColor: status.ok ? 'rgba(22,163,74,0.5)' : T.line,
                    marginLeft: 'auto',
                  },
                }, status.text),
              ),
              h('div', { style: { fontSize: 12, lineHeight: 1.6, opacity: 0.8, wordBreak: 'break-all', marginBottom: 6, minHeight: 34 } }, summaryOf(item.id, payload)),
              h('div', { style: { ...s.mono, opacity: 0.5 } }, item.id),
            )
          }),
        ),
        h('p', { style: { ...s.muted, marginTop: 10 } }, '端口 / 绑定 / 令牌在「枢纽」页；审批在「协同审批」面板；知识库、工作流、智能体各自有侧栏入口。'),
      )
    }
    // 渲染兜底：任何子组件抛错时显示原因，而不是整块空白
    // 宿主里跑的是旧代码时给出的提示（重复注册会让旧 handler 继续服务，rebuild 后不重载就看不到新行为）
    function StaleBanner({ build }) {
      if (!build || !build.stale) return null
      return h(
        'div',
        {
          style: {
            border: '1px solid rgba(217,83,79,0.6)',
            background: 'rgba(217,83,79,0.10)',
            borderRadius: 8,
            padding: '8px 10px',
            marginBottom: 10,
            fontSize: 12,
          },
        },
        h('strong', null, '宿主里跑的是旧代码。'),
        ' 磁盘上的版本（' + build.onDisk + '）比载入的（' + build.loaded + '）新——接口和界面都还是旧的。到「插件」页把这个插件关再开，或重启 DSH。',
      )
    }

    class Safe extends React.Component {
      constructor(props) {
        super(props)
        this.state = { err: '' }
      }
      static getDerivedStateFromError(error) {
        return { err: String((error && error.message) || error) }
      }
      render() {
        if (this.state.err !== '') {
          return h('div', { style: { padding: 12, border: '1px solid rgba(127,127,127,0.3)', borderRadius: 8 } },
            h('strong', { style: { color: '#c0392b' } }, '面板渲染出错'),
            h('div', { style: { fontSize: 12, opacity: 0.75, marginTop: 4 } }, this.state.err),
            h('button', { style: { marginTop: 8 }, onClick: () => this.setState({ err: '' }) }, '重试'),
          )
        }
        return this.props.children
      }
    }

    function HubGuard() {
      return h(Safe, null, h(HubPanel))
    }

    function HubPanel() {
      const { data, error, reload } = useHub()
      const [tab, setTab] = React.useState('hub')
      const [moduleId, setModuleId] = React.useState('dsh-suite-hub')
      const [, bump] = React.useState(0)
      React.useEffect(() => {
        const box = hubRegistry()
        const fn = () => bump((n) => n + 1)
        box.listeners.push(fn)
        return () => {
          box.listeners = box.listeners.filter((item) => item !== fn)
        }
      }, [])
      return h(Panel, { data, error, reload, tab, onTab: setTab, module: moduleId, onModule: setModuleId })
    }

    function SettingsSection() {
      const { data, error, reload } = useHub()
      return h('div', { style: { padding: '4px 2px' } }, h(Header, { data }), h('div', { style: { marginTop: 10 } }, h(ConfigCard, { data, reload })), h(TokensCard, { data, reload }))
    }

    // 侧栏图标兼职「全局红点」：每 20 秒拉一次本机状态，有建议 / 远程申请 / 待入库成果就点红点。
    // 不放 hooks 到条件分支里（那会让 React 抛 hooks 顺序错误、整块面板白屏——之前 collab 踩过）。
    function PanelIcon(props) {
      const size = (props && props.size) || 20
      const [pending, setPending] = React.useState(0)
      React.useEffect(() => {
        let alive = true
        const tick = () => {
          fetch(API + 'state', { headers: { accept: 'application/json' } })
            .then((res) => (res.ok ? res.json() : undefined))
            .then((data) => {
              if (!alive || data === undefined) return
              const count = (list) => (list || []).filter((item) => item.status === 'pending').length
              setPending(count(data.suggestions) + count(data.requests) + count(data.contributions))
            })
            .catch(() => undefined)
        }
        tick()
        const timer = setInterval(tick, 20000)
        return () => {
          alive = false
          clearInterval(timer)
        }
      }, [])
      const svg = h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' },
        h('circle', { cx: 12, cy: 12, r: 3 }),
        h('path', { d: 'M12 3v6M12 15v6M3 12h6M15 12h6' }),
        h('circle', { cx: 12, cy: 3, r: 1.6, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 12, cy: 21, r: 1.6, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 3, cy: 12, r: 1.6, fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 21, cy: 12, r: 1.6, fill: 'currentColor', stroke: 'none' }),
      )
      if (pending === 0) return svg
      return h('span', { style: { position: 'relative', display: 'inline-flex' } },
        svg,
        h('span', {
          style: { position: 'absolute', top: -4, right: -6, minWidth: 14, height: 14, borderRadius: 7, background: '#e11d48', color: '#fff', fontSize: 9, lineHeight: '14px', textAlign: 'center', padding: '0 3px' },
        }, pending > 99 ? '99+' : String(pending)),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({ name: 'sidebar.panellist', id: ID, order: 30, label: () => LABEL }, PanelIcon),
        )
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: ID }, HubGuard),
        )
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: ID, order: 44, label: () => SETTINGS_LABEL }, SettingsSection),
        )
      },
    }
}
// ===== merged from dsh-suite-team =====
function suiteFactory_team(require) {
    const React = require('react')
    const h = React.createElement

    const ID = 'dsh-suite-team'
    const LABEL = '团队库'
    const BASE = 'api/' + ID

    async function call(path, body) {
      const init =
        body === undefined
          ? { headers: { accept: 'application/json' } }
          : {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(body),
            }
      const res = await fetch(BASE + '/' + path, init)
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.ok === false) throw new Error(data.message || 'HTTP ' + res.status)
      return data
    }

    const s = {
      wrap: { padding: 8, fontSize: 13, color: 'var(--dsh-text, #1f2328)' },
      head: { display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 },
      title: { fontSize: 17, fontWeight: 700, lineHeight: 1.3 },
      muted: { color: 'var(--dsh-text-muted, #7d8590)', fontSize: 12 },
      row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
      btn: {
        padding: '5px 12px',
        fontSize: 12.5,
        border: '1px solid var(--dsh-border, #d0d7de)',
        borderRadius: 6,
        background: 'var(--dsh-surface, #fff)',
        cursor: 'pointer',
      },
      btnMain: {
        padding: '5px 12px',
        fontSize: 12.5,
        border: '1px solid #2563eb',
        borderRadius: 6,
        background: '#2563eb',
        color: '#fff',
        cursor: 'pointer',
      },
      btnOff: { opacity: 0.45, cursor: 'not-allowed' },
      grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8, margin: '10px 0' },
      card: {
        border: '1px solid var(--dsh-border, #d0d7de)',
        borderRadius: 8,
        padding: '9px 11px',
        cursor: 'pointer',
        background: 'var(--dsh-surface, #fff)',
      },
      cardOn: {
        border: '1px solid #2563eb',
        borderRadius: 8,
        padding: '9px 11px',
        cursor: 'pointer',
        background: 'rgba(37,99,235,0.06)',
      },
      zoneName: { fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 },
      pill: {
        fontSize: 10.5,
        padding: '1px 6px',
        borderRadius: 10,
        background: 'rgba(37,99,235,0.10)',
        color: '#2563eb',
      },
      pillWarn: {
        fontSize: 10.5,
        padding: '1px 6px',
        borderRadius: 10,
        background: 'rgba(217,72,15,0.12)',
        color: '#d9480f',
      },
      pillGray: {
        fontSize: 10.5,
        padding: '1px 6px',
        borderRadius: 10,
        background: 'rgba(125,133,144,0.14)',
        color: '#7d8590',
      },
      list: {
        border: '1px solid var(--dsh-border, #d0d7de)',
        borderRadius: 8,
        maxHeight: 320,
        overflow: 'auto',
        marginTop: 8,
      },
      item: {
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        padding: '6px 10px',
        borderBottom: '1px solid var(--dsh-border-weak, #eaeef2)',
        fontSize: 12.5,
      },
      mono: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 11.5 },
      warn: { color: '#d9480f', fontSize: 12, marginTop: 6 },
      okbox: {
        marginTop: 10,
        padding: '8px 10px',
        border: '1px solid rgba(26,127,55,0.35)',
        borderRadius: 8,
        background: 'rgba(26,127,55,0.06)',
        fontSize: 12,
      },
    }

    function fmtSize(bytes) {
      if (bytes < 1024) return bytes + ' B'
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
      return (bytes / 1024 / 1024).toFixed(1) + ' MB'
    }

    function fmtDay(iso) {
      if (!iso) return '—'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return '—'
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
    }

    function Panel() {
      const [state, setState] = React.useState(null)
      const [zone, setZone] = React.useState('')
      const [picked, setPicked] = React.useState({})
      const [busy, setBusy] = React.useState('')
      const [result, setResult] = React.useState(null)
      const [error, setError] = React.useState('')

      const load = () => {
        setError('')
        return call('state')
          .then((next) => {
            setState(next)
            if (next.bound && (zone === '' || !next.zones.some((row) => row.zone === zone))) {
              const first = next.zones.find((row) => row.inboxCount > 0) || next.zones[0]
              setZone(first ? first.zone : '')
            }
          })
          .catch((err) => setError(err.message))
      }

      React.useEffect(() => {
        load()
      }, [])

      const current = state && state.bound ? state.zones.find((row) => row.zone === zone) : null
      const selected = Object.keys(picked).filter((key) => picked[key])
      const toggle = (rel) => setPicked((prev) => ({ ...prev, [rel]: !prev[rel] }))
      const zoneFiles = current ? current.inbox.map((row) => row.rel) : []
      const allPicked = zoneFiles.length > 0 && zoneFiles.every((rel) => picked[rel])

      const toggleAll = () => {
        const next = { ...picked }
        zoneFiles.forEach((rel) => {
          next[rel] = !allPicked
        })
        setPicked(next)
      }

      const run = (action) => {
        if (selected.length === 0 || busy !== '') return
        setBusy(action)
        setResult(null)
        setError('')
        call(action === 'draft' ? 'draft' : 'promote', { zone, files: selected })
          .then((data) => {
            setResult({ action, data })
            setPicked({})
            if (data.state) setState(data.state)
          })
          .catch((err) => setError(err.message))
          .finally(() => setBusy(''))
      }

      if (state === null) {
        return h('div', { style: s.wrap }, error ? h('div', { style: s.warn }, error) : h('div', { style: s.muted }, '读取中…'))
      }

      if (!state.bound) {
        return h(
          'div',
          { style: s.wrap },
          h('div', { style: s.head }, h('div', { style: s.title }, LABEL)),
          h('div', { style: s.muted }, state.message || '还没绑定知识库'),
          h(
            'div',
            { style: { ...s.muted, marginTop: 8 } },
            '先在「知识库」面板里建库（kb_create），这里会自动读到同一个库根，不用重复配置。',
          ),
        )
      }

      const zoneCard = (row) =>
        h(
          'div',
          {
            key: row.zone,
            style: row.zone === zone ? s.cardOn : s.card,
            onClick: () => {
              setZone(row.zone)
              setPicked({})
              setResult(null)
            },
          },
          h(
            'div',
            { style: s.zoneName },
            row.zone,
            row.private ? h('span', { style: s.pillGray }, '含私有区') : null,
            row.staleCount > 0 ? h('span', { style: s.pillWarn }, '积压 ' + row.staleCount) : null,
          ),
          h(
            'div',
            { style: { ...s.muted, marginTop: 4 } },
            String(row.entries) + ' 篇 · 更新 ' + fmtDay(row.updatedAt),
          ),
          h(
            'div',
            { style: { ...s.muted, marginTop: 2 } },
            row.inboxCount === 0 ? '投放口空' : '待整理 ' + row.inboxCount + ' 个文件',
          ),
        )

      const fileRow = (item) =>
        h(
          'label',
          { key: item.rel, style: { ...s.item, cursor: 'pointer' } },
          h('input', {
            type: 'checkbox',
            checked: Boolean(picked[item.rel]),
            onChange: () => toggle(item.rel),
          }),
          h('span', { style: { flex: 1, ...s.mono } }, item.rel),
          h('span', { style: s.muted }, fmtSize(item.size)),
          item.ageDays >= 30
            ? h('span', { style: s.pillWarn }, item.ageDays + ' 天')
            : h('span', { style: s.muted }, item.ageDays + ' 天'),
        )

      return h(
        'div',
        { style: s.wrap },
        h(
          'div',
          { style: s.head },
          h('div', { style: s.title }, LABEL),
          h('span', { style: s.pill }, String(state.totals.entries) + ' 篇'),
          state.totals.inbox > 0 ? h('span', { style: s.pillWarn }, '待整理 ' + state.totals.inbox) : null,
          h('span', { style: { ...s.muted, marginLeft: 'auto' } }, state.root),
          h('button', { style: s.btn, onClick: load, disabled: busy !== '' }, '刷新'),
        ),
        h('div', { style: s.grid }, state.zones.map(zoneCard)),

        !current
          ? null
          : h(
              'div',
              null,
              h(
                'div',
                { style: { ...s.row, marginTop: 4 } },
                h('div', { style: { fontWeight: 600 } }, current.zone + ' · 投放口'),
                h('span', { style: s.muted }, '_inbox/' + current.zone + '/'),
                current.inbox.length > 0
                  ? h('button', { style: s.btn, onClick: toggleAll }, allPicked ? '取消全选' : '全选')
                  : null,
              ),
              current.inbox.length === 0
                ? h('div', { style: { ...s.muted, marginTop: 8 } }, '这个分区没有待整理的文件。把 Word/PDF/截图丢进 _inbox/' + current.zone + '/ 就会出现在这里。')
                : h(
                    'div',
                    null,
                    h('div', { style: s.list }, current.inbox.map(fileRow)),
                    h(
                      'div',
                      { style: { ...s.row, marginTop: 10 } },
                      h(
                        'button',
                        {
                          style: selected.length === 0 || busy !== '' ? { ...s.btnMain, ...s.btnOff } : s.btnMain,
                          onClick: () => run('draft'),
                          disabled: selected.length === 0 || busy !== '',
                        },
                        busy === 'draft' ? '生成中…' : '生成条目草稿（' + selected.length + '）',
                      ),
                      h(
                        'button',
                        {
                          style: selected.length === 0 || busy !== '' ? { ...s.btn, ...s.btnOff } : s.btn,
                          onClick: () => run('promote'),
                          disabled: selected.length === 0 || busy !== '',
                        },
                        busy === 'promote' ? '归档中…' : '原文件归档到 _done',
                      ),
                      h('span', { style: s.muted }, '草稿写进 ' + current.zone + '/，原文件不删只挪走'),
                    ),
                  ),
            ),

        error ? h('div', { style: s.warn }, error) : null,

        result && result.action === 'draft'
          ? h(
              'div',
              { style: s.okbox },
              h('div', { style: { fontWeight: 600, marginBottom: 4 } }, '已生成 ' + String(result.data.drafts.length) + ' 篇草稿'),
              result.data.drafts.map((row) =>
                h('div', { key: row.target, style: s.mono }, row.target + '  ←  ' + row.file),
              ),
              (result.data.failed || []).length > 0
                ? h('div', { style: s.warn }, '失败 ' + String(result.data.failed.length) + ' 个：' + result.data.failed.map((row) => row.file + '（' + row.message + '）').join('、'))
                : null,
              h('div', { style: { ...s.muted, marginTop: 4 } }, '草稿里 TODO 的地方要守库人补，补完删掉 status: 草稿 这一行。'),
            )
          : null,

        result && result.action === 'promote'
          ? h(
              'div',
              { style: s.okbox },
              h('div', { style: { fontWeight: 600, marginBottom: 4 } }, '已归档 ' + String(result.data.moved.length) + ' 个原文件'),
              result.data.moved.map((row) => h('div', { key: row.file, style: s.mono }, row.file + '  →  ' + row.movedTo)),
            )
          : null,
      )
    }

    function Section() {
      const [state, setState] = React.useState(null)
      React.useEffect(() => {
        call('state')
          .then(setState)
          .catch(() => {})
      }, [])
      return h(
        'div',
        { style: { padding: 8, fontSize: 13 } },
        h('div', { style: { fontWeight: 600, marginBottom: 6 } }, LABEL),
        h(
          'div',
          { style: s.muted },
          state && state.bound
            ? state.root + ' · ' + state.zones.length + ' 个分区 · 投放口待整理 ' + state.totals.inbox
            : '未绑定库（跟随知识库面板）',
        ),
      )
    }

    /* ---- 工作台注册表：本面板登记到全局表，由「我的工作台」统一呈现 ---- */
    const WORKBENCH_KEY = '__DSH_SUITE_WORKBENCH__'
    function workbenchRegistry() {
      return (globalThis[WORKBENCH_KEY] = globalThis[WORKBENCH_KEY] || { panels: {}, listeners: [] })
    }
    function registerWorkbenchPanel(entry) {
      const box = workbenchRegistry()
      box.panels[entry.id] = entry
      box.listeners.slice().forEach((fn) => {
        try {
          fn(entry)
        } catch (err) {
          /* 订阅方自己兜错 */
        }
      })
    }

    registerWorkbenchPanel({ id: ID, label: LABEL, order: 44, Component: Panel })

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: ID, order: 44, label: () => LABEL }, Section),
        )
      },
    }
}
// ===== merged from dsh-suite-daily =====
function suiteFactory_daily(require) {
    const React = require('react')
    const h = React.createElement

    const ID = 'dsh-suite-daily'
    const LABEL = '工作日报'
    const BASE = 'api/' + ID

    async function api(path, body) {
      const init =
        body === undefined
          ? { headers: { accept: 'application/json' } }
          : {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(body),
            }
      const res = await fetch(BASE + '/' + path, init)
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.ok === false) throw new Error(data.message || 'HTTP ' + res.status)
      return data
    }

    function pad2(n) {
      return String(n).padStart(2, '0')
    }
    function todayStr() {
      const d = new Date()
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
    }
    function monthStr() {
      return todayStr().slice(0, 7)
    }
    function hhmm() {
      const d = new Date()
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes())
    }
    function fmtIso(iso) {
      if (!iso) return '—'
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return '—'
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes())
    }
    function fmtDate(str) {
      return typeof str === 'string' && str.length >= 10 ? str.slice(5) : str || '—'
    }

    const T = {
      soft: 'rgba(127,127,127,0.08)',
      softer: 'rgba(127,127,127,0.05)',
      line: 'var(--dsw-alias-border-l2, rgba(127,127,127,0.22))',
      lineSoft: 'rgba(127,127,127,0.14)',
      text: 'var(--dsw-alias-text-l1, var(--dsw-alias-label-primary, #1f2328))',
      sub: 'var(--dsw-alias-text-l2, var(--dsw-alias-label-secondary, rgba(127,127,127,0.95)))',
      accent: 'var(--dsw-alias-brand-primary, #2563eb)',
      accentSoft: 'color-mix(in srgb, var(--dsw-alias-brand-primary, #2563eb) 12%, transparent)',
      ok: '#16a34a',
      warn: '#b45309',
      danger: '#dc2626',
      mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    }
    const FLAT = { appearance: 'none', WebkitAppearance: 'none', lineHeight: 1.45, fontFamily: 'inherit', font: 'inherit' }
    const s = {
      wrap: { fontSize: 13, lineHeight: 1.55, color: T.text, paddingBottom: 8 },
      head: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 },
      title: { fontSize: 15, fontWeight: 650 },
      muted: { color: T.sub, fontSize: 12 },
      row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 },
      card: { border: '1px solid ' + T.lineSoft, borderRadius: 12, padding: '12px 14px', marginBottom: 10, background: T.softer },
      input: { ...FLAT, padding: '6px 10px', borderRadius: 8, border: '1px solid ' + T.line, background: 'var(--dsw-alias-bg-layer-1, transparent)', color: 'inherit', fontSize: 12.5, outline: 'none', minWidth: 0, boxSizing: 'border-box' },
      area: { ...FLAT, padding: '8px 10px', borderRadius: 8, border: '1px solid ' + T.line, background: 'var(--dsw-alias-bg-layer-1, transparent)', color: 'inherit', fontSize: 12, outline: 'none', width: '100%', boxSizing: 'border-box', fontFamily: T.mono, resize: 'vertical' },
      btn: { ...FLAT, padding: '6px 12px', borderRadius: 8, border: '1px solid ' + T.line, background: 'var(--dsw-alias-bg-layer-1, transparent)', color: 'inherit', cursor: 'pointer', fontSize: 12.5, fontWeight: 500, whiteSpace: 'nowrap' },
      primary: { ...FLAT, padding: '6px 13px', borderRadius: 8, border: '1px solid transparent', background: T.accent, color: '#fff', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' },
      dangerBtn: { ...FLAT, padding: '4px 9px', borderRadius: 7, border: '1px solid ' + T.line, background: 'transparent', color: T.danger, cursor: 'pointer', fontSize: 12 },
      off: { opacity: 0.45, cursor: 'not-allowed' },
      tabs: { display: 'flex', gap: 2, flexWrap: 'wrap', padding: 4, borderRadius: 12, background: T.soft, border: '1px solid ' + T.lineSoft, marginBottom: 10 },
      tab: { ...FLAT, padding: '6px 14px', borderRadius: 8, border: '1px solid transparent', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12.5, fontWeight: 500, opacity: 0.72, whiteSpace: 'nowrap' },
      tabOn: { ...FLAT, padding: '6px 14px', borderRadius: 8, border: '1px solid ' + T.line, background: 'var(--dsw-alias-bg-layer-1, #fff)', color: T.accent, cursor: 'pointer', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', boxShadow: '0 1px 2px rgba(16,24,40,0.06)' },
      pill: { fontSize: 11, padding: '1px 8px', borderRadius: 999, border: '1px solid ' + T.line, whiteSpace: 'nowrap', display: 'inline-block' },
      pillOk: { fontSize: 11, padding: '1px 8px', borderRadius: 999, border: '1px solid rgba(22,163,74,0.4)', color: T.ok, background: 'rgba(22,163,74,0.08)', whiteSpace: 'nowrap', display: 'inline-block' },
      pillWarn: { fontSize: 11, padding: '1px 8px', borderRadius: 999, border: '1px solid rgba(217,119,6,0.4)', color: T.warn, background: 'rgba(217,119,6,0.08)', whiteSpace: 'nowrap', display: 'inline-block' },
      pillHot: { fontSize: 11, padding: '1px 8px', borderRadius: 999, border: '1px solid rgba(220,38,38,0.35)', color: T.danger, background: 'rgba(220,38,38,0.08)', whiteSpace: 'nowrap', display: 'inline-block' },
      banner: { padding: '9px 12px', borderRadius: 10, marginBottom: 10, fontSize: 12.5, border: '1px solid rgba(217,119,6,0.35)', background: 'rgba(217,119,6,0.08)', color: T.warn, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      okBanner: { padding: '9px 12px', borderRadius: 10, marginBottom: 10, fontSize: 12.5, border: '1px solid rgba(22,163,74,0.35)', background: 'rgba(22,163,74,0.07)', color: T.ok },
      err: { color: T.danger, fontSize: 12.5, margin: '6px 0' },
      item: { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 9, borderTop: '1px solid ' + T.lineSoft, flexWrap: 'wrap' },
      itemTitle: { flex: '1 1 180px', minWidth: 0 },
      tag: { fontSize: 10.5, padding: '0 6px', borderRadius: 5, background: T.soft, color: T.sub, whiteSpace: 'nowrap' },
      empty: { padding: '22px 16px', textAlign: 'center', color: T.sub, fontSize: 12.5, border: '1px dashed ' + T.lineSoft, borderRadius: 12 },
      grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 10 },
      table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
      th: { textAlign: 'left', padding: '7px 8px', borderBottom: '1px solid ' + T.line, fontWeight: 600, color: T.sub, whiteSpace: 'nowrap' },
      td: { padding: '7px 8px', borderBottom: '1px solid ' + T.lineSoft, verticalAlign: 'top' },
    }

    function TabButton({ on, label, onClick }) {
      return h('button', { style: on ? s.tabOn : s.tab, onClick }, label)
    }

    /* ------------------------------------------------------------ 今日计划 */

    function PlanEditor({ stateData, onSaved }) {
      const projects = stateData.projects || []
      const [rows, setRows] = React.useState(() => {
        const carried = stateData.carry || []
        if (carried.length > 0) {
          return carried.map((row) => ({ project: row.project || (projects[0] ? projects[0].id : ''), title: row.title, carriedFrom: row.carriedFrom || null }))
        }
        return [{ project: projects[0] ? projects[0].id : '', title: '', carriedFrom: null }]
      })
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')

      const setRow = (index, patch) => setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)))
      const addRow = () => setRows((prev) => prev.concat([{ project: projects[0] ? projects[0].id : '', title: '', carriedFrom: null }]))
      const removeRow = (index) => setRows((prev) => prev.filter((_, i) => i !== index))

      const submit = () => {
        const items = rows
          .map((row) => ({ project: row.project, title: (row.title || '').trim(), carriedFrom: row.carriedFrom || null }))
          .filter((row) => row.title !== '')
        if (items.length === 0) {
          setError('至少填一条今日计划')
          return
        }
        setBusy(true)
        setError('')
        api('plan', { date: stateData.date, items })
          .then((data) => onSaved(data.state || data))
          .catch((err) => setError(err.message))
          .finally(() => setBusy(false))
      }

      return h('div', { style: s.card },
        h('div', { style: s.row },
          h('div', { style: s.title }, '今日计划'),
          h('span', { style: s.muted }, stateData.date),
          stateData.carryEnabled && (stateData.carry || []).length > 0
            ? h('span', { style: s.pillWarn }, '已带入上个工作日未完成 ' + stateData.carry.length + ' 项')
            : null,
        ),
        rows.map((row, index) =>
          h('div', { key: index, style: { ...s.row, alignItems: 'flex-start' } },
            h('select', {
              style: { ...s.input, minWidth: 110, maxWidth: 180 },
              value: row.project || '',
              onChange: (event) => setRow(index, { project: event.target.value }),
            },
              projects.length === 0 ? h('option', { value: '' }, '未配置项目') : null,
              projects.map((p) => h('option', { key: p.id, value: p.id }, p.name || p.id)),
              row.project && !projects.some((p) => p.id === row.project)
                ? h('option', { value: row.project }, row.project)
                : null,
            ),
            h('input', {
              style: { ...s.input, flex: '1 1 220px', minWidth: 160 },
              placeholder: '今天要做什么（具体一点）',
              value: row.title,
              onChange: (event) => setRow(index, { title: event.target.value }),
              onKeyDown: (event) => { if (event.key === 'Enter') addRow() },
            }),
            row.carriedFrom ? h('span', { style: s.pillWarn }, '结转自 ' + fmtDate(row.carriedFrom)) : null,
            h('button', { style: s.dangerBtn, onClick: () => removeRow(index) }, '删除'),
          ),
        ),
        h('div', { style: s.row },
          h('button', { style: s.btn, onClick: addRow }, '＋ 添加事项'),
          h('button', {
            style: busy ? { ...s.primary, ...s.off } : s.primary,
            disabled: busy,
            onClick: submit,
          }, busy ? '提交中…' : '提交今日计划'),
          h('span', { style: s.muted }, '提交后今天随时可以勾选完成、填备注'),
        ),
        error ? h('div', { style: s.err }, error) : null,
      )
    }

    function PlanList({ stateData, onSaved }) {
      const record = stateData.record
      const [items, setItems] = React.useState(() => (record && record.items ? record.items : []))
      const [busy, setBusy] = React.useState('')
      const [error, setError] = React.useState('')
      const [saved, setSaved] = React.useState('')

      React.useEffect(() => {
        setItems(record && record.items ? record.items : [])
      }, [record && record.updatedAt])

      const projectName = (id) => {
        const found = (stateData.projects || []).find((p) => p.id === id)
        return found ? found.name || found.id : id || '—'
      }
      const patchItem = (id, patch) => setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
      const updatesOf = () => items.map((item) => ({ id: item.id, done: Boolean(item.done), note: item.note || '', exception: Boolean(item.exception) }))

      const save = (final) => {
        if (busy !== '') return
        setBusy(final ? 'final' : 'save')
        setError('')
        setSaved('')
        api('check', { date: stateData.date, updates: updatesOf(), final })
          .then((data) => {
            setSaved(final ? '已提交下班核对' : '进度已保存')
            onSaved(data.state || stateData, final ? 'final' : 'save')
          })
          .catch((err) => setError(err.message))
          .finally(() => setBusy(''))
      }

      const reopen = () => {
        if (busy !== '') return
        setBusy('reopen')
        api('check', { date: stateData.date, updates: updatesOf(), final: false, resetCheck: true })
          .then((data) => {
            setSaved('已重新打开今日核对')
            onSaved(data.state || stateData, 'reopen')
          })
          .catch((err) => setError(err.message))
          .finally(() => setBusy(''))
      }

      const doneCount = items.filter((item) => item.done).length
      return h('div', { style: s.card },
        h('div', { style: s.row },
          h('div', { style: s.title }, '今日计划'),
          h('span', { style: s.pillOk }, '完成 ' + doneCount + ' / ' + items.length),
          record.planAt ? h('span', { style: s.muted }, '计划提交 ' + fmtIso(record.planAt)) : null,
          record.checkAt ? h('span', { style: s.pillOk }, '已核对 ' + fmtIso(record.checkAt)) : h('span', { style: s.pillWarn }, '未核对'),
        ),
        items.map((item) =>
          h('div', { key: item.id, style: s.item },
            h('input', {
              type: 'checkbox',
              checked: Boolean(item.done),
              onChange: (event) => patchItem(item.id, { done: event.target.checked }),
              title: item.done ? '标记为未完成' : '标记为完成',
            }),
            h('span', { style: s.pill }, item.project ? projectName(item.project) : '未分项目'),
            h('span', { style: { ...s.itemTitle, textDecoration: item.done ? 'line-through' : 'none', opacity: item.done ? 0.65 : 1 } }, item.title),
            item.carriedFrom ? h('span', { style: s.tag }, '结转自 ' + fmtDate(item.carriedFrom)) : null,
            item.exception
              ? h('span', { style: s.pillHot }, item.review && item.review.status === 'resolved' ? '异常已审核' : '异常待审核')
              : null,
            h('input', {
              style: { ...s.input, flex: '1 1 160px', minWidth: 140 },
              placeholder: '进展备注（可选）',
              value: item.note || '',
              onChange: (event) => patchItem(item.id, { note: event.target.value }),
            }),
          ),
        ),
        h('div', { style: s.row, marginTop: 10 },
          h('button', { style: busy !== '' ? { ...s.btn, ...s.off } : s.btn, disabled: busy !== '', onClick: () => save(false) }, busy === 'save' ? '保存中…' : '保存进度'),
          record.checkAt
            ? h('button', { style: busy !== '' ? { ...s.btn, ...s.off } : s.btn, disabled: busy !== '', onClick: reopen }, busy === 'reopen' ? '处理中…' : '重新打开核对')
            : h('button', { style: busy !== '' ? { ...s.primary, ...s.off } : s.primary, disabled: busy !== '', onClick: () => save(true) }, busy === 'final' ? '提交中…' : '提交下班核对'),
          h('span', { style: s.muted }, record.checkAt ? '已核对；未完成事项已进入异常审核' : '下班核对后，未完成事项自动进入异常审核'),
        ),
        saved ? h('div', { style: { ...s.okBanner, marginTop: 8, marginBottom: 0 } }, saved) : null,
        error ? h('div', { style: s.err }, error) : null,
      )
    }

    function TodayTab({ stateData, reload, onSaved }) {
      if (!stateData.configured) {
        return h('div', { style: s.card },
          h('div', { style: s.title }, '先完成设置'),
          h('div', { style: s.muted }, '在「设置」里填写姓名、组别和参与的项目，之后这里会显示今日计划。'),
        )
      }
      const reminders = stateData.reminders || {}
      const record = stateData.record
      const hasPlan = Boolean(record && record.planAt)
      return h('div', null,
        h('div', { style: s.row },
          h('span', { style: s.pill }, stateData.date),
          h('span', { style: stateData.workday ? s.pillOk : s.pill }, stateData.workday ? '工作日' : '非工作日'),
          h('span', { style: s.pill }, '计划 ' + (stateData.schedule ? stateData.schedule.morning : '09:30')),
          h('span', { style: s.pill }, '核对 ' + (stateData.schedule ? stateData.schedule.evening : '18:00')),
          h('span', { style: { ...s.muted, marginLeft: 'auto' } }, stateData.me.name + (stateData.me.group ? ' · ' + stateData.me.group : '')),
          h('button', { style: s.btn, onClick: reload }, '刷新'),
        ),
        reminders.planNeeded
          ? h('div', { style: s.banner }, '已到计划时间（' + stateData.schedule.morning + '），请提交今日计划。')
          : null,
        reminders.checkNeeded
          ? h('div', { style: s.banner }, '已到下班核对时间（' + stateData.schedule.evening + '），请完成今日核对。')
          : null,
        hasPlan
          ? h(PlanList, { stateData, onSaved })
          : h(PlanEditor, { stateData, onSaved }),
      )
    }

    /* ------------------------------------------------------------ 团队进度 */

    function TeamTab({ stateData }) {
      const [month, setMonth] = React.useState(stateData.date.slice(0, 7))
      const [data, setData] = React.useState(null)
      const [error, setError] = React.useState('')
      const [loading, setLoading] = React.useState(false)

      const load = (targetMonth) => {
        setLoading(true)
        setError('')
        api('team?date=' + encodeURIComponent(todayStr()) + '&month=' + encodeURIComponent(targetMonth || month))
          .then(setData)
          .catch((err) => setError(err.message))
          .finally(() => setLoading(false))
      }
      React.useEffect(() => { load(month) }, [month])

      return h('div', null,
        h('div', { style: s.row },
          h('div', { style: s.title }, '团队进度'),
          h('span', { style: s.muted }, '只显示与你共同项目的同事'),
          h('input', { type: 'month', style: s.input, value: month, onChange: (event) => setMonth(event.target.value) }),
          h('button', { style: s.btn, onClick: () => load(month), disabled: loading }, loading ? '读取中…' : '刷新'),
        ),
        error ? h('div', { style: s.err }, error) : null,
        !data
          ? h('div', { style: s.empty }, loading ? '读取中…' : '暂无数据')
          : h('div', null,
              h('div', { style: s.card },
                h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '今日进度 · ' + data.date),
                data.day.length === 0
                  ? h('div', { style: s.muted }, '今天还没有可见的同事计划')
                  : h('div', { style: s.grid },
                      data.day.map((row) =>
                        h('div', { key: row.member.name, style: { ...s.card, marginBottom: 0, background: 'var(--dsw-alias-bg-layer-1, transparent)' } },
                          h('div', { style: s.row },
                            h('strong', null, row.member.name),
                            row.member.group ? h('span', { style: s.tag }, row.member.group) : null,
                            row.isMe ? h('span', { style: s.pill }, '我') : null,
                            h('span', { style: { ...s.muted, marginLeft: 'auto' } }, '完成 ' + row.stats.done + '/' + row.stats.planned),
                          ),
                          row.items.length === 0
                            ? h('div', { style: s.muted }, '今天暂无事项')
                            : row.items.map((item) =>
                                h('div', { key: item.id, style: { display: 'flex', gap: 6, alignItems: 'flex-start', padding: '3px 0', fontSize: 12.5 } },
                                  h('span', { style: { color: item.done ? T.ok : T.warn, flex: '0 0 auto' } }, item.done ? '✓' : '○'),
                                  h('span', { style: { flex: 1, minWidth: 0, opacity: item.done ? 0.65 : 1 } }, item.title),
                                  item.exception ? h('span', { style: s.pillHot }, '异常') : null,
                                ),
                              ),
                        ),
                      ),
                    ),
              ),
              h('div', { style: s.card },
                h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '月度汇总 · ' + (data.month || month)),
                data.monthRows.length === 0
                  ? h('div', { style: s.muted }, '这个月还没有可见记录')
                  : h('table', { style: s.table },
                      h('thead', null,
                        h('tr', null,
                          h('th', { style: s.th }, '姓名'),
                          h('th', { style: s.th }, '组别'),
                          h('th', { style: s.th }, '计划'),
                          h('th', { style: s.th }, '完成'),
                          h('th', { style: s.th }, '完成率'),
                          h('th', { style: s.th }, '异常'),
                          h('th', { style: s.th }, '待审核'),
                        ),
                      ),
                      h('tbody', null,
                        data.monthRows.map((row) =>
                          h('tr', { key: row.member.name },
                            h('td', { style: s.td }, row.member.name),
                            h('td', { style: s.td }, row.member.group || '—'),
                            h('td', { style: s.td }, String(row.planned)),
                            h('td', { style: s.td }, String(row.done)),
                            h('td', { style: s.td }, row.rate + '%'),
                            h('td', { style: s.td }, String(row.exceptions)),
                            h('td', { style: s.td }, String(row.pending)),
                          ),
                        ),
                      ),
                    ),
              ),
            ),
      )
    }

    /* ------------------------------------------------------------ 异常审核 */

    function ExceptionsTab({ stateData }) {
      const [month, setMonth] = React.useState(stateData.date.slice(0, 7))
      const [data, setData] = React.useState(null)
      const [error, setError] = React.useState('')
      const [comments, setComments] = React.useState({})
      const [busyKey, setBusyKey] = React.useState('')

      const load = (targetMonth) => {
        setError('')
        api('team?date=' + encodeURIComponent(todayStr()) + '&month=' + encodeURIComponent(targetMonth || month))
          .then(setData)
          .catch((err) => setError(err.message))
      }
      React.useEffect(() => { load(month) }, [month])

      const review = (row) => {
        const key = row.date + '|' + row.member.name + '|' + row.itemId
        setBusyKey(key)
        api('review', {
          member: row.member.name,
          date: row.date,
          itemId: row.itemId,
          comment: comments[key] || '',
        })
          .then(() => load(month))
          .catch((err) => setError(err.message))
          .finally(() => setBusyKey(''))
      }

      const rows = data ? data.exceptions || [] : []
      const pending = rows.filter((row) => !row.review || row.review.status !== 'resolved')
      const resolved = rows.filter((row) => row.review && row.review.status === 'resolved')

      const rowView = (row) => {
        const key = row.date + '|' + row.member.name + '|' + row.itemId
        return h('div', { key, style: s.item },
          h('div', { style: { flex: '1 1 260px', minWidth: 0 } },
            h('div', { style: s.row },
              h('span', { style: s.muted }, row.date),
              h('strong', null, row.member.name || ''),
              row.member.group ? h('span', { style: s.tag }, row.member.group) : null,
              row.project ? h('span', { style: s.tag }, row.project) : null,
              row.review && row.review.status === 'resolved'
                ? h('span', { style: s.pillOk }, '已审核')
                : h('span', { style: s.pillHot }, '待审核'),
            ),
            h('div', null, row.title),
            row.note ? h('div', { style: s.muted }, '备注：' + row.note) : null,
            row.review && row.review.status === 'resolved'
              ? h('div', { style: s.muted }, '审核：' + (row.review.by || '') + ' ' + (row.review.at ? fmtIso(row.review.at) : '') + (row.review.comment ? ' · ' + row.review.comment : ''))
              : null,
          ),
          row.review && row.review.status === 'resolved'
            ? null
            : h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
                h('input', {
                  style: { ...s.input, width: 160 },
                  placeholder: '审核意见（可选）',
                  value: comments[key] || '',
                  onChange: (event) => setComments((prev) => ({ ...prev, [key]: event.target.value })),
                }),
                h('button', {
                  style: busyKey === key ? { ...s.btn, ...s.off } : s.btn,
                  disabled: busyKey !== '',
                  onClick: () => review(row),
                }, busyKey === key ? '提交中…' : '标记已审核'),
              ),
        )
      }

      return h('div', null,
        h('div', { style: s.row },
          h('div', { style: s.title }, '异常审核'),
          h('span', { style: s.muted }, '只审核未完成 / 异常事项，正常完成的不列出'),
          h('input', { type: 'month', style: s.input, value: month, onChange: (event) => setMonth(event.target.value) }),
          h('button', { style: s.btn, onClick: () => load(month) }, '刷新'),
        ),
        error ? h('div', { style: s.err }, error) : null,
        !data
          ? h('div', { style: s.empty }, '读取中…')
          : h('div', null,
              h('div', { style: s.card },
                h('div', { style: { fontWeight: 600, marginBottom: 4 } }, '待审核（' + pending.length + '）'),
                pending.length === 0
                  ? h('div', { style: s.muted }, '没有待审核的异常事项')
                  : pending.map(rowView),
              ),
              resolved.length > 0
                ? h('div', { style: s.card },
                    h('div', { style: { fontWeight: 600, marginBottom: 4 } }, '已审核（' + resolved.length + '）'),
                    resolved.map(rowView),
                  )
                : null,
            ),
      )
    }

    /* ------------------------------------------------------------ 月度导出 */

    function ExportTab({ stateData }) {
      const [month, setMonth] = React.useState(stateData.date.slice(0, 7))
      const [project, setProject] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [message, setMessage] = React.useState('')

      const run = () => {
        if (busy) return
        setBusy(true)
        setError('')
        setMessage('')
        fetch(BASE + '/export', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ month, project }),
        })
          .then(async (res) => {
            if (!res.ok) {
              const data = await res.json().catch(() => ({}))
              throw new Error(data.message || 'HTTP ' + res.status)
            }
            const blob = await res.blob()
            const disposition = res.headers.get('content-disposition') || ''
            const match = /filename\*=UTF-8''([^;]+)/.exec(disposition)
            const fileName = match ? decodeURIComponent(match[1]) : month + '工作日报.xlsx'
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = fileName
            link.style.display = 'none'
            document.body.appendChild(link)
            link.click()
            setTimeout(() => {
              document.body.removeChild(link)
              URL.revokeObjectURL(url)
            }, 1000)
            setMessage('已导出 ' + fileName)
          })
          .catch((err) => setError(err.message))
          .finally(() => setBusy(false))
      }

      return h('div', null,
        h('div', { style: s.row },
          h('div', { style: s.title }, '月度导出'),
          h('span', { style: s.muted }, 'Excel 三张表：月度汇总 / 每日明细 / 绩效打分模板'),
        ),
        h('div', { style: s.card },
          h('div', { style: s.row },
            h('span', null, '月份'),
            h('input', { type: 'month', style: s.input, value: month, onChange: (event) => setMonth(event.target.value) }),
            h('span', null, '项目'),
            h('select', { style: s.input, value: project, onChange: (event) => setProject(event.target.value) },
              h('option', { value: '' }, '全部可见项目'),
              (stateData.projects || []).map((p) => h('option', { key: p.id, value: p.id }, p.name || p.id)),
            ),
            h('button', { style: busy ? { ...s.primary, ...s.off } : s.primary, disabled: busy, onClick: run }, busy ? '生成中…' : '导出 Excel'),
          ),
          h('div', { style: s.muted }, stateData.leader ? '你是组长：导出包含共享目录中全部成员的记录。' : '导出范围：你自己 + 与你共同项目的同事。'),
          message ? h('div', { style: { ...s.okBanner, marginTop: 8, marginBottom: 0 } }, message) : null,
          error ? h('div', { style: s.err }, error) : null,
        ),
      )
    }

    /* ------------------------------------------------------------ 设置 */

    function SettingsTab({ stateData, onSaved }) {
      const config = stateData.config || {}
      const me = config.me || stateData.me || {}
      const [name, setName] = React.useState(me.name || '')
      const [group, setGroup] = React.useState(me.group || '')
      const [leader, setLeader] = React.useState(Boolean(me.leader))
      const [root, setRoot] = React.useState(config.root || stateData.root || '')
      const [morning, setMorning] = React.useState((config.schedule && config.schedule.morning) || '09:30')
      const [evening, setEvening] = React.useState((config.schedule && config.schedule.evening) || '18:00')
      const [projectsText, setProjectsText] = React.useState(JSON.stringify(config.projects || [], null, 2))
      const [membersText, setMembersText] = React.useState(JSON.stringify(config.members || [], null, 2))
      const [myProjects, setMyProjects] = React.useState(me.projects || [])
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')
      const [saved, setSaved] = React.useState('')

      let parsedProjects = []
      try {
        parsedProjects = JSON.parse(projectsText || '[]')
        if (!Array.isArray(parsedProjects)) parsedProjects = []
      } catch {
        parsedProjects = []
      }

      const toggleProject = (id) => {
        setMyProjects((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.concat([id])))
      }

      const save = () => {
        if (busy) return
        let projects
        let members
        try {
          projects = JSON.parse(projectsText || '[]')
          members = JSON.parse(membersText || '[]')
        } catch (err) {
          setError('项目 / 成员 JSON 格式不正确：' + err.message)
          return
        }
        if (!Array.isArray(projects) || !Array.isArray(members)) {
          setError('项目 / 成员必须是 JSON 数组')
          return
        }
        setBusy(true)
        setError('')
        setSaved('')
        api('config', {
          config: {
            me: { name: name.trim(), group: group.trim(), projects: myProjects, leader },
            projects,
            members,
            root: root.trim(),
            schedule: { morning, evening },
          },
        })
          .then((data) => {
            setSaved('已保存')
            if (data.config) onSaved(data.config)
            else onSaved()
          })
          .catch((err) => setError(err.message))
          .finally(() => setBusy(false))
      }

      return h('div', null,
        h('div', { style: s.row },
          h('div', { style: s.title }, '设置'),
          h('span', { style: s.muted }, '配置保存在本机；数据目录可指向共享文件夹实现多人协作'),
        ),
        h('div', { style: s.card },
          h('div', { style: s.row },
            h('span', { style: { width: 72 } }, '姓名'),
            h('input', { style: { ...s.input, width: 150 }, value: name, onChange: (e) => setName(e.target.value) }),
            h('span', { style: { width: 60 } }, '组别'),
            h('input', { style: { ...s.input, width: 150 }, value: group, onChange: (e) => setGroup(e.target.value) }),
            h('label', { style: { display: 'flex', alignItems: 'center', gap: 4 } },
              h('input', { type: 'checkbox', checked: leader, onChange: (e) => setLeader(e.target.checked) }),
              '组长（可导出全部成员）',
            ),
          ),
          h('div', { style: s.row },
            h('span', { style: { width: 72 } }, '数据目录'),
            h('input', { style: { ...s.input, flex: '1 1 320px', minWidth: 220 }, value: root, onChange: (e) => setRoot(e.target.value) }),
          ),
          h('div', { style: s.row },
            h('span', { style: { width: 72 } }, '提醒时间'),
            h('span', null, '上午'),
            h('input', { type: 'time', style: s.input, value: morning, onChange: (e) => setMorning(e.target.value) }),
            h('span', null, '下班'),
            h('input', { type: 'time', style: s.input, value: evening, onChange: (e) => setEvening(e.target.value) }),
          ),
          h('div', { style: { fontWeight: 600, marginTop: 6, marginBottom: 4 } }, '我的项目'),
          parsedProjects.length === 0
            ? h('div', { style: s.muted }, '先在下方「项目列表」里配置项目，再勾选你参与的项目。')
            : h('div', { style: s.row },
                parsedProjects.map((p) => {
                  const id = typeof p === 'string' ? p : p && p.id ? p.id : ''
                  const label = typeof p === 'string' ? p : p && (p.name || p.id) ? (p.name || p.id) : id
                  if (!id) return null
                  return h('label', { key: id, style: { display: 'flex', alignItems: 'center', gap: 4 } },
                    h('input', { type: 'checkbox', checked: myProjects.includes(id), onChange: () => toggleProject(id) }),
                    label,
                  )
                }),
              ),
          h('div', { style: { fontWeight: 600, marginTop: 8 } }, '项目列表（JSON：[{ "id": "p1", "name": "项目一" }]）'),
          h('textarea', { style: { ...s.area, minHeight: 90 }, value: projectsText, onChange: (e) => setProjectsText(e.target.value) }),
          h('div', { style: { fontWeight: 600, marginTop: 8 } }, '同事列表（JSON：[{ "name": "张三", "group": "美术组", "projects": ["p1"] }]）'),
          h('textarea', { style: { ...s.area, minHeight: 90 }, value: membersText, onChange: (e) => setMembersText(e.target.value) }),
          h('div', { style: s.row, marginTop: 10 },
            h('button', { style: busy ? { ...s.primary, ...s.off } : s.primary, disabled: busy, onClick: save }, busy ? '保存中…' : '保存设置'),
            saved ? h('span', { style: s.muted }, saved) : null,
            error ? h('span', { style: s.err }, error) : null,
          ),
        ),
        h('div', { style: s.card },
          h('div', { style: { fontWeight: 600, marginBottom: 4 } }, '说明'),
          h('div', { style: s.muted }, '• 每日首次打开自动进入今日计划；上一工作日未完成事项默认结转。'),
          h('div', { style: s.muted }, '• 09:30 / 18:00 在面板内提醒（浏览器需保持工作台打开；提醒时间可在上方修改）。'),
          h('div', { style: s.muted }, '• 进度可见范围：只有与你共同项目的同事；组长可导出全部成员。'),
          h('div', { style: s.muted }, '• 工作日历默认周一至周五；节假日/调休在 daily-config.json 的 workdays 里维护。'),
        ),
      )
    }

    function Panel() {
      const [tab, setTab] = React.useState('today')
      const [stateData, setStateData] = React.useState(null)
      const [error, setError] = React.useState('')

      const load = () => {
        setError('')
        return api('state')
          .then(setStateData)
          .catch((err) => setError(err.message))
      }

      React.useEffect(() => {
        load()
        const timer = setInterval(() => { load() }, 30000)
        return () => clearInterval(timer)
      }, [])

      const applySaved = (nextState, notice) => {
        if (nextState) setStateData(nextState)
        else load()
      }

      const tabs = [
        { id: 'today', label: '今日' },
        { id: 'team', label: '团队进度' },
        { id: 'review', label: '异常审核' },
        { id: 'export', label: '月度导出' },
        { id: 'settings', label: '设置' },
      ]

      return h('div', { style: s.wrap },
        h('div', { style: s.head },
          h('div', { style: s.title }, LABEL),
          stateData && stateData.configured
            ? h('span', { style: s.muted }, stateData.me.name + (stateData.me.group ? ' · ' + stateData.me.group : ''))
            : h('span', { style: s.pillWarn }, '未配置'),
          stateData ? h('span', { style: { ...s.muted, marginLeft: 'auto' } }, '现在 ' + hhmm()) : null,
        ),
        h('div', { style: s.tabs, role: 'tablist' },
          tabs.map((item) =>
            h(TabButton, {
              key: item.id,
              on: tab === item.id,
              label: item.id === 'review' && stateData && stateData.pendingExceptions > 0
                ? item.label + ' ' + stateData.pendingExceptions
                : item.label,
              onClick: () => setTab(item.id),
            }),
          ),
        ),
        error ? h('div', { style: s.err }, error) : null,
        !stateData
          ? h('div', { style: s.empty }, error ? '读取失败，点这里重试' : '读取中…')
          : tab === 'today'
            ? h(TodayTab, { stateData, reload: load, onSaved: applySaved })
            : tab === 'team'
              ? h(TeamTab, { stateData })
              : tab === 'review'
                ? h(ExceptionsTab, { stateData })
                : tab === 'export'
                  ? h(ExportTab, { stateData })
                  : h(SettingsTab, { stateData, onSaved: applySaved }),
      )
    }

    /* ---- 工作台注册表：本面板登记到全局表，由「我的工作台」统一呈现 ---- */
    const WORKBENCH_KEY = '__DSH_SUITE_WORKBENCH__'
    function workbenchRegistry() {
      return (globalThis[WORKBENCH_KEY] = globalThis[WORKBENCH_KEY] || { panels: {}, listeners: [] })
    }
    function registerWorkbenchPanel(entry) {
      const box = workbenchRegistry()
      box.panels[entry.id] = entry
      box.listeners.slice().forEach((fn) => {
        try {
          fn(entry)
        } catch (err) {
          /* 订阅方自己兜错 */
        }
      })
    }

    registerWorkbenchPanel({ id: ID, label: LABEL, order: 45, Component: Panel })

    return {
      apply() {
        /* 仅注册工作台面板，不占用侧栏槽位 */
      },
    }
}

window.__ModuleLoader__.load({
  id: 'dsh-PXWorkspace',
  factory(require) {
    const specs = [
      ['collab', suiteFactory_collab],
      ['kb', suiteFactory_kb],
      ['workflow', suiteFactory_workflow],
      ['agent', suiteFactory_agent],
      ['hub', suiteFactory_hub],
      ['team', suiteFactory_team],
      ['daily', suiteFactory_daily],
    ]
    const modules = []
    for (const [name, fn] of specs) {
      try {
        const exp = fn(require)
        modules.push({ name, exp })
      } catch (error) {
        console.error('[dsh-PXWorkspace] ' + name + ' 浏览器半初始化失败：', error)
      }
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        for (const { name, exp } of modules) {
          if (!exp || typeof exp.apply !== 'function') continue
          try {
            exp.apply(ctx)
          } catch (error) {
          console.error('[dsh-PXWorkspace] ' + name + ' apply 失败：', error)
          }
        }
      },
    }
  },
})

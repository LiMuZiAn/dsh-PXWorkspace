const TEMPLATES = [
    {
        key: 'delivery',
        label: '需求到验收',
        note: '最常见的交付链：立项 → 规格 → 实现 → 测试 → 验收，规格与验收要求带证据',
        preset: {
            name: '需求到验收',
            trigger: '接到一个明确的开发需求，需要从立项走到验收',
            inputs: ['需求描述', '截止时间'],
            phases: [
                { title: '立项与口径', detail: '把目标、范围、验收口径写成一句话', exit: '口径已确认，范围写清', tools: ['todo'], owner: 'dali', evidence: 'required' },
                { title: '规格', detail: '出可执行的规格（UI 表 / 交互线 / 资产表）', exit: '规格已产出并可对照', tools: ['write'], owner: 'design', evidence: 'required' },
                { title: '实现', detail: '按规格实现，记录改动与自测', exit: '功能可用，自测通过', tools: ['edit', 'bash'], owner: 'unity-dev', evidence: 'required' },
                { title: '测试', detail: '按验收口径测，缺陷写清楚复现步骤', exit: '无阻塞缺陷，缺陷单齐全', tools: ['bash', 'grep'], owner: 'qa', evidence: 'required' },
                { title: '验收', detail: '逐项核对交付与证据', exit: '用户确认通过', tools: ['todo'], owner: 'dali', evidence: 'required' },
            ],
        },
    },
    {
        key: 'review',
        label: '评审流',
        note: '只读评审：出结论、列证据、给要改的地方',
        preset: {
            name: '评审流',
            trigger: '需要对一份交付或一个方案做评审',
            inputs: ['评审对象', '评审标准'],
            phases: [
                { title: '读材料', detail: '把材料读完并标出可疑点', exit: '可疑点清单', tools: ['fs', 'fs-search'], owner: 'qa', evidence: 'required' },
                { title: '对照标准', detail: '逐条对照评审标准判断', exit: '逐条结论', tools: ['fs'], owner: 'dali', evidence: 'required' },
                { title: '出结论', detail: '给「过 / 不过 + 要改哪」', exit: '结论与修改清单', tools: ['write'], owner: 'dali', evidence: 'required' },
            ],
        },
    },
    {
        key: 'release',
        label: '发布流',
        note: '打包与发布：资产齐 → 构建通过 → 冒烟 → 发布记录',
        preset: {
            name: '发布流',
            trigger: '要把当前版本打包并对外发布',
            inputs: ['版本号', '变更清单'],
            phases: [
                { title: '资产齐套', detail: '核对资源、配置、文案是否齐全', exit: '缺件清单为空', tools: ['fs'], owner: 'asset', evidence: 'required' },
                { title: '构建', detail: '打出版本包并记录构建号', exit: '构建成功，产物路径已登记', tools: ['bash'], owner: 'unity-dev', evidence: 'required' },
                { title: '冒烟', detail: '在包上跑一遍关键路径', exit: '关键路径通过', tools: ['bash'], owner: 'qa', evidence: 'required' },
                { title: '发布记录', detail: '写版本号、变更、已知问题', exit: '发布记录已写', tools: ['write'], owner: 'dali', evidence: 'required' },
            ],
        },
    },
];
export function listTemplates() {
    return JSON.parse(JSON.stringify(TEMPLATES));
}
export function loadTemplate(key) {
    const clean = String(key || '').trim();
    const found = TEMPLATES.find((item) => item.key === clean);
    if (found === undefined) {
        throw new Error('没有 key 为「' + clean + '」的模板；可选：' + TEMPLATES.map((item) => item.key).join('、'));
    }
    return JSON.parse(JSON.stringify(found));
}

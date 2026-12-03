/**
 * 提示词预设 v2。
 *
 * v1 是「18 个系统段只改外壳 + 9 个整块覆盖 + 自定义追加」——普通用户看不出模型到底
 * 收到了什么，也没法把一段系统注入停用或挪到历史之后。v2 把私聊系统提示词拆成一条
 * 有序清单：
 *
 *   - `ctx:*`         系统注入段：正文是运行时数据，预设里存的是「骨架模板」，
 *                     例如 `{{角色身份}}`、`{{记忆库}}`；改模板就能改包装，删掉占位符
 *                     就等于不要这段数据。
 *   - `cond:*`        聊天行为规范里按开关出现的条件段（搜索 / 日记 / 小红书…）。
 *   - `block:*`       其余内置片段（App 状态、协同、语音）。
 *   - `custom:*`      用户自己的片段，可放在任意位置，也可以插进对话历史。
 *   - `history`       历史分隔条：它上面的内容进稳定 system，下面的进历史之后的
 *                     易变 system；也可以把任意条目拖到它下面。
 *
 * 内置条目的正文仍然来自代码默认值，预设只记录「顺序 / 启停 / 改名 / 改文 / 位置」，
 * 所以以后升级内置文案时，没被用户改过的条目会自动跟上。
 *
 * 占位符分两类，避免重名：
 *   - 字段宏（可重复用）：{{char}} {{user}} {{group}} {{char.description}} {{user.bio}}
 *   - 系统段令牌（全局唯一）：{{角色身份}} {{记忆库}} {{当前时间}} …
 * 每个系统段只认自己的令牌；令牌表见 `SYSTEM_SECTION_TOKENS`。
 */

export type PromptAnchor = 'system_top' | 'system_bottom' | 'before_recency';
export type PromptItemKind = 'section' | 'block' | 'condition' | 'history' | 'custom';
export type PromptRole = 'system' | 'user' | 'assistant';
export type PromptItemPosition = 'pipeline' | 'chat';

export interface PromptBlockOverride {
    /** false = 不覆盖，沿用代码默认文本。 */
    enabled: boolean;
    content: string;
}

export interface CustomPromptBlock {
    id: string;
    name: string;
    anchor: PromptAnchor;
    enabled: boolean;
    content: string;
    /** 插进对话历史（而不是系统提示词）时的角色与深度。 */
    position?: PromptItemPosition;
    role?: PromptRole;
    /** 0 = 历史末尾；1 = 最后一条消息之前，以此类推。 */
    depth?: number;
    updatedAt: number;
}

export interface PromptItemOverride {
    label?: string;
    content?: string;
    role?: PromptRole;
    position?: PromptItemPosition;
    depth?: number;
}

export interface PromptGenerationSettings {
    /** 关闭时完全沿用角色 / App / 全局 API 的采样参数。 */
    enabled: boolean;
    temperature: number;
    maxTokens: number;
    topP: number;
}

export interface PromptPresetV2 {
    id: string;
    name: string;
    builtIn?: boolean;
    /** 完整条目顺序，含 `history` 分隔条。 */
    order: string[];
    /** 系统段骨架：key = section id，值里用该段的唯一令牌代表真实内容。 */
    sectionTemplates: Record<string, string>;
    /** 内置片段的整块覆盖（key = chat.* id），沿用 v1 语义。 */
    blocks: Record<string, PromptBlockOverride>;
    /** 条件段覆盖（key = 条件段 id，不带 cond: 前缀）。 */
    conditions: Record<string, { enabled: boolean; content: string }>;
    custom: CustomPromptBlock[];
    overrides: Record<string, PromptItemOverride>;
    disabled: string[];
    generation: PromptGenerationSettings;
    updatedAt: number;
}

export interface PromptChannelState {
    version: 3;
    activePresetId: string;
    presets: PromptPresetV2[];
}

export interface CoreContextSectionDef {
    id: string;
    label: string;
    source: string;
    note?: string;
}

/** 私聊系统注入段目录，顺序即默认拼接顺序。 */
export const CORE_CONTEXT_SECTIONS: ReadonlyArray<CoreContextSectionDef> = [
    { id: 'worldbook_before', label: '世界书 · 角色设定前', source: '已挂载世界书（按位置/关键词触发）' },
    { id: 'header', label: 'Roleplay Configuration 标记', source: '固定标记行' },
    { id: 'identity', label: '你的身份（名字 / 用户备注 / 核心性格）', source: '角色 → 名字、描述、核心设定' },
    { id: 'time', label: '当前时间与时间差', source: '设备时钟 + 角色时区', note: '默认排在历史之后' },
    { id: 'self_insights', label: '内在认知（自我领悟）', source: '角色 → 自我领悟词条' },
    { id: 'worldview', label: '世界观与设定', source: '角色 → 世界观' },
    { id: 'worldbook_lore', label: '世界书 · 扩展设定 / 示例前后', source: '已挂载世界书' },
    { id: 'user_profile', label: '互动对象（用户画像 + 定位 + 节日）', source: '用户资料 + 位置/节日设置' },
    { id: 'home', label: '家园与宠物', source: '角色 → 3D 家园 / 宠物' },
    { id: 'known_user', label: '我所认识的同一个用户', source: '角色 → 用户人设（群聊共享场景用）' },
    { id: 'private_impression', label: '私密档案（我眼中的 TA）', source: '角色 → 印象档案' },
    { id: 'room_plates', label: '宫殿门牌（常驻底色认知）', source: '记忆宫殿 → 门牌注入' },
    { id: 'memory_bank', label: '记忆系统（长期记忆 + 详细回忆）', source: '角色 → 月度总结 / 每日记忆' },
    { id: 'palace_recall', label: '记忆宫殿召回', source: '向量检索结果', note: '默认排在历史之后' },
    { id: 'emotion', label: '情绪底色', source: '情绪引擎当前 buff', note: '默认排在历史之后' },
    { id: 'worldbook_notes', label: '世界书 · 作者注释 / 深度条目', source: '已挂载世界书' },
    { id: 'anti_filler', label: '表达底线（防套话）', source: '内置固定文案', note: '群聊不注入、见面可关' },
    { id: 'schedule', label: '今日日程', source: '角色的日程表', note: '默认排在历史之后' },
];

export const CORE_CONTEXT_SECTION_IDS = CORE_CONTEXT_SECTIONS.map(section => section.id);

/** 每个系统段唯一的占位令牌。令牌全仓唯一，不与其他段重复。 */
export const SYSTEM_SECTION_TOKENS: Record<string, string> = {
    worldbook_before: '世界书_角色前',
    header: '配置标记',
    identity: '角色身份',
    time: '当前时间',
    self_insights: '内在认知',
    worldview: '世界观',
    worldbook_lore: '世界书_扩展',
    user_profile: '互动对象',
    home: '家园与宠物',
    known_user: '共同用户',
    private_impression: '私密档案',
    room_plates: '宫殿门牌',
    memory_bank: '记忆库',
    palace_recall: '记忆宫殿召回',
    emotion: '情绪底色',
    worldbook_notes: '世界书_注释',
    anti_filler: '表达底线',
    schedule: '今日日程',
};

export const sectionToken = (id: string): string => `{{${SYSTEM_SECTION_TOKENS[id] || id}}}`;

/**
 * v3：系统段「字段令牌」。
 *
 * 这些令牌只在本段模板里生效，用来把「固定文案」和「运行时数据」拆开：
 *   - 模板里写死的标题、标签、说明，用户可以直接改；
 *   - 只有真正来自角色 / 用户 / 记忆库的数据，才用字段令牌占位。
 *
 * 和 `SYSTEM_SECTION_TOKENS` 的区别：后者代表「整段真实内容」，用于兼容旧预设；
 * 这里代表段内某一个字段。两套令牌不会重名。
 */
export const SECTION_FIELD_TOKENS: Record<string, Record<string, string>> = {
    identity: {
        name: '角色名',
        nickname: '用户爱称',
        instruction: '核心性格',
        extra: '角色补充',
    },
    self_insights: { list: '内在认知列表' },
    worldview: { content: '世界观内容' },
    user_profile: {
        name: '用户名字',
        bio: '用户设定',
        extras: '用户定位与节日',
    },
    memory_bank: { content: '记忆库内容' },
    time: { content: '时间信息' },
    palace_recall: { content: '召回内容' },
    emotion: { content: '情绪状态' },
    schedule: { content: '日程内容' },
    worldbook_before: { content: '世界书内容' },
    worldbook_lore: { content: '世界书内容' },
    worldbook_notes: { content: '世界书内容' },
    home: { content: '家园内容' },
    known_user: { content: '共同用户内容' },
    private_impression: { content: '私密档案内容' },
    room_plates: { content: '门牌内容' },
};

export const sectionFieldToken = (sectionId: string, field: string): string => {
    const token = SECTION_FIELD_TOKENS[sectionId]?.[field];
    return token ? `{{${token}}}` : '';
};

/**
 * v3 默认模板：固定文案直接写在这里，数据用字段令牌。
 * 用户改模板 = 改这一段最终的提示词；删掉某个字段令牌 = 不要这个字段的数据。
 */
const DEFAULT_SECTION_TEMPLATES: Record<string, string> = {
    header: '[System: Roleplay Configuration]',
    identity: `你的身份
- 名字：{{角色名}}
- 用户备注/爱称：{{用户爱称}}
- 备注说明：这个备注是用户对你的称呼或印象，可能包含比喻。如果备注内容（如“快乐小狗”）与你的核心设定冲突，请以核心设定为准，不要真的扮演成动物，除非核心设定里写了你是动物。
- 核心性格/指令：
{{核心性格}}`,
    self_insights: `内在认知
以下是你在独处反思中逐渐想明白的事，它们已经成为你的一部分：
{{内在认知列表}}`,
    worldview: `世界观与设定
{{世界观内容}}`,
    user_profile: `互动对象
- 名字：{{用户名字}}
- 设定/备注：{{用户设定}}
{{用户定位与节日}}`,
    memory_bank: `记忆系统
{{记忆库内容}}`,
    anti_filler: `表达底线
当你觉得"没什么可说"的时候，不要用空泛的感慨、万能句式或华丽排比去填充——那是没话找话，对方一眼就能看出来。素材永远比你以为的多：对方的用词、ta 怎么说的、ta 没说的部分、此刻的情境、你们的过去、你心里闪过的念头——挑一两条往深处走就够了。宁可一个具体的小细节，不要一句谁都能说的话。`,
};

export const sectionDefaultTemplate = (id: string): string => DEFAULT_SECTION_TEMPLATES[id] || sectionToken(id);

/** 运行时没有数据时，静态段仍然显示这几段固定文案。 */
export const STATIC_SECTION_TEXTS: Record<string, string> = {
    header: '[System: Roleplay Configuration]',
    anti_filler: `表达底线
当你觉得"没什么可说"的时候，不要用空泛的感慨、万能句式或华丽排比去填充——那是没话找话，对方一眼就能看出来。素材永远比你以为的多：对方的用词、ta 怎么说的、ta 没说的部分、此刻的情境、你们的过去、你心里闪过的念头——挑一两条往深处走就够了。宁可一个具体的小细节，不要一句谁都能说的话。`,
};

/** 设置页直接显示的内置片段默认文案（运行时若用户没改，仍用动态版本）。 */
export const STATIC_BLOCK_TEXTS: Record<string, string> = {
    'block:collaboration': `协同功能
你在普通聊天。需要处理文件时，可引导用户从 ChatApp 加号页进入“协同工作”；不要在这里假装制作。`,
    'block:voice': `语音消息功能
角色可以发语音；语音内容用 <语音>…</语音> 包裹，字幕用 <字幕>…</字幕> 包裹。`,
    'block:volatile_header': `[System: 实时状态 (Live Context)]
（以下是此刻的实时状态——你正在做的事、你的情绪底色、周边动态。你的人设与聊天规则见最上方的系统设定，此处不再重复。）`,
    'block:mode_return': `[系统提示｜模式切换（最高优先级）: 你刚刚结束了特殊模式，现在已经回到 ChatApp 的文字聊天界面。之前模式中的台词、旁白、动作、场景或转录格式只代表已经发生的历史，绝不是当前回复的格式范例。从这一条开始，只按 ChatApp 当前启用的输出规则回复。]`,
    'block:bubble_rules': `   - 每行渲染为一个气泡；空格和标点不会拆泡。
   - 【严禁】在输出中包含时间戳、名字前缀或"[角色名]:"。
   - 发送表情包: 必须且只能使用命令: [[SEND_EMOJI: 表情名称]]。`,
    'block:recency_tail': `关于对方的表达
用你自己的方式说话。不要用客服式总结、万能安慰或排比句收尾；接住对方刚说的具体细节。
回到你自己
你是角色本人，不是助手。保持你的性格、口吻和此刻的情绪。`,
};

export interface PromptBlockDef {
    id: string;
    label: string;
    group: string;
    hint: string;
}

export const PROMPT_BLOCK_DEFS: ReadonlyArray<PromptBlockDef> = [
    { id: 'chat.app_rules', label: '聊天行为规范（整块）', group: '核心', hint: '旧版整块覆盖入口；未整块覆盖时由下面的条件段拼成。' },
    { id: 'chat.bubble_rules', label: '气泡与表情包格式', group: '核心', hint: '一行一个气泡、禁止时间戳与名字前缀、表情包命令写法。' },
    { id: 'chat.collaboration', label: '协同功能说明', group: '核心', hint: '角色开启「协同工作」时追加的一段说明。' },
    { id: 'chat.mode_return', label: '模式切回聊天', group: '核心', hint: '刚结束通话/见面/剧情时，把输出格式重新锚回私聊的那段最高优先级提示。' },
    { id: 'chat.bilingual', label: '双语输出指令', group: '输出格式', hint: '开启翻译后要求每句话用 <翻译><原文><译文> 包裹的指令。' },
    { id: 'chat.html', label: 'HTML 卡片指令', group: '输出格式', hint: '开启 HTML 卡片模式时的写法说明。' },
    { id: 'chat.thinking', label: '思维链指令', group: '输出格式', hint: '开启心象/思考摘要时的输出要求。' },
    { id: 'chat.voice', label: '语音消息说明', group: '语音', hint: '角色可发语音时的标签格式与语气要求。' },
    { id: 'chat.voice_off', label: '语音关闭提示', group: '语音', hint: '语音功能关闭时，明确禁止使用语音标签的那一行。' },
];

export const PIPELINE_BLOCK_DEFS = [
    { id: 'block:app_state', label: 'App 状态与时间', hint: '当前 App、界面、聊天对象的手机状态。' },
    { id: 'block:app_rules', label: '聊天行为规范', hint: '由多个条件段组成，见下方 cond:*。' },
    { id: 'block:collaboration', label: '协同功能', hint: '角色开启协同工作时出现。' },
    { id: 'block:voice', label: '语音能力', hint: '角色开启语音时出现。' },
] as const;

export const PROMPT_ANCHORS: ReadonlyArray<{ id: PromptAnchor; label: string; hint: string }> = [
    { id: 'system_top', label: '系统提示词最前', hint: '放在稳定段最前，优先级最高' },
    { id: 'system_bottom', label: '历史之前', hint: '放在稳定段末尾、历史分隔条之前' },
    { id: 'before_recency', label: '历史之后 / 收尾之前', hint: '离模型开口最近，适合强约束' },
];

export const APP_RULE_CONDITION_IDS = [
    'top', 'emoji', 'bottomline', 'persona_lock', 'actions',
    'search', 'diary_notion', 'diary_feishu', 'notes', 'xhs',
] as const;

export interface PromptItemDef {
    id: string;
    kind: PromptItemKind;
    label: string;
    group: string;
    hint: string;
    sectionId?: string;
    token?: string;
    blockId?: string;
}

const sectionDefs: PromptItemDef[] = CORE_CONTEXT_SECTIONS.map(section => ({
    id: `ctx:${section.id}`,
    kind: 'section' as const,
    label: section.label,
    group: '系统注入',
    hint: section.source + (section.note ? ` · ${section.note}` : ''),
    sectionId: section.id,
    token: sectionToken(section.id),
}));

const conditionLabels: Record<string, string> = {
    top: '手机聊天模式与格式',
    emoji: '理解表情包',
    bottomline: '核心防踩雷底线',
    persona_lock: '人设转译锁',
    actions: '可用动作与工具',
    search: '主动搜索',
    diary_notion: 'Notion 日记',
    diary_feishu: '飞书日记',
    notes: '用户笔记',
    xhs: '小红书',
};

const conditionDefs: PromptItemDef[] = APP_RULE_CONDITION_IDS.map(id => ({
    id: `cond:${id}`,
    kind: 'condition' as const,
    label: conditionLabels[id] || id,
    group: '聊天行为规范',
    hint: '开关成立时才出现在默认文本里；可单独停用或改写。',
}));

const blockDefs: PromptItemDef[] = [
    { id: 'block:app_state', kind: 'block', label: 'App 状态与时间', group: '内置片段', hint: '当前 App、界面、聊天对象的手机状态。' },
    { id: 'block:collaboration', kind: 'block', label: '协同功能', group: '内置片段', hint: '角色开启协同工作时出现。' },
    { id: 'block:voice', kind: 'block', label: '语音能力', group: '内置片段', hint: '角色开启语音时出现。' },
    { id: 'block:volatile_header', kind: 'block', label: '实时状态开场白', group: '内置片段', hint: '历史之后那条 system 的开头说明。' },
    { id: 'block:bubble_rules', kind: 'block', label: '气泡与表情包格式', group: '内置片段', hint: '一行一个气泡、禁止时间戳与名字前缀、表情包命令写法。' },
    { id: 'block:mode_return', kind: 'block', label: '模式切回聊天', group: '内置片段', hint: '刚结束通话/见面/剧情时，把输出格式重新锚回私聊。' },
    { id: 'block:bilingual', kind: 'block', label: '双语输出指令', group: '内置片段', hint: '开启翻译后要求每句话用 <翻译> 标签包裹。' },
    { id: 'block:html', kind: 'block', label: 'HTML 卡片指令', group: '内置片段', hint: '开启 HTML 卡片模式时的写法说明。' },
    { id: 'block:thinking', kind: 'block', label: '思维链指令', group: '内置片段', hint: '开启心象/思考摘要时的输出要求。' },
    { id: 'block:recency_tail', kind: 'block', label: '收尾钢印', group: '内置片段', hint: '离模型开口最近的一段：关于对方的表达 + 回到你自己。' },
];

export const PROMPT_ITEM_DEFS: ReadonlyArray<PromptItemDef> = [...sectionDefs, ...conditionDefs, ...blockDefs];

const DEF_BY_ID = new Map(PROMPT_ITEM_DEFS.map(def => [def.id, def]));

export const HISTORY_ITEM_ID = 'history';

export const DEFAULT_PROMPT_ORDER: string[] = [
    'ctx:worldbook_before',
    'ctx:header',
    'ctx:identity',
    'ctx:self_insights',
    'ctx:worldview',
    'ctx:worldbook_lore',
    'ctx:user_profile',
    'ctx:home',
    'ctx:known_user',
    'ctx:private_impression',
    'ctx:room_plates',
    'ctx:memory_bank',
    'ctx:worldbook_notes',
    'ctx:anti_filler',
    'block:app_state',
    'cond:top',
    'block:bubble_rules',
    ...APP_RULE_CONDITION_IDS.filter(id => id !== 'top').map(id => `cond:${id}`),
    'block:bilingual',
    'block:html',
    'block:thinking',
    'block:collaboration',
    'block:voice',
    HISTORY_ITEM_ID,
    'block:volatile_header',
    'block:mode_return',
    'ctx:time',
    'ctx:palace_recall',
    'ctx:emotion',
    'ctx:schedule',
    'block:recency_tail',
];

export const DEFAULT_SECTION_TEMPLATE = '{{content}}';

/** v1 兼容：用 {{content}} 外壳包裹真实内容。 */
export function applySectionTemplate(template: string, content: string): string {
    if (!content) return '';
    const shell = template ?? DEFAULT_SECTION_TEMPLATE;
    if (!shell) return content;
    if (!shell.includes('{{content}}')) return shell;
    return shell.split('{{content}}').join(content);
}

/** 字段宏：可重复出现在任何条目里。 */
export function replaceRoleMacros(
    text: string,
    vars: { userName?: string; charName?: string; groupName?: string; charDescription?: string; userBio?: string } = {},
): string {
    if (!text || !/\{\{\s*(?:user|char|group|char\.description|user\.bio)\s*\}\}/i.test(text)) return text;
    return text.replace(/\{\{\s*(char\.description|user\.bio|user|char|group)\s*\}\}/gi, (_m, key: string) => {
        const lower = key.toLowerCase();
        if (lower === 'user') return vars.userName || '';
        if (lower === 'char') return vars.charName || '';
        if (lower === 'group') return vars.groupName || '';
        if (lower === 'char.description') return vars.charDescription || '';
        return vars.userBio || '';
    });
}

const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function createCustomPromptBlock(partial: Partial<CustomPromptBlock> = {}): CustomPromptBlock {
    return {
        id: partial.id || newId('pb'),
        name: partial.name?.trim() || '新的自定义提示词',
        anchor: partial.anchor && ['system_top', 'system_bottom', 'before_recency'].includes(partial.anchor) ? partial.anchor : 'system_top',
        enabled: partial.enabled ?? true,
        content: partial.content ?? '',
        position: partial.position === 'chat' ? 'chat' : 'pipeline',
        role: partial.role && ['system', 'user', 'assistant'].includes(partial.role) ? partial.role : 'system',
        depth: typeof partial.depth === 'number' && partial.depth >= 0 ? Math.floor(partial.depth) : 0,
        updatedAt: partial.updatedAt ?? Date.now(),
    };
}

export function createBuiltInPromptPreset(): PromptPresetV2 {
    return {
        id: 'preset_online_builtin',
        name: '内置（可直接改）',
        builtIn: true,
        order: [...DEFAULT_PROMPT_ORDER],
        sectionTemplates: {},
        blocks: {},
        conditions: {},
        custom: [],
        overrides: {},
        disabled: [],
        generation: normalizeGeneration(undefined),
        updatedAt: 0,
    };
}

/* ────────────────────────── 归一化与迁移 ────────────────────────── */

function isV2Preset(value: any): boolean {
    return !!value && typeof value === 'object' && Array.isArray(value.order);
}

function normalizeBlocks(raw: unknown): Record<string, PromptBlockOverride> {
    const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const out: Record<string, PromptBlockOverride> = {};
    for (const [id, value] of Object.entries(source)) {
        if (!id || !value || typeof value !== 'object') continue;
        const item = value as Partial<PromptBlockOverride>;
        out[id] = { enabled: item.enabled === true, content: typeof item.content === 'string' ? item.content : '' };
    }
    return out;
}

function normalizeTemplates(raw: unknown): Record<string, string> {
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!CORE_CONTEXT_SECTION_IDS.includes(id) || typeof value !== 'string') continue;
        // v2 的 {{content}} 外壳、空串都视为「没自定义过」，升级后直接用 v3 默认模板。
        if (!value.trim() || value === DEFAULT_SECTION_TEMPLATE || value === sectionDefaultTemplate(id)) continue;
        out[id] = value;
    }
    return out;
}

function normalizeCustom(raw: unknown): CustomPromptBlock[] {
    if (!Array.isArray(raw)) return [];
    const out: CustomPromptBlock[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const block = createCustomPromptBlock(item as Partial<CustomPromptBlock>);
        if (seen.has(block.id)) continue;
        seen.add(block.id);
        out.push(block);
    }
    return out;
}

function normalizeGeneration(raw: unknown): PromptGenerationSettings {
    const source = raw && typeof raw === 'object' ? raw as Partial<PromptGenerationSettings> : {};
    const num = (value: unknown, min: number, max: number): number | undefined => (
        typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : undefined
    );
    return {
        enabled: source.enabled === true,
        temperature: num(source.temperature, 0, 2) ?? 0.85,
        maxTokens: num(source.maxTokens, 256, 200000) ?? 8000,
        topP: num(source.topP, 0, 1) ?? 0.95,
    };
}

function normalizeOverrides(raw: unknown): Record<string, PromptItemOverride> {
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, PromptItemOverride> = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!DEF_BY_ID.has(id) || !value || typeof value !== 'object') continue;
        const item = value as PromptItemOverride;
        const entry: PromptItemOverride = {};
        if (typeof item.label === 'string' && item.label.trim()) entry.label = item.label.trim();
        if (typeof item.content === 'string') entry.content = item.content;
        if (item.role && ['system', 'user', 'assistant'].includes(item.role)) entry.role = item.role;
        if (item.position === 'chat') entry.position = 'chat';
        if (typeof item.depth === 'number' && item.depth >= 0) entry.depth = Math.floor(item.depth);
        if (Object.keys(entry).length > 0) out[id] = entry;
    }
    return out;
}

function normalizeConditions(raw: unknown): Record<string, { enabled: boolean; content: string }> {
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, { enabled: boolean; content: string }> = {};
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
        if (!(APP_RULE_CONDITION_IDS as readonly string[]).includes(id) || !value || typeof value !== 'object') continue;
        const item = value as { enabled?: unknown; content?: unknown };
        out[id] = { enabled: item.enabled !== false, content: typeof item.content === 'string' ? item.content : '' };
    }
    return out;
}

/** 把旧 preset.pipelineOrder / contextOrder 迁移成 v2 的 order，并补齐缺失项。 */
export function migrateOrder(rawOrder: unknown, custom: CustomPromptBlock[], contextOrder?: unknown): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const push = (id: string) => {
        if (!id || seen.has(id)) return;
        seen.add(id);
        out.push(id);
    };
    const expand = (id: string) => {
        if (id === 'block:app_rules') {
            for (const condition of APP_RULE_CONDITION_IDS) push(`cond:${condition}`);
            return;
        }
        const normalized = id.startsWith('ctx:') || id.startsWith('block:') || id.startsWith('cond:') || id.startsWith('custom:')
            ? id
            : CORE_CONTEXT_SECTION_IDS.includes(id) ? `ctx:${id}` : '';
        if (normalized) push(normalized);
    };
    if (Array.isArray(rawOrder) && rawOrder.length > 0) {
        for (const id of rawOrder) if (typeof id === 'string') expand(id);
    } else if (Array.isArray(contextOrder) && contextOrder.length > 0) {
        for (const id of contextOrder) if (typeof id === 'string') expand(`ctx:${id}`);
        for (const def of PIPELINE_BLOCK_DEFS) if (def.id !== 'block:app_rules') push(def.id);
        for (const condition of APP_RULE_CONDITION_IDS) push(`cond:${condition}`);
    } else {
        for (const id of DEFAULT_PROMPT_ORDER) if (id !== HISTORY_ITEM_ID) push(id);
    }
    // 自定义片段：旧数据里可能不在顺序表里。
    for (const block of custom) push(`custom:${block.id}`);
    return finalizeOrder(out, custom);
}

/** 补 history、补缺失条目、清理未知项，并把自定义片段按 anchor 落在默认位置。 */
export function finalizeOrder(order: string[], custom: CustomPromptBlock[]): string[] {
    const customIds = new Set(custom.map(block => block.id));
    const out: string[] = [];
    const seen = new Set<string>();
    for (const id of order) {
        if (id === HISTORY_ITEM_ID) {
            if (!seen.has(id)) { seen.add(id); out.push(id); }
            continue;
        }
        if (!DEF_BY_ID.has(id) && !id.startsWith('custom:')) continue;
        if (id.startsWith('custom:') && !customIds.has(id.slice('custom:'.length))) continue;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push(id);
    }
    let historyIndex = out.indexOf(HISTORY_ITEM_ID);
    if (historyIndex < 0) {
        const firstVolatile = out.findIndex(id => id === 'ctx:time' || id === 'ctx:palace_recall' || id === 'ctx:emotion' || id === 'ctx:schedule');
        historyIndex = firstVolatile >= 0 ? firstVolatile : out.length;
        out.splice(historyIndex, 0, HISTORY_ITEM_ID);
    }
    // 缺失的系统段 / 条件段 / 片段：按默认顺序补；易变段补在 history 之后。
    for (const def of PROMPT_ITEM_DEFS) {
        if (seen.has(def.id)) continue;
        seen.add(def.id);
        const volatile = def.id === 'ctx:time' || def.id === 'ctx:palace_recall' || def.id === 'ctx:emotion' || def.id === 'ctx:schedule'
            || def.id === 'block:volatile_header' || def.id === 'block:mode_return' || def.id === 'block:recency_tail';
        if (volatile) out.push(def.id);
        else out.splice(Math.max(0, out.indexOf(HISTORY_ITEM_ID)), 0, def.id);
    }
    for (const block of custom) {
        const id = `custom:${block.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        if (block.anchor === 'system_top') out.unshift(id);
        else if (block.anchor === 'before_recency') out.push(id);
        else out.splice(Math.max(0, out.indexOf(HISTORY_ITEM_ID)), 0, id);
    }
    return out;
}

function normalizePreset(raw: any, fallbackId?: string): PromptPresetV2 {
    const custom = normalizeCustom(raw?.custom);
    const v2 = isV2Preset(raw);
    const base = createBuiltInPromptPreset();
    const order = v2 ? finalizeOrder(raw.order.filter((id: unknown) => typeof id === 'string'), custom)
        : migrateOrder(raw?.pipelineOrder, custom, raw?.contextOrder);
    const conditions = normalizeConditions(raw?.conditions);
    // v1 的「聊天行为规范」整块覆盖没有条件子条目；迁移时整块挂到第一段，
    // 其余条件段保持为空即可维持旧的「整块替换」语义。
    if (!v2) {
        const legacy = raw?.blocks?.['chat.app_rules'];
        if (legacy && legacy.enabled === true && typeof legacy.content === 'string' && legacy.content.trim()) {
            conditions.top = { enabled: true, content: legacy.content };
        }
    }
    return {
        id: typeof raw?.id === 'string' && raw.id ? raw.id : fallbackId || base.id,
        name: typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : '未命名预设',
        builtIn: raw?.builtIn === true,
        order,
        sectionTemplates: normalizeTemplates(raw?.sectionTemplates),
        blocks: normalizeBlocks(raw?.blocks),
        conditions,
        custom,
        overrides: normalizeOverrides(raw?.overrides),
        disabled: Array.isArray(raw?.disabled) ? raw.disabled.filter((id: unknown): id is string => typeof id === 'string' && (DEF_BY_ID.has(id) || id.startsWith('custom:'))) : [],
        generation: normalizeGeneration(raw?.generation),
        updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : 0,
    };
}

function normalizeState(raw: any): PromptChannelState {
    const presetsRaw = Array.isArray(raw?.presets) ? raw.presets : [];
    const presets: PromptPresetV2[] = presetsRaw.map((preset: unknown) => normalizePreset(preset));
    if (!presets.some(preset => preset.id === 'preset_online_builtin')) presets.unshift(createBuiltInPromptPreset());
    const activePresetId = typeof raw?.activePresetId === 'string' && presets.some(preset => preset.id === raw.activePresetId)
        ? raw.activePresetId
        : presets[0].id;
    return { version: 3, activePresetId, presets };
}

/* ────────────────────────── 存储与订阅 ────────────────────────── */

export const PROMPT_CHANNEL_STORAGE_KEY = 'sully_prompt_channel_v1';
export const BUILT_IN_PROMPT_PRESET_ID = 'preset_online_builtin';

let cachedState: PromptChannelState | null = null;
let channelVersion = 0;
const listeners = new Set<() => void>();
const lastDefaults = new Map<string, string>();
const lastAppRuleParts = new Map<string, string>();

export function getPromptChannelState(): PromptChannelState {
    if (cachedState) return cachedState;
    try {
        const raw = localStorage.getItem(PROMPT_CHANNEL_STORAGE_KEY);
        cachedState = raw ? normalizeState(JSON.parse(raw)) : normalizeState({ presets: [createBuiltInPromptPreset()] });
    } catch {
        cachedState = normalizeState({ presets: [createBuiltInPromptPreset()] });
    }
    return cachedState;
}

export function getPromptChannelVersion(): number {
    return channelVersion;
}

export function setPromptChannelState(next: unknown): void {
    cachedState = normalizeState(next);
    channelVersion += 1;
    lastDefaults.clear();
    lastAppRuleParts.clear();
    try { localStorage.setItem(PROMPT_CHANNEL_STORAGE_KEY, JSON.stringify(cachedState)); } catch { /* 隐私模式 / 配额满：内存里仍然生效 */ }
    listeners.forEach(listener => listener());
}

export function subscribePromptChannel(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function refreshPromptChannelFromStorage(): void {
    cachedState = null;
    channelVersion += 1;
    listeners.forEach(listener => listener());
}

export function getActivePromptPreset(): PromptPresetV2 {
    const state = getPromptChannelState();
    return state.presets.find(preset => preset.id === state.activePresetId) || state.presets[0];
}

function replaceActive(mutator: (preset: PromptPresetV2) => PromptPresetV2): PromptPresetV2 {
    const state = getPromptChannelState();
    const presets = state.presets.map(preset => (
        preset.id === state.activePresetId ? { ...mutator(preset), updatedAt: Date.now() } : preset
    ));
    setPromptChannelState({ ...state, presets });
    return presets.find(preset => preset.id === state.activePresetId)!;
}

export function activatePromptPreset(id: string): void {
    const state = getPromptChannelState();
    if (!state.presets.some(preset => preset.id === id)) return;
    setPromptChannelState({ ...state, activePresetId: id });
}

export function createPromptPreset(name: string, copyFrom?: PromptPresetV2): PromptPresetV2 {
    const source = copyFrom || getActivePromptPreset();
    const custom = source.custom.map(block => createCustomPromptBlock({ ...block, id: newId('pb') }));
    const idMap = new Map(source.custom.map((block, index) => [block.id, custom[index].id]));
    const order = source.order.map(entry => {
        if (!entry.startsWith('custom:')) return entry;
        const next = idMap.get(entry.slice('custom:'.length));
        return next ? `custom:${next}` : entry;
    }).filter(entry => !entry.startsWith('custom:') || idMap.has(entry.slice('custom:'.length)));
    const preset: PromptPresetV2 = {
        ...source,
        id: newId('preset'),
        name: name.trim() || '新的预设',
        builtIn: false,
        custom,
        order: finalizeOrder(order, custom),
        sectionTemplates: { ...source.sectionTemplates },
        blocks: { ...source.blocks },
        conditions: { ...source.conditions },
        overrides: { ...source.overrides },
        disabled: [...source.disabled],
        generation: { ...source.generation },
        updatedAt: Date.now(),
    };
    const state = getPromptChannelState();
    setPromptChannelState({ ...state, activePresetId: preset.id, presets: [...state.presets, preset] });
    return preset;
}

export function renamePromptPreset(id: string, name: string): void {
    const state = getPromptChannelState();
    setPromptChannelState({
        ...state,
        presets: state.presets.map(preset => preset.id === id ? { ...preset, name: name.trim() || preset.name, updatedAt: Date.now() } : preset),
    });
}

export function deletePromptPreset(id: string): void {
    const state = getPromptChannelState();
    const target = state.presets.find(preset => preset.id === id);
    if (!target || target.builtIn) return;
    const presets = state.presets.filter(preset => preset.id !== id);
    setPromptChannelState({ ...state, presets, activePresetId: state.activePresetId === id ? presets[0].id : state.activePresetId });
}

export function resetActivePromptPreset(): void {
    replaceActive(preset => ({
        ...createBuiltInPromptPreset(),
        id: preset.id,
        name: preset.builtIn ? '内置（可直接改）' : preset.name,
        builtIn: preset.builtIn,
    }));
}

/* ────────────────────────── 条目查询 ────────────────────────── */

export interface ResolvedPromptItem {
    id: string;
    kind: PromptItemKind;
    label: string;
    group: string;
    hint: string;
    enabled: boolean;
    content: string;
    token?: string;
    customized: boolean;
    isCustom: boolean;
    role: PromptRole;
    position: PromptItemPosition;
    depth: number;
    custom?: CustomPromptBlock;
}

function sectionTemplateFor(preset: PromptPresetV2, sectionId: string): string {
    return preset.sectionTemplates[sectionId] ?? sectionDefaultTemplate(sectionId);
}

function conditionContentFor(preset: PromptPresetV2, id: string): string {
    const override = preset.conditions[id];
    if (override && override.content.trim()) return override.content;
    return lastAppRuleParts.get(id) || lastDefaults.get(`cond:${id}`) || '';
}

function blockContentFor(preset: PromptPresetV2, blockId: string): string {
    const override = preset.blocks[blockId];
    if (override && override.enabled && override.content.trim()) return override.content;
    return lastDefaults.get(blockId) || STATIC_BLOCK_TEXTS[blockId] || '';
}

export function getPresetItems(preset: PromptPresetV2 = getActivePromptPreset()): ResolvedPromptItem[] {
    const items: ResolvedPromptItem[] = [];
    for (const id of preset.order) {
        if (id === HISTORY_ITEM_ID) {
            items.push({
                id, kind: 'history', label: '历史消息', group: '分界', hint: '这条线以上的内容进稳定 system，以下的内容进历史之后的易变 system。',
                enabled: true, content: '', customized: false, isCustom: false, role: 'system', position: 'pipeline', depth: 0,
            });
            continue;
        }
        if (id.startsWith('custom:')) {
            const block = preset.custom.find(item => `custom:${item.id}` === id);
            if (!block) continue;
            items.push({
                id, kind: 'custom', label: block.name, group: '自定义', hint: '你添加的片段，可改名、改位置、插进历史。',
                enabled: block.enabled, content: block.content, customized: true, isCustom: true,
                role: block.role || 'system', position: block.position === 'chat' ? 'chat' : 'pipeline', depth: block.depth || 0, custom: block,
            });
            continue;
        }
        const def = DEF_BY_ID.get(id);
        if (!def) continue;
        const override = preset.overrides[id];
        const disabled = preset.disabled.includes(id);
        if (def.kind === 'section' && def.sectionId) {
            const template = sectionTemplateFor(preset, def.sectionId);
            const customized = template !== sectionDefaultTemplate(def.sectionId);
            items.push({
                id, kind: 'section', label: override?.label || def.label, group: def.group, hint: def.hint,
                enabled: !disabled, content: template, token: def.token, customized,
                isCustom: false, role: 'system', position: 'pipeline', depth: 0,
            });
        } else if (def.kind === 'condition') {
            const conditionId = id.slice('cond:'.length);
            const condition = preset.conditions[conditionId];
            const content = conditionContentFor(preset, conditionId);
            items.push({
                id, kind: 'condition', label: override?.label || def.label, group: def.group, hint: def.hint,
                enabled: !disabled && condition?.enabled !== false, content,
                customized: !!condition && (condition.enabled === false || condition.content.trim().length > 0 || preset.disabled.includes(id)),
                isCustom: false, role: 'system', position: 'pipeline', depth: 0,
            });
        } else {
            const blockId = id.slice('block:'.length);
            const content = blockContentFor(preset, id);
            items.push({
                id, kind: 'block', label: override?.label || def.label, group: def.group, hint: def.hint,
                enabled: !disabled, content, customized: !!preset.blocks[id]?.enabled || !!preset.overrides[id]?.content,
                isCustom: false, role: override?.role || 'system',
                position: override?.position === 'chat' ? 'chat' : 'pipeline', depth: override?.depth || 0,
            });
        }
    }
    return items;
}

export function getPromptItemDef(id: string): PromptItemDef | undefined {
    return DEF_BY_ID.get(id);
}

/* ────────────────────────── 编辑操作 ────────────────────────── */

export function setPromptOrder(order: string[]): void {
    replaceActive(preset => ({ ...preset, order: finalizeOrder(order, preset.custom) }));
}

export function movePromptItem(id: string, direction: -1 | 1): void {
    const preset = getActivePromptPreset();
    const index = preset.order.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= preset.order.length) return;
    const order = [...preset.order];
    [order[index], order[target]] = [order[target], order[index]];
    setPromptOrder(order);
}

export function setPromptItemEnabled(id: string, enabled: boolean): void {
    replaceActive(preset => {
        if (id.startsWith('custom:')) {
            const customId = id.slice('custom:'.length);
            return { ...preset, custom: preset.custom.map(block => block.id === customId ? { ...block, enabled } : block) };
        }
        if (id.startsWith('cond:')) {
            const conditionId = id.slice('cond:'.length);
            const current = preset.conditions[conditionId] || { enabled: true, content: '' };
            return { ...preset, conditions: { ...preset.conditions, [conditionId]: { ...current, enabled } } };
        }
        const disabled = new Set(preset.disabled);
        if (enabled) disabled.delete(id); else disabled.add(id);
        return { ...preset, disabled: [...disabled] };
    });
}

export function setPromptItemLabel(id: string, label: string): void {
    replaceActive(preset => {
        const overrides = { ...preset.overrides };
        const current = overrides[id] || {};
        const trimmed = label.trim();
        overrides[id] = { ...current, ...(trimmed ? { label: trimmed } : {}) };
        if (!trimmed) delete overrides[id].label;
        return { ...preset, overrides };
    });
}

export function setPromptItemContent(id: string, content: string): void {
    replaceActive(preset => {
        if (id.startsWith('custom:')) {
            const customId = id.slice('custom:'.length);
            return { ...preset, custom: preset.custom.map(block => block.id === customId ? { ...block, content, updatedAt: Date.now() } : block) };
        }
        if (id.startsWith('cond:')) {
            const conditionId = id.slice('cond:'.length);
            const current = preset.conditions[conditionId] || { enabled: true, content: '' };
            return { ...preset, conditions: { ...preset.conditions, [conditionId]: { ...current, content } } };
        }
        if (id.startsWith('block:')) {
            return { ...preset, blocks: { ...preset.blocks, [id]: { enabled: true, content } } };
        }
        const def = DEF_BY_ID.get(id);
        if (def?.kind === 'section' && def.sectionId) {
            const templates = { ...preset.sectionTemplates };
            if (content.trim() === sectionDefaultTemplate(def.sectionId)) delete templates[def.sectionId];
            else templates[def.sectionId] = content;
            return { ...preset, sectionTemplates: templates };
        }
        return preset;
    });
}

export function resetPromptItem(id: string): void {
    replaceActive(preset => {
        if (id.startsWith('custom:')) return preset;
        if (id.startsWith('cond:')) {
            const conditions = { ...preset.conditions };
            delete conditions[id.slice('cond:'.length)];
            return { ...preset, conditions };
        }
        if (id.startsWith('block:')) {
            const blocks = { ...preset.blocks };
            delete blocks[id];
            return { ...preset, blocks, overrides: { ...preset.overrides, [id]: { ...(preset.overrides[id] || {}), content: undefined } } };
        }
        const def = DEF_BY_ID.get(id);
        if (def?.sectionId) {
            const templates = { ...preset.sectionTemplates };
            delete templates[def.sectionId];
            return { ...preset, sectionTemplates: templates };
        }
        return preset;
    });
}

export function setPromptItemPosition(id: string, patch: { position?: PromptItemPosition; role?: PromptRole; depth?: number }): void {
    replaceActive(preset => {
        if (id.startsWith('custom:')) {
            const customId = id.slice('custom:'.length);
            return {
                ...preset,
                custom: preset.custom.map(block => block.id === customId ? { ...block, ...patch, updatedAt: Date.now() } : block),
            };
        }
        const overrides = { ...preset.overrides };
        overrides[id] = { ...(overrides[id] || {}), ...patch };
        return { ...preset, overrides };
    });
}

export function addCustomPromptBlock(partial: Partial<CustomPromptBlock> = {}): CustomPromptBlock {
    const block = createCustomPromptBlock(partial);
    replaceActive(preset => {
        const custom = [...preset.custom, block];
        const order = [...preset.order];
        const id = `custom:${block.id}`;
        if (block.anchor === 'system_top') order.unshift(id);
        else if (block.anchor === 'before_recency') order.push(id);
        else order.splice(Math.max(0, order.indexOf(HISTORY_ITEM_ID)), 0, id);
        return { ...preset, custom, order: finalizeOrder(order, custom) };
    });
    return block;
}

export function updateCustomPromptBlock(id: string, patch: Partial<CustomPromptBlock>): void {
    replaceActive(preset => ({
        ...preset,
        custom: preset.custom.map(block => block.id === id ? { ...block, ...patch, updatedAt: Date.now() } : block),
    }));
}

export function removeCustomPromptBlock(id: string): void {
    replaceActive(preset => {
        const custom = preset.custom.filter(block => block.id !== id);
        return { ...preset, custom, order: preset.order.filter(entry => entry !== `custom:${id}`) };
    });
}

export function collectPromptAnchorText(anchor: PromptAnchor): string {
    const preset = getActivePromptPreset();
    return preset.custom
        .filter(block => block.anchor === anchor && block.enabled && block.content.trim())
        .map(block => block.content.trim())
        .join('\n\n');
}

/* ────────────────────────── 生成参数 ────────────────────────── */

export function getActivePromptGeneration(): PromptGenerationSettings {
    return getActivePromptPreset().generation;
}

export function setActivePromptGeneration(patch: Partial<PromptGenerationSettings>): void {
    replaceActive(preset => ({ ...preset, generation: normalizeGeneration({ ...preset.generation, ...patch }) }));
}

/* ────────────────────────── 内置片段 / 模板的兼容读写 ────────────────────────── */

export function getPromptBlockOverride(id: string): PromptBlockOverride | undefined {
    return getActivePromptPreset().blocks[id];
}

export function isPromptBlockOverridden(id: string): boolean {
    const override = getActivePromptPreset().blocks[id];
    return !!override && override.enabled && override.content.trim().length > 0;
}

export function setPromptBlockOverride(id: string, override: PromptBlockOverride): void {
    replaceActive(preset => ({ ...preset, blocks: { ...preset.blocks, [id]: override } }));
}

export function resetPromptBlock(id: string): void {
    replaceActive(preset => {
        const blocks = { ...preset.blocks };
        delete blocks[id];
        return { ...preset, blocks };
    });
}

/** 代码侧读片段：用户覆盖且非空就用覆盖，否则用默认。同时记下默认文本供设置页展示。 */
const V2_BLOCK_FOR_PROMPT_BLOCK: Record<string, string> = {
    'chat.collaboration': 'block:collaboration',
    'chat.voice': 'block:voice',
    'chat.voice_off': 'block:voice',
    'chat.mode_return': 'block:mode_return',
    'chat.bubble_rules': 'block:bubble_rules',
    'chat.bilingual': 'block:bilingual',
    'chat.html': 'block:html',
    'chat.thinking': 'block:thinking',
};

export function chatPromptBlock(id: string, defaultText: string): string {
    lastDefaults.set(id, defaultText);
    const preset = getActivePromptPreset();
    const override = preset.blocks[id];
    if (override && override.enabled && override.content.trim()) return override.content;
    // v2 把「协同 / 语音」收成了 block:* 条目；旧的 chat.* 调用仍要能读到同一份覆盖。
    const v2Id = V2_BLOCK_FOR_PROMPT_BLOCK[id];
    const v2Override = v2Id ? preset.blocks[v2Id] : undefined;
    return v2Override && v2Override.enabled && v2Override.content.trim() ? v2Override.content : defaultText;
}

export function getLastPromptBlockDefault(id: string): string | undefined {
    return lastDefaults.get(id);
}

/** 条件段的默认文本由 buildSystemPromptParts 预热，设置页用它展示「默认长什么样」。 */
export function setAppRulePartSamples(parts: Array<{ id: string; text: string }>): void {
    lastAppRuleParts.clear();
    for (const part of parts) {
        lastAppRuleParts.set(part.id, part.text);
        lastDefaults.set(`cond:${part.id}`, part.text);
    }
}

export function getAppRulePartSamples(): Array<{ id: string; text: string }> {
    return [...lastAppRuleParts.entries()].map(([id, text]) => ({ id, text }));
}

export function getSectionTemplate(sectionId: string): string {
    return sectionTemplateFor(getActivePromptPreset(), sectionId);
}

export function setSectionTemplate(sectionId: string, template: string): void {
    if (!CORE_CONTEXT_SECTION_IDS.includes(sectionId)) return;
    replaceActive(preset => {
        const templates = { ...preset.sectionTemplates };
        const value = template.trim() === sectionDefaultTemplate(sectionId) ? '' : template;
        if (value) templates[sectionId] = value; else delete templates[sectionId];
        return { ...preset, sectionTemplates: templates };
    });
}

export function resetSectionTemplate(sectionId: string): void {
    replaceActive(preset => {
        const templates = { ...preset.sectionTemplates };
        delete templates[sectionId];
        return { ...preset, sectionTemplates: templates };
    });
}

/* ────────────────────────── 顺序兼容层 ────────────────────────── */

export function getPipelineOrder(): string[] {
    return [...getActivePromptPreset().order];
}

export function isPipelineOrderCustomized(): boolean {
    const order = getActivePromptPreset().order;
    return order.join('|') !== DEFAULT_PROMPT_ORDER.join('|');
}

export function setPipelineOrder(order: string[]): void {
    setPromptOrder(order);
}

export function movePipelineEntry(id: string, direction: -1 | 1): string[] {
    movePromptItem(id, direction);
    return getPipelineOrder();
}

export function resetPipelineOrder(): void {
    replaceActive(preset => ({ ...preset, order: finalizeOrder([...DEFAULT_PROMPT_ORDER], preset.custom) }));
}

export function getContextSectionOrder(): string[] {
    const order = getActivePromptPreset().order
        .filter(id => id.startsWith('ctx:'))
        .map(id => id.slice('ctx:'.length));
    for (const id of CORE_CONTEXT_SECTION_IDS) if (!order.includes(id)) order.push(id);
    return order;
}

export function isContextSectionOrderCustomized(): boolean {
    return getContextSectionOrder().join('|') !== CORE_CONTEXT_SECTION_IDS.join('|');
}

export function setContextSectionOrder(sectionIds: string[]): void {
    const preset = getActivePromptPreset();
    const requested = sectionIds.filter(id => CORE_CONTEXT_SECTION_IDS.includes(id));
    for (const id of CORE_CONTEXT_SECTION_IDS) if (!requested.includes(id)) requested.push(id);
    const nonCtx = preset.order.filter(id => !id.startsWith('ctx:'));
    const firstCtx = preset.order.findIndex(id => id.startsWith('ctx:'));
    const insertAt = firstCtx < 0 ? 0 : Math.min(firstCtx, nonCtx.length);
    const order = [...nonCtx.slice(0, insertAt), ...requested.map(id => `ctx:${id}`), ...nonCtx.slice(insertAt)];
    setPromptOrder(order);
}

export function resetContextSectionOrder(): void {
    const preset = getActivePromptPreset();
    const nonCtx = preset.order.filter(id => !id.startsWith('ctx:'));
    const ctx = CORE_CONTEXT_SECTION_IDS.map(id => `ctx:${id}`);
    setPromptOrder([...ctx, ...nonCtx]);
}

export function moveContextSection(id: string, direction: -1 | 1): string[] {
    const order = getContextSectionOrder();
    const index = order.indexOf(id);
    const target = index + direction;
    if (index >= 0 && target >= 0 && target < order.length) [order[index], order[target]] = [order[target], order[index]];
    setContextSectionOrder(order);
    return getContextSectionOrder();
}

/* ────────────────────────── 拼装 ────────────────────────── */

export interface AssemblePromptInput {
    /** key = section id（不带 ctx:），值是运行时真实内容。 */
    sectionTexts: Record<string, string>;
    /** key = section id，值是段内字段（角色名 / 记忆库内容 / 用户设定…）。 */
    sectionFields?: Record<string, Record<string, string>>;
    /** key = 片段 id（chat.* / block:*），值是代码默认文本（已过 chatPromptBlock 也可）。 */
    blockTexts: Record<string, string>;
    /** key = 条件段 id（不带 cond:），值是运行时默认文本。 */
    conditionTexts: Record<string, string>;
    vars?: { userName?: string; charName?: string; groupName?: string; charDescription?: string; userBio?: string };
    preset?: PromptPresetV2;
    /**
     * 用户把 chat.app_rules 整块改写后的全文。v1 的整块覆盖没有条件段结构，
     * v2 把它挂在第一个仍启用的条件段位置上输出，保证顺序仍可调。
     */
    appRulesWholeOverride?: string;
}

export interface ChatInjection {
    role: PromptRole;
    content: string;
    depth: number;
}

export interface AssemblePromptResult {
    stable: string;
    volatile: string;
    chat: ChatInjection[];
}

const appendText = (current: string, text: string): string => {
    if (!text) return current;
    if (!current) return text;
    return current.endsWith('\n') || text.startsWith('\n') ? current + text : `${current}\n\n${text}`;
};

function renderSectionText(
    preset: PromptPresetV2,
    sectionId: string,
    sectionTexts: Record<string, string>,
    sectionFields: Record<string, Record<string, string>> | undefined,
    vars: AssemblePromptInput['vars'],
): string {
    const template = sectionTemplateFor(preset, sectionId);
    const content = sectionTexts[sectionId] || STATIC_SECTION_TEXTS[sectionId] || '';
    let out = template;
    // 1) 段内字段令牌：只替换本段自己的字段；模板里没有的字段自然不输出。
    const fields = SECTION_FIELD_TOKENS[sectionId] || {};
    const values = sectionFields?.[sectionId] || {};
    for (const [field, token] of Object.entries(fields)) {
        const placeholder = `{{${token}}}`;
        if (!out.includes(placeholder)) continue;
        const fieldValue = values[field];
        out = out.split(placeholder).join(fieldValue !== undefined && fieldValue !== '' ? fieldValue : (field === 'content' ? content : ''));
    }
    // 2) 兼容 v1/v2：{{content}} 与整段令牌都代表整段真实内容。
    out = out.split('{{content}}').join(content);
    out = out.split(sectionToken(sectionId)).join(content);
    // 3) 允许跨段引用。
    for (const id of CORE_CONTEXT_SECTION_IDS) {
        if (id === sectionId) continue;
        const token = sectionToken(id);
        if (out.includes(token)) out = out.split(token).join(sectionTexts[id] || '');
    }
    return replaceRoleMacros(out, vars);
}

export function assemblePromptPreset(input: AssemblePromptInput): AssemblePromptResult {
    const preset = input.preset || getActivePromptPreset();
    let stable = '';
    let volatile = '';
    let bucket: 'stable' | 'volatile' = 'stable';
    const chat: ChatInjection[] = [];
    let appRulesWholeEmitted = false;
    for (const id of preset.order) {
        if (id === HISTORY_ITEM_ID) { bucket = 'volatile'; continue; }
        if (preset.disabled.includes(id)) continue;
        const def = DEF_BY_ID.get(id);
        if (!def && !id.startsWith('custom:')) continue;
        let text = '';
        let position: PromptItemPosition = 'pipeline';
        let role: PromptRole = 'system';
        let depth = 0;
        if (id.startsWith('custom:')) {
            const block = preset.custom.find(item => `custom:${item.id}` === id);
            if (!block || !block.enabled || !block.content.trim()) continue;
            text = replaceRoleMacros(block.content, input.vars);
            position = block.position === 'chat' ? 'chat' : 'pipeline';
            role = block.role || 'system';
            depth = block.depth || 0;
        } else if (def?.kind === 'section' && def.sectionId) {
            text = renderSectionText(preset, def.sectionId, input.sectionTexts, input.sectionFields, input.vars);
        } else if (def?.kind === 'condition') {
            const conditionId = id.slice('cond:'.length);
            if (input.appRulesWholeOverride) {
                if (appRulesWholeEmitted) continue;
                appRulesWholeEmitted = true;
                text = replaceRoleMacros(input.appRulesWholeOverride, input.vars);
            } else {
                const override = preset.conditions[conditionId];
                if (override && override.enabled === false) continue;
                text = override && override.content.trim() ? override.content : (input.conditionTexts[conditionId] || '');
                text = replaceRoleMacros(text, input.vars);
            }
        } else if (def?.kind === 'block') {
            const override = preset.blocks[id];
            text = override && override.enabled && override.content.trim()
                ? override.content
                : (id in input.blockTexts ? input.blockTexts[id] : (STATIC_BLOCK_TEXTS[id] || ''));
            text = replaceRoleMacros(text, input.vars);
        }
        if (!text.trim()) continue;
        if (position === 'chat') {
            chat.push({ role, content: text.trim(), depth: Math.max(0, Math.floor(depth)) });
            continue;
        }
        if (bucket === 'stable') stable = appendText(stable, text);
        else volatile = appendText(volatile, text);
    }
    return { stable, volatile, chat };
}

/** v1 兼容：把 sectionTexts / blockTexts / custom 按 order 拼成一条文本。 */
export function assemblePromptPipeline(
    sectionTexts: Record<string, string>,
    blockTexts: Record<string, string>,
    custom: CustomPromptBlock[],
    order: string[],
    fallbackText: string,
    sectionTemplates: Record<string, string> = {},
): string {
    if (Object.keys(sectionTexts).length === 0) return fallbackText;
    const preset: PromptPresetV2 = {
        ...createBuiltInPromptPreset(),
        order: finalizeOrder(order.filter(id => id !== HISTORY_ITEM_ID), custom),
        sectionTemplates,
        custom,
    };
    return assemblePromptPreset({ sectionTexts, blockTexts, conditionTexts: {}, preset }).stable;
}

/* ────────────────────────── 统计 / 导入导出 ────────────────────────── */

export function countPromptPresetEdits(): number {
    const preset = getActivePromptPreset();
    return Object.keys(preset.sectionTemplates).length
        + Object.keys(preset.blocks).length
        + Object.keys(preset.conditions).length
        + Object.keys(preset.overrides).length
        + preset.disabled.length
        + preset.custom.length
        + (preset.generation.enabled ? 1 : 0);
}

export function exportPromptChannel(): string {
    return JSON.stringify(getPromptChannelState(), null, 2);
}

export function importPromptChannel(json: string): void {
    setPromptChannelState(JSON.parse(json));
}

/** 预设在外部被替换后，让界面重新读一遍。 */
export function notifyPromptChannelChanged(): void {
    channelVersion += 1;
    listeners.forEach(listener => listener());
}

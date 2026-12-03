/**
 * 聊天行为规范（chat.app_rules）的条件拆分。
 *
 * 这一大段文字由十几个「开关成立才出现」的小段拼成，整块覆盖的话用户没法只关掉
 * 小红书说明而保留气泡规则。这里不搬运正文，只在原文的行首插入不可见标记
 * `@@PART:id@@`，运行时按标记切开——正文一个字符都不改，默认排序也原样保留。
 *
 * 用户如果整块覆盖了 chat.app_rules（旧预设或手改），文本里没有标记，就退回单条。
 */

export interface AppRulePartDef {
    id: string;
    label: string;
    hint: string;
}

/** 顺序即默认拼接顺序。 */
export const APP_RULE_PART_DEFS: ReadonlyArray<AppRulePartDef> = [
    { id: 'top', label: '手机聊天模式与格式', hint: '最高优先级：线上聊天、不写动作、气泡换行、引用、表情库、时间跨度。' },
    { id: 'emoji', label: '理解表情包', hint: '表情包按上文读情绪，不按图名当动作。' },
    { id: 'bottomline', label: '核心防踩雷底线', hint: '拒绝万能空话、情绪雷达、弦外之音、害怕时的处理顺序。' },
    { id: 'persona_lock', label: '人设转译锁', hint: '底线归逻辑，语气与句长归角色自己。' },
    { id: 'actions', label: '可用动作与工具', hint: '回戳、转账、收退转账、纪念日、定时消息，以及记忆/日记/笔记的读取动作。' },
    { id: 'search', label: '主动搜索', hint: '搜索开关打开时出现：[[SEARCH: 关键词]]。' },
    { id: 'diary_notion', label: 'Notion 日记', hint: 'Notion 日记开关打开时出现：写日记、翻日记、格式与心态。' },
    { id: 'diary_feishu', label: '飞书日记', hint: '飞书日记开关打开时出现。' },
    { id: 'notes', label: '用户笔记', hint: 'Notion 笔记开关打开时出现：偷看用户笔记的小窗口。' },
    { id: 'xhs', label: '小红书', hint: '角色自己的小红书开关与 MCP 都可用时出现：搜索、浏览、发帖、评论。' },
];

const MARKER_RE = /@@PART:([a-z_]+)@@/g;

export interface AppRulePart {
    id: string;
    label: string;
    text: string;
}

/** 按行首标记把整块文本切成条件段；没有标记时返回单条 all。 */
export function splitAppRuleParts(text: string): AppRulePart[] {
    if (!text) return [];
    if (!text.includes('@@PART:')) {
        return [{ id: 'all', label: '聊天行为规范（整块）', text }];
    }
    const out: AppRulePart[] = [];
    const matches = [...text.matchAll(MARKER_RE)];
    if (matches.length === 0) return [{ id: 'all', label: '聊天行为规范（整块）', text }];
    const firstIndex = matches[0].index ?? 0;
    if (firstIndex > 0) {
        out.push({ id: 'all', label: '聊天行为规范（整块）', text: text.slice(0, firstIndex) });
    }
    for (let i = 0; i < matches.length; i += 1) {
        const match = matches[i];
        const start = (match.index ?? 0) + match[0].length;
        const end = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
        const id = match[1];
        const def = APP_RULE_PART_DEFS.find(item => item.id === id);
        out.push({ id, label: def?.label || id, text: text.slice(start, end) });
    }
    return out;
}

/** 只保留 id 合法、正文非空的条件段。 */
export function normalizeAppRuleParts(parts: AppRulePart[]): AppRulePart[] {
    return parts.filter(part => part.text.trim().length > 0);
}

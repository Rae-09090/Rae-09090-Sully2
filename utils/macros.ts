/**
 * 随机宏展开（`{{random::a::b}}`）。
 *
 * 需求：发给模型的请求里不能出现字面量 `{{random::2::1}}`，必须先在本地抽一次签。
 * 这条链路统一放在「出站文本」上做（见 utils/outboundText.ts）：
 *   - 私聊 / 群聊 / 见面 / 剧情 / 各类生成请求，在真正 fetch 之前统一展开；
 *   - 提示词预设正文里写的随机宏，也是靠这一层生效，所以预设不需要各自处理。
 *
 * 语法（对齐 ai-virtual-phone 的 macro-engine）：
 *   {{random::A::B::C}}  按 `::` 分隔抽一个
 *   {{random:A,B,C}}     按逗号 / 竖线 / 换行分隔抽一个（兼容酒馆写法）
 *   {{random}}           1–100 的随机整数
 *
 * 只处理 `random` 系列，其它宏（`{{char}}` / `{{user}}` / `{{group}}` 等）原样保留，
 * 由各条管线自己替换——这里绝不吞掉不认识的宏。
 */

const MAX_EXPAND_PASSES = 8;

/** 匹配最内层 `{{...}}`（内部不含花括号），保证嵌套宏由内向外展开。 */
const INNER_MACRO = /\{\{([^{}]*?)\}\}/gs;
const RANDOM_MACRO_TEST = /\{\{\s*random(?:::|:|}}|\s*}})/i;

export interface MacroExpandOptions {
    /** 注入随机源，测试用；默认 Math.random。 */
    random?: () => number;
    /** 最多展开几轮（默认 8），防止宏互相引用时死循环。 */
    maxPasses?: number;
}

/** 文本里是否包含随机宏。UI 用来提示「这条预设里有随机宏」。 */
export function hasRandomMacro(text: unknown): boolean {
    return typeof text === 'string' && RANDOM_MACRO_TEST.test(text);
}

const pick = (items: string[], random: () => number): string => {
    if (items.length === 0) return '';
    const index = Math.floor(random() * items.length);
    return items[Math.min(items.length - 1, Math.max(0, index))];
};

/** 解析一个宏体，返回替换结果；返回 null 表示「不认识，原样保留」。 */
function resolveBody(body: string, random: () => number): string | null {
    const trimmed = body.trim();
    // 只认 random 系列；randomXxx 之类交给下游原样保留。
    if (!/^random(?:::|:|\s|$)/i.test(trimmed)) return null;

    // 裸 {{random}}：1–100 的整数
    if (/^random$/i.test(trimmed)) return String(1 + Math.floor(random() * 100));

    if (trimmed.startsWith('random::')) {
        // {{random::}} 空列表 → 空串，避免把字面量发给模型
        const items = trimmed.slice('random::'.length).split('::').map(item => item.trim()).filter(Boolean);
        return pick(items, random);
    }

    if (trimmed.startsWith('random:')) {
        const items = trimmed.slice('random:'.length).split(/[,\n|]/).map(item => item.trim()).filter(Boolean);
        return pick(items, random);
    }

    return null;
}

/**
 * 展开文本里的随机宏。没有随机宏时原样返回同一个字符串引用（热路径零开销）。
 */
export function expandRandomMacros(text: string, options: MacroExpandOptions = {}): string {
    if (typeof text !== 'string' || text.length === 0 || !text.includes('{{')) return text;
    if (!hasRandomMacro(text)) return text;

    const random = options.random ?? Math.random;
    const maxPasses = options.maxPasses ?? MAX_EXPAND_PASSES;
    let current = text;

    for (let pass = 0; pass < maxPasses; pass += 1) {
        let changed = false;
        const next = current.replace(INNER_MACRO, (whole: string, body: string) => {
            const resolved = resolveBody(body, random);
            if (resolved === null) return whole;
            changed = true;
            return resolved;
        });
        if (!changed) break;
        current = next;
    }

    return current;
}

/** 批量展开（消息数组、提示词块数组）。返回新数组；没有变化时返回原数组。 */
export function expandRandomMacrosInArray<T>(
    items: readonly T[],
    pickText: (item: T) => string | undefined,
    replace: (item: T, text: string) => T,
    options?: MacroExpandOptions,
): readonly T[] {
    let changed = false;
    const next = items.map(item => {
        const text = pickText(item);
        if (typeof text !== 'string' || !hasRandomMacro(text)) return item;
        const expanded = expandRandomMacros(text, options);
        if (expanded === text) return item;
        changed = true;
        return replace(item, expanded);
    });
    return changed ? next : items;
}

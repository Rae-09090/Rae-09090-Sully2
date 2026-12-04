/**
 * 正则替换系统（对齐 Tavo 的「正则」面板）。
 *
 * 作用范围（可多选）：AI 消息 / 用户消息 / 思维链 / 世界书
 * 执行时机：显示时 / 发送时 / 发送和显示时 / 接收时 / 接收并改写
 *
 * 与酒馆/Tavo 一致的细节：
 *   - `findRegex` 支持 `/pattern/flags` 写法，不带斜杠时默认 `g`；
 *   - `replaceString` 支持 `{{match}}`（等于 `$0`）、`$0`–`$N`、`$<命名分组>`；
 *   - `trimStrings`：插入捕获组之前先从捕获内容里删掉这些字面量；
 *   - `substituteRegex`：是否在 `findRegex` 里先把宏（`{{char}}` 等）换成真实值，
 *     2 = 换完再转义正则元字符；
 *   - `minDepth` / `maxDepth`：按「距最后一条消息的条数」筛选（0 = 最新一条），
 *     -1 表示不限。
 *
 * 规则存在本用户空间的 localStorage 里（`installSpaceStorage()` 已把 localStorage
 * 换成按用户空间隔离的视图），因此切换用户不会串规则。
 */

export type RegexScope = 'ai' | 'user' | 'thinking' | 'worldbook';
export type RegexTiming = 'display' | 'send' | 'both' | 'receive' | 'receive_rewrite';
/** 规则生效的对话通道：线上聊天 / 见面剧情 / 两边都生效。 */
export type RegexChannel = 'online' | 'story' | 'global';
/** 引擎实际执行的阶段。`rewrite` 只用于「接收并改写」把已有历史写回数据库。 */
export type RegexPhase = 'display' | 'send' | 'receive' | 'rewrite' | 'edit';

export interface RegexRule {
    id: string;
    name: string;
    enabled: boolean;
    /** 分类管理用的自由分组名；空 = 未分组。 */
    group?: string;
    /** 生效通道，默认 global（兼容旧规则）。 */
    channel?: RegexChannel;
    /** 作用范围，可多选。 */
    scope: RegexScope[];
    /** 执行时机。 */
    timing: RegexTiming;
    findRegex: string;
    replaceString: string;
    /** 插入捕获组前先从捕获内容里删除的字面量。 */
    trimStrings?: string[];
    /** 0 = 不替换 findRegex 里的宏；1 = 直接替换；2 = 替换后转义正则元字符。 */
    substituteRegex?: 0 | 1 | 2;
    /** 距最后一条消息的最小/最大条数。-1 = 不限。 */
    minDepth?: number;
    maxDepth?: number;
    /** 用户手动编辑消息时是否也执行。 */
    runOnEdit?: boolean;
    updatedAt?: number;
}

export const REGEX_STORAGE_KEY = 'sully_regex_rules_v1';

export const REGEX_SCOPES: ReadonlyArray<{ id: RegexScope; label: string; hint: string }> = [
    { id: 'ai', label: 'AI 消息', hint: '角色回复的正文气泡' },
    { id: 'user', label: '用户消息', hint: '你发出去的文字' },
    { id: 'thinking', label: '思维链', hint: '心象 / 思考摘要里的内容' },
    { id: 'worldbook', label: '世界书', hint: '世界书与系统提示词里的文本' },
];

export const REGEX_TIMINGS: ReadonlyArray<{ id: RegexTiming; label: string; hint: string }> = [
    { id: 'display', label: '显示时', hint: '只在界面上替换，不改记录、不发给模型' },
    { id: 'send', label: '发送时', hint: '只在组装请求时替换，聊天记录保持原样' },
    { id: 'both', label: '发送和显示时', hint: '显示与发送都替换' },
    { id: 'receive', label: '接收时', hint: '模型回复一到就替换，存进记录的就是替换后的内容' },
    { id: 'receive_rewrite', label: '接收并改写时', hint: '在「接收时」基础上，把已有历史消息也改写并写回数据库' },
];

export const REGEX_TIMING_LABELS: Record<RegexTiming, string> = {
    display: '显示时',
    send: '发送时',
    both: '发送和显示时',
    receive: '接收时',
    receive_rewrite: '接收并改写时',
};

export const REGEX_SCOPE_LABELS: Record<RegexScope, string> = {
    ai: 'AI',
    user: '用户',
    thinking: '思维链',
    worldbook: '世界书',
};

export const REGEX_CHANNELS: ReadonlyArray<{ id: RegexChannel; label: string; hint: string }> = [
    { id: 'online', label: '线上聊天', hint: '只在私聊 / 群聊里生效' },
    { id: 'story', label: '见面剧情', hint: '只在见面 App 的剧情模式里生效' },
    { id: 'global', label: '全局', hint: '线上聊天和见面剧情都生效' },
];

export const regexChannelLabel = (channel: RegexChannel | undefined): string =>
    REGEX_CHANNELS.find(item => item.id === (channel || 'global'))?.label || '全局';

const MAX_RULE_ID_SEED = () => `rx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const scopeOrder: RegexScope[] = ['ai', 'user', 'thinking', 'worldbook'];

export function normalizeRegexScopeList(value: unknown): RegexScope[] {
    const list = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
    const picked = scopeOrder.filter(scope => list.some(item => String(item) === scope));
    return picked.length ? picked : ['ai'];
}

export function createRegexRule(partial: Partial<RegexRule> = {}): RegexRule {
    return {
        id: partial.id || MAX_RULE_ID_SEED(),
        name: partial.name ?? '新的正则规则',
        enabled: partial.enabled ?? true,
        group: typeof partial.group === 'string' ? partial.group.trim() : '',
        channel: partial.channel === 'online' || partial.channel === 'story' ? partial.channel : 'global',
        scope: normalizeRegexScopeList(partial.scope),
        timing: partial.timing ?? 'both',
        findRegex: partial.findRegex ?? '',
        replaceString: partial.replaceString ?? '',
        trimStrings: Array.isArray(partial.trimStrings) ? partial.trimStrings.filter(item => typeof item === 'string') : [],
        substituteRegex: partial.substituteRegex === 1 || partial.substituteRegex === 2 ? partial.substituteRegex : 0,
        minDepth: typeof partial.minDepth === 'number' && Number.isFinite(partial.minDepth) ? partial.minDepth : -1,
        maxDepth: typeof partial.maxDepth === 'number' && Number.isFinite(partial.maxDepth) ? partial.maxDepth : -1,
        runOnEdit: partial.runOnEdit === true,
        updatedAt: partial.updatedAt ?? Date.now(),
    };
}

export function normalizeRegexRules(raw: unknown): RegexRule[] {
    const list = Array.isArray(raw) ? raw : [];
    return list
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map(item => createRegexRule(item as Partial<RegexRule>));
}

// ─── 存储 ────────────────────────────────────────────────────────────

let cachedRules: RegexRule[] | null = null;
let cacheVersion = 0;
const listeners = new Set<() => void>();

function readFromStorage(): RegexRule[] {
    if (typeof localStorage === 'undefined') return [];
    try {
        const raw = localStorage.getItem(REGEX_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return normalizeRegexRules(Array.isArray(parsed) ? parsed : parsed?.rules);
    } catch {
        return [];
    }
}

/** 当前生效的规则（稳定引用，可直接给 useSyncExternalStore）。 */
export function getRegexRules(): RegexRule[] {
    if (cachedRules === null) cachedRules = readFromStorage();
    return cachedRules;
}

export function getRegexRulesVersion(): number {
    if (cachedRules === null) cachedRules = readFromStorage();
    return cacheVersion;
}

export function setRegexRules(rules: RegexRule[]): void {
    const normalized = normalizeRegexRules(rules);
    cachedRules = normalized;
    cacheVersion += 1;
    try {
        localStorage.setItem(REGEX_STORAGE_KEY, JSON.stringify({ version: 1, rules: normalized }));
    } catch {
        // 存不下（隐私模式/配额）时只保留内存副本，界面仍可继续编辑
    }
    for (const listener of [...listeners]) listener();
}

export function subscribeRegexRules(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

/** 备份/迁移用：导出与导入纯数据。 */
export function exportRegexRules(): RegexRule[] {
    return getRegexRules().map(rule => ({ ...rule }));
}

export function importRegexRules(raw: unknown): RegexRule[] {
    const rules = normalizeRegexRules(raw);
    setRegexRules(rules);
    return rules;
}

/** 跨标签页/空间切换：外部 storage 事件后强制重读。 */
export function refreshRegexRulesFromStorage(): void {
    cachedRules = readFromStorage();
    cacheVersion += 1;
    for (const listener of [...listeners]) listener();
}

// ─── 引擎 ────────────────────────────────────────────────────────────

export interface RegexApplyContext {
    phase: RegexPhase;
    scope: RegexScope;
    /** 当前对话通道；省略按线上聊天处理。 */
    channel?: RegexChannel;
    /** 距最后一条消息的条数，0 = 最新。世界书忽略深度。 */
    depth?: number;
    charName?: string;
    userName?: string;
    groupName?: string;
    /** 覆盖全局规则（预设预览、单元测试用）。 */
    rules?: RegexRule[];
}

const EMPTY_VARS: Record<string, string> = {};

function timingMatchesPhase(timing: RegexTiming, phase: RegexPhase): boolean {
    switch (timing) {
        case 'display': return phase === 'display';
        case 'send': return phase === 'send';
        case 'both': return phase === 'display' || phase === 'send';
        case 'receive': return phase === 'receive';
        case 'receive_rewrite': return phase === 'receive' || phase === 'rewrite';
        default: return false;
    }
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ParsedRegexLiteral {
    regex?: RegExp;
    source: string;
    error?: string;
}

/** 解析 `/pattern/flags` 或裸 pattern。 */
export function parseRegexLiteral(raw: string, forceGlobal = true): ParsedRegexLiteral {
    const source = String(raw ?? '');
    if (!source.trim()) return { source, error: '正则表达式为空' };
    let pattern = source;
    let flags = forceGlobal ? 'g' : '';
    const literal = /^\/(.+)\/([dgimsuvy]*)$/s.exec(source);
    if (literal) {
        pattern = literal[1];
        flags = literal[2] || '';
        if (forceGlobal && !flags.includes('g')) flags += 'g';
    }
    try {
        return { regex: new RegExp(pattern, flags), source: pattern };
    } catch (error) {
        return { source: pattern, error: (error as Error).message };
    }
}

function resolveVars(text: string, vars: Record<string, string>): string {
    if (!text.includes('{{')) return text;
    return text.replace(/\{\{\s*([a-zA-Z_][\w-]*)\s*\}\}/g, (whole, key: string) => {
        const value = vars[key];
        return typeof value === 'string' ? value : whole;
    });
}

function stripTrimStrings(value: string, trimStrings: string[] | undefined, vars: Record<string, string>): string {
    if (!trimStrings || trimStrings.length === 0 || !value) return value;
    let result = value;
    for (const raw of trimStrings) {
        if (!raw) continue;
        const trimmed = resolveVars(raw, vars);
        if (trimmed) result = result.split(trimmed).join('');
    }
    return result;
}

function ruleMatches(rule: RegexRule, context: RegexApplyContext): boolean {
    if (!rule.enabled) return false;
    const ruleChannel = rule.channel || 'global';
    if (ruleChannel !== 'global' && ruleChannel !== (context.channel || 'online')) return false;
    if (!rule.scope.includes(context.scope)) return false;
    if (context.phase === 'edit') {
        if (!rule.runOnEdit) return false;
    } else if (context.phase === 'send' && rule.timing === 'receive_rewrite') {
        // 「接收并改写」的新消息在到达时已经改过并存库；发送时只补改更早的历史
        // （depth 0 = 最新一条，跳过它，避免同一段文本被改两遍）。
        if (typeof context.depth === 'number' && context.depth <= 0) return false;
    } else if (!timingMatchesPhase(rule.timing, context.phase)) {
        return false;
    }
    // 世界书按整块注入，没有「第几条」的概念，深度筛选不参与。
    if (context.scope !== 'worldbook' && typeof context.depth === 'number') {
        const min = typeof rule.minDepth === 'number' ? rule.minDepth : -1;
        const max = typeof rule.maxDepth === 'number' ? rule.maxDepth : -1;
        if (min >= 0 && context.depth < min) return false;
        if (max >= 0 && context.depth > max) return false;
    }
    return true;
}

/** 单条规则应用到一段文本。 */
export function runRegexRule(rule: RegexRule, text: string, vars: Record<string, string> = EMPTY_VARS): string {
    if (!text || !rule.findRegex.trim()) return text;

    let findSource = rule.findRegex;
    if (rule.substituteRegex) {
        if (rule.substituteRegex === 2) {
            findSource = findSource.replace(/\{\{\s*([a-zA-Z_][\w-]*)\s*\}\}/g, (whole, key: string) => {
                const value = vars[key];
                return typeof value === 'string' ? escapeRegExp(value) : whole;
            });
        } else {
            findSource = resolveVars(findSource, vars);
        }
    }

    const parsed = parseRegexLiteral(findSource);
    if (!parsed.regex) return text;
    const regex = parsed.regex;
    if (regex.global || regex.sticky) regex.lastIndex = 0;

    const replaceTemplate = rule.replaceString ?? '';

    return text.replace(regex, (...args: unknown[]) => {
        // args = [match, ...groups, offset, wholeString, groupsObject?]
        const match = typeof args[0] === 'string' ? args[0] : '';
        const groupsObject = (() => {
            const last = args[args.length - 1];
            if (last && typeof last === 'object') return last as Record<string, string | undefined>;
            return undefined;
        })();
        const capture = (index: number): string => {
            const value = args[index];
            return typeof value === 'string' ? stripTrimStrings(value, rule.trimStrings, vars) : '';
        };

        // {{match}} 先换成哨兵，避免被后面的 $n 处理误伤
        const SENTINEL = '\u0000SUL_MATCH\u0000';
        let out = replaceTemplate.replace(/\{\{\s*match\s*\}\}/gi, SENTINEL);
        out = out.replace(/\$(\d+)|\$<([^>]+)>/g, (_whole, digits?: string, name?: string) => {
            if (digits !== undefined) return capture(Number(digits));
            if (name) {
                const value = groupsObject?.[name];
                return typeof value === 'string' ? stripTrimStrings(value, rule.trimStrings, vars) : '';
            }
            return '';
        });
        out = out.split(SENTINEL).join(stripTrimStrings(match, rule.trimStrings, vars));
        // 参数替换：{{char}} / {{user}} / {{group}} 以及 replaceString 里的随机宏
        out = resolveVars(out, vars);
        return out;
    });
}

/** 按阶段 + 范围跑一遍规则。 */
export function applyRegexRules(text: string, context: RegexApplyContext): string {
    if (typeof text !== 'string' || text.length === 0) return text;
    const rules = context.rules ?? getRegexRules();
    if (rules.length === 0) return text;
    const vars: Record<string, string> = {};
    if (context.charName) vars.char = context.charName;
    if (context.userName) vars.user = context.userName;
    if (context.groupName) vars.group = context.groupName;

    let result = text;
    for (const rule of rules) {
        if (!ruleMatches(rule, context)) continue;
        try {
            result = runRegexRule(rule, result, vars);
        } catch {
            // 单条规则炸掉不能影响整段文本
        }
        if (!result) return result;
    }
    return result;
}

// 显示时正则每次渲染都会跑一遍：按「文本 + 版本 + 参数」缓存，避免列表滚动时重复计算。
const displayMemo = new Map<string, string>();
const DISPLAY_MEMO_LIMIT = 300;

export function applyDisplayRegex(text: string, scope: RegexScope, depth?: number, vars?: { charName?: string; userName?: string; channel?: RegexChannel }): string {
    if (typeof text !== 'string' || text.length === 0) return text;
    const rules = getRegexRules();
    if (rules.length === 0) return text;
    const key = `${cacheVersion}\u0001${scope}\u0001${depth ?? ''}\u0001${vars?.channel ?? 'online'}\u0001${vars?.charName ?? ''}\u0001${text}`;
    const hit = displayMemo.get(key);
    if (hit !== undefined) return hit;
    const next = applyRegexRules(text, { phase: 'display', scope, depth, channel: vars?.channel, charName: vars?.charName, userName: vars?.userName });
    if (displayMemo.size >= DISPLAY_MEMO_LIMIT) displayMemo.clear();
    displayMemo.set(key, next);
    return next;
}

/** 这条消息是否需要「接收并改写」回填数据库（按 scope 判断）。 */
export function hasRewriteRuleFor(scope: RegexScope): boolean {
    return getRegexRules().some(rule => rule.enabled && rule.timing === 'receive_rewrite' && rule.scope.includes(scope));
}

/** 面板里的「测试」按钮：走同一套引擎，行为与线上一致。 */
export function testRegexRule(
    rule: RegexRule,
    input: string,
    vars: { charName?: string; userName?: string; groupName?: string } = { charName: '角色名', userName: '用户名' },
): { output: string; matchCount: number; error?: string } {
    if (!rule.findRegex.trim()) return { output: input, matchCount: 0, error: '正则表达式为空' };
    const resolvedVars: Record<string, string> = {};
    if (vars.charName) resolvedVars.char = vars.charName;
    if (vars.userName) resolvedVars.user = vars.userName;
    if (vars.groupName) resolvedVars.group = vars.groupName;
    try {
        const probe = parseRegexLiteral(rule.findRegex, true);
        if (probe.error || !probe.regex) return { output: input, matchCount: 0, error: `正则语法错误：${probe.error || '无法解析'}` };
        const globalCopy = new RegExp(probe.regex.source, probe.regex.flags.includes('g') ? probe.regex.flags : `${probe.regex.flags}g`);
        const matchCount = [...input.matchAll(globalCopy)].length;
        const output = runRegexRule(rule, input, resolvedVars);
        return { output, matchCount };
    } catch (error) {
        return { output: input, matchCount: 0, error: `正则语法错误：${(error as Error).message}` };
    }
}

/** 规则摘要（列表里一行说明）。 */
export function describeRegexRule(rule: RegexRule): string {
    const scopes = rule.scope.map(scope => REGEX_SCOPE_LABELS[scope]).join(' / ') || '未选范围';
    const depth = (() => {
        const min = typeof rule.minDepth === 'number' ? rule.minDepth : -1;
        const max = typeof rule.maxDepth === 'number' ? rule.maxDepth : -1;
        if (min < 0 && max < 0) return '深度不限';
        if (max < 0) return `深度 ≥ ${min}`;
        if (min < 0) return `深度 ≤ ${max}`;
        return `深度 ${min}–${max}`;
    })();
    return `${regexChannelLabel(rule.channel)} · ${scopes} · ${REGEX_TIMING_LABELS[rule.timing]} · ${depth}`;
}

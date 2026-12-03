/**
 * 出站文本统一处理（宏 + 发送时正则）。
 *
 * 为什么集中在这里：私聊、群聊、见面、剧情、主动消息、各种生成器最后都要把
 * `messages` 交给同一个请求函数（`utils/safeApi.ts:safeFetchJson`）。在那里做一次
 * 「随机宏展开 + 发送时正则」，就能保证：
 *   - 预设 / 提示词 / 历史消息里写的 `{{random::a::b}}` 一定在本地抽完签再发；
 *   - 发送时正则只影响这一份请求，不改本地记录（改记录由「接收并改写」负责）。
 */

import { getApiCallAmbientContext, resolveApiCallMeta } from './apiCallLog';
import { expandRandomMacros, hasRandomMacro } from './macros';
import { applyRegexRules, getRegexRules, type RegexScope } from './regexScripts';

/** 用户名由 OSContext 在资料就绪后写入一次（`{{user}}` 参与正则参数替换时要用）。 */
let outboundUserName = '';
export function setOutboundUserName(name: string | undefined | null): void {
    outboundUserName = typeof name === 'string' ? name : '';
}
export function getOutboundUserName(): string {
    return outboundUserName;
}

export interface OutboundVars {
    charName?: string;
    userName?: string;
    groupName?: string;
}

export interface OutboundTextOptions extends OutboundVars {
    scope: RegexScope;
    /** 距最后一条消息的条数，0 = 最新；世界书不传。 */
    depth?: number;
}

function currentVars(vars?: OutboundVars): OutboundVars {
    let charName = vars?.charName;
    if (!charName) {
        try {
            charName = resolveApiCallMeta(getApiCallAmbientContext()).charName;
        } catch {
            charName = undefined;
        }
    }
    return {
        charName,
        userName: vars?.userName || outboundUserName || undefined,
        groupName: vars?.groupName,
    };
}

/**
 * 单段文本出站处理：先跑发送时正则，再展开随机宏。
 * 顺序很关键：正则可以产出随机宏，所以宏放在最后，保证发出去的一定是具体内容。
 */
export function transformOutboundText(text: string, options: OutboundTextOptions): string {
    if (typeof text !== 'string' || text.length === 0) return text;
    const rules = getRegexRules();
    const vars = currentVars(options);
    let result = text;
    if (rules.length > 0) {
        result = applyRegexRules(result, {
            phase: 'send',
            scope: options.scope,
            depth: options.depth,
            charName: vars.charName,
            userName: vars.userName,
            groupName: vars.groupName,
        });
    }
    if (hasRandomMacro(result)) result = expandRandomMacros(result);
    return result;
}

/** 有没有「发送时」会生效的规则。没有的话连 JSON 都不用解析。 */
function rulesCouldAffectSend(): boolean {
    return getRegexRules().some(rule => rule.enabled
        && (rule.timing === 'send' || rule.timing === 'both' || rule.timing === 'receive_rewrite'));
}

interface ChatContentPart {
    type?: string;
    text?: string;
    [key: string]: unknown;
}

interface ChatMessageLike {
    role?: string;
    content?: unknown;
    [key: string]: unknown;
}

const scopeForRole = (role: string | undefined): RegexScope => {
    if (role === 'assistant') return 'ai';
    if (role === 'system' || role === 'developer') return 'worldbook';
    return 'user';
};

function transformContent(
    content: unknown,
    scope: RegexScope,
    depth: number | undefined,
    vars: OutboundVars,
): unknown {
    if (typeof content === 'string') return transformOutboundText(content, { scope, depth, ...vars });
    if (Array.isArray(content)) {
        let changed = false;
        const next = content.map((part: unknown) => {
            if (!part || typeof part !== 'object') return part;
            const typed = part as ChatContentPart;
            if (typeof typed.text !== 'string') return part;
            const transformed = transformOutboundText(typed.text, { scope, depth, ...vars });
            if (transformed === typed.text) return part;
            changed = true;
            return { ...typed, text: transformed };
        });
        return changed ? next : content;
    }
    return content;
}

/**
 * 处理一份 chat/completions（或 Anthropic Messages）请求体。
 * 返回新的 body 字符串；不需要改动时返回原字符串引用。
 */
export function transformOutboundRequestBody(rawBody: unknown, vars?: OutboundVars, force = false): unknown {
    if (typeof rawBody !== 'string' || rawBody.length === 0) return rawBody;
    if (!force && !rawBody.includes('{{random') && !rulesCouldAffectSend()) return rawBody;

    let parsed: Record<string, unknown>;
    try {
        parsed = JSON.parse(rawBody);
    } catch {
        return rawBody;
    }
    if (!parsed || typeof parsed !== 'object') return rawBody;

    const resolved = currentVars(vars);
    let changed = false;

    const messages = Array.isArray(parsed.messages) ? (parsed.messages as ChatMessageLike[]) : null;
    if (messages && messages.length > 0) {
        const lastIndex = messages.length - 1;
        const nextMessages = messages.map((message, index) => {
            if (!message || typeof message !== 'object') return message;
            const scope = scopeForRole(message.role);
            const depth = scope === 'worldbook' ? undefined : lastIndex - index;
            const content = transformContent(message.content, scope, depth, resolved);
            if (content === message.content) return message;
            changed = true;
            return { ...message, content };
        });
        if (changed) parsed.messages = nextMessages;
    }

    // Anthropic 原生请求的 system 是顶层字段（字符串或内容块数组）
    if (Object.prototype.hasOwnProperty.call(parsed, 'system')) {
        const system = transformContent(parsed.system, 'worldbook', undefined, resolved);
        if (system !== parsed.system) {
            parsed.system = system;
            changed = true;
        }
    }

    // 少数生成器用 prompt 单串
    if (typeof parsed.prompt === 'string' && hasRandomMacro(parsed.prompt)) {
        const prompt = transformOutboundText(parsed.prompt, { scope: 'worldbook', ...resolved });
        if (prompt !== parsed.prompt) {
            parsed.prompt = prompt;
            changed = true;
        }
    }

    return changed ? JSON.stringify(parsed) : rawBody;
}

/** 判断某个 URL 是不是「要发给模型」的端点（只有这种请求才做文本改写）。 */
export function isLlmTextEndpoint(url: string): boolean {
    const value = String(url || '');
    if (!value) return false;
    return /\/chat\/completions\/?$/i.test(value.split('?')[0])
        || /\/messages(?:\/chat\/completions)?\/?$/i.test(value.split('?')[0]);
}

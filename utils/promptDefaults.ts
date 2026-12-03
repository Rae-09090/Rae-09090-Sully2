import type { CharacterProfile, UserProfile, GroupProfile } from '../types';
import { ChatPrompts } from './chatPrompts';
import { buildChatOutputStylePrompt } from './chatOutputStylePrompt';

/**
 * 让「设置 → 提示词」里的每个内置片段都有一份真实默认文本可编辑。
 *
 * 这些片段是按角色开关/翻译设置/协同开关才生成的（例如语音说明只有开了语音才有文本，
 * 双语指令只有开了翻译才有文本）。只在真正发消息时才会被 `chatPromptBlock` 记录默认内容，
 * 所以设置页刚打开时它们的编辑框是空的。
 *
 * 这里用「临时造一份开关全开的副本」把构建器跑两遍，把每条片段的真实渲染结果填进
 * `chatPromptBlock` 的默认缓存。它只读本地数据、不发请求，也不改任何角色配置。
 */
let primedKey = '';

export async function primePromptBlockSamples(
    char: CharacterProfile | undefined,
    userProfile: UserProfile,
    groups: GroupProfile[],
): Promise<void> {
    if (!char) return;
    const key = `${char.id}:${char.name}`;
    if (primedKey === key) return;
    primedKey = key;

    // 1) 开关全开版：语音（带语种）/ 协同 / 模式切回。用同一个角色副本，不动真实配置。
    const sample = {
        ...char,
        chatVoiceEnabled: true,
        chatVoiceLang: char.chatVoiceLang || 'ja-JP',
        chatCollaborationEnabled: true,
    } as CharacterProfile;
    try {
        await ChatPrompts.buildSystemPromptParts(
            sample, userProfile, groups, [], [], [],
            undefined, undefined, null, false, undefined, undefined,
            { scene: 'chat.private', returningFromMode: 'date' },
        );
    } catch {
        // 预览用的临时构建失败不影响聊天本身，静默跳过。
    }

    // 2) 语音关闭版：只为拿到「语音关闭提示」这段的文本。
    try {
        await ChatPrompts.buildSystemPromptParts(
            { ...char, chatVoiceEnabled: false } as CharacterProfile,
            userProfile, groups, [], [], [],
            undefined, undefined, null, false, undefined, undefined,
            { scene: 'chat.private' },
        );
    } catch { /* 同上 */ }

    // 3) 输出格式三条（双语 / HTML / 思考链）走另一条构建器，用示例语种和角色名渲染一次。
    try {
        buildChatOutputStylePrompt({
            charName: char.name,
            userName: userProfile?.name,
            translationConfig: { enabled: true, sourceLang: '日本語', targetLang: '中文' },
            htmlMode: { enabled: true },
            thinkingChain: { enabled: true },
            sarEnvelopeActive: false,
        });
    } catch { /* 同上 */ }
}

/** 只在测试里重置缓存用。 */
export function resetPromptBlockSampleCache(): void {
    primedKey = '';
}

/**
 * 私聊系统提示词里仍由代码在发送前从真实数据取、不在提示词顺序表里的附加注入。
 *
 * v3 起，聊天行为规范 / 气泡格式 / 协同 / 语音 / 模式切回 / 输出格式 / 收尾钢印
 * 都已经变成顺序表里的条目，这里只列真正还在表外、只能由对应 App 决定的内容。
 */
export interface ChatInjectionSection {
    label: string;
    source: string;
    adjustable?: string;
}

export const EXTRA_INJECTION_SECTIONS: ReadonlyArray<ChatInjectionSection> = [
    { label: '各 App 当前状态', source: '日记 / 飞书 / 笔记 / 生活记录 / 彼方 的摘要，按数据存在与否出现。', adjustable: '在对应 App 里改' },
    { label: '点单 / 小程序快照', source: '麦当劳、瑞幸购物车与聊天点单状态，按是否打开出现。', adjustable: '在对应 App 里改' },
    { label: '协同文件柜 / MCP 工具 / SAR', source: '开启协同工作、自配 MCP 服务器或触发 SAR 时，由运行时追加。', adjustable: '在对应设置里改' },
];


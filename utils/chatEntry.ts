/**
 * 私聊入口意图：决定打开 ChatApp 时先看到「好友列表」还是直接进对话。
 *
 * 默认是「先看列表」——从桌面图标、dock、主题首页、快捷键进来，都应该先看到好友列表，
 * 再自己挑一位聊。只有明确带着对象进来时才跳过列表：点桌面「最近对话」角色卡、
 * 点某条通知、主动消息、神经链接里的「发消息」等，这些路径会显式调用
 * requestChatConversation()。
 *
 * 注意：意图是「一次性」的，ChatApp 挂载时取走即恢复默认，避免上一次的选择影响下一次进入。
 */
export type ChatEntryIntent = 'list' | 'conversation';

let pendingIntent: ChatEntryIntent = 'list';

/** 桌面图标 / dock / 主题首页进入，或明确想先看全部会话时调用（默认行为）。 */
export function requestChatList(): void {
    pendingIntent = 'list';
}

/** 带着明确对象进入某段对话时调用（桌面「最近对话」卡、通知、主动消息等）。 */
export function requestChatConversation(): void {
    pendingIntent = 'conversation';
}

/** ChatApp 挂载时取一次，取完就回到默认值，避免下一次进入被上一次的意图影响。 */
export function consumeChatEntryIntent(): ChatEntryIntent {
    const intent = pendingIntent;
    pendingIntent = 'list';
    return intent;
}

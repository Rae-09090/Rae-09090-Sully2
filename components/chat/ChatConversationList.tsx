import React, { useEffect, useState } from 'react';
import { CaretLeft } from '@phosphor-icons/react';
import type { CharacterProfile, Message } from '../../types';
import { DB } from '../../utils/db';
import { chatPreviewText, isChatPreviewMessage } from '../../utils/chatMessageVisibility';
import TokenImg from '../os/TokenImg';

export interface ChatConversationListProps {
    characters: CharacterProfile[];
    /** 上一次聊过的角色：列表里打个「最近」标记，不自动进入。 */
    activeCharacterId?: string;
    onOpen: (charId: string) => void;
    onClose: () => void;
    onOpenCharacterProfile?: (charId: string) => void;
}

interface PreviewRow {
    charId: string;
    text: string;
    timestamp: number;
}

const formatListTime = (ts: number): string => {
    if (!ts) return '';
    const date = new Date(ts);
    const now = new Date();
    const sameDay = date.toDateString() === now.toDateString();
    if (sameDay) return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) return '昨天';
    if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日`;
    return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
};

/**
 * 私聊入口先看到的好友列表（像微信的消息列表）。
 * 只读最近一条可见消息做摘要，不加载整段历史，点进去才由 ChatApp 自己读会话。
 */
const ChatConversationList: React.FC<ChatConversationListProps> = ({ characters, activeCharacterId, onOpen, onClose, onOpenCharacterProfile }) => {
    const [previews, setPreviews] = useState<Record<string, PreviewRow>>({});
    const [loading, setLoading] = useState(true);

    const charIdsKey = characters.map(char => char.id).join(',');
    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            const rows: Record<string, PreviewRow> = {};
            await Promise.all(characters.map(async char => {
                try {
                    const recent: Message[] = await DB.getRecentMessagesByCharId(char.id, 6);
                    const pick = [...recent].reverse().find(message => isChatPreviewMessage(message));
                    if (pick) rows[char.id] = { charId: char.id, text: chatPreviewText(pick), timestamp: pick.timestamp || 0 };
                } catch {
                    // 单个角色读失败不影响整张列表
                }
            }));
            if (!cancelled) { setPreviews(rows); setLoading(false); }
        };
        void load();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在角色集合变化时重读摘要，不跟着每次渲染跑
    }, [charIdsKey]);

    const ordered = [...characters].sort((a, b) => {
        const ta = previews[a.id]?.timestamp || 0;
        const tb = previews[b.id]?.timestamp || 0;
        if (ta !== tb) return tb - ta;
        return (a.name || '').localeCompare(b.name || '');
    });

    return <div className="flex flex-col h-full bg-[#f6f7f9] text-slate-800">
        {/* 与私聊/群聊一致：左上角 ← 返回桌面，标题紧跟其后，不再用右侧胶囊按钮 */}
        <header className="shrink-0 px-2 flex items-center gap-1 bg-white/95 backdrop-blur border-b border-slate-200" style={{ paddingTop: 'max(0.25rem, var(--safe-top))' }}>
            <button
                onClick={onClose}
                aria-label="返回桌面"
                className="h-10 w-10 shrink-0 grid place-items-center rounded-full text-slate-600 active:bg-slate-100"
            >
                <CaretLeft size={22} weight="bold" />
            </button>
            <div className="min-w-0 flex-1 py-2">
                <h1 className="text-[15px] font-semibold leading-tight truncate">消息</h1>
                <p className="text-[10px] leading-tight text-slate-400">{characters.length} 位好友</p>
            </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {characters.length === 0 && <div className="py-16 text-center text-xs text-slate-400">
                还没有好友。<br />去神经链接创建或导入角色后，就会出现在这里。
            </div>}

            {ordered.map(char => {
                const preview = previews[char.id];
                return <button
                    key={char.id}
                    onClick={() => onOpen(char.id)}
                    className="w-full bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex items-center gap-4 text-left active:scale-[0.98] transition-all hover:bg-violet-50/30"
                >
                    <span className="relative shrink-0">
                        <span className="block w-14 h-14 rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100">
                            {char.avatar
                                ? <TokenImg value={char.avatar} alt={char.name} className="w-full h-full object-cover" />
                                : <span className="w-full h-full grid place-items-center text-base text-slate-500">{(char.name || '?').slice(0, 1)}</span>}
                        </span>
                        {activeCharacterId === char.id && <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white" title="最近聊过" />}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                            <strong className="truncate text-sm text-slate-800">{char.name}</strong>
                            <span className="shrink-0 text-[10px] text-slate-400">{loading ? '' : formatListTime(preview?.timestamp || 0)}</span>
                        </span>
                        <span className="mt-1 block truncate text-[11px] text-slate-400">{preview?.text || '还没有聊过，点进去打个招呼'}</span>
                    </span>
                    {onOpenCharacterProfile && <span
                        role="button"
                        tabIndex={0}
                        onClick={event => { event.stopPropagation(); onOpenCharacterProfile(char.id); }}
                        onKeyDown={event => { if (event.key === 'Enter') { event.stopPropagation(); onOpenCharacterProfile(char.id); } }}
                        className="shrink-0 px-2 py-1 rounded-full border border-slate-200 text-[10px] text-slate-500"
                    >档案</span>}
                </button>;
            })}
        </div>
    </div>;
};

export default ChatConversationList;

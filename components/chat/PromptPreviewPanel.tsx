import React, { useCallback, useEffect, useState } from 'react';
import { useOS } from '../../context/OSContext';
import { ChatPrompts } from '../../utils/chatPrompts';
import { DB } from '../../utils/db';
import { primePromptBlockSamples } from '../../utils/promptDefaults';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import { handleLocalBack } from '../../utils/localBackHandlers';
import {
    getStoryTheaterPreview,
    subscribeStoryTheaterPreview,
    type StoryTheaterPreviewSnapshot,
} from '../../utils/storyTheaterPreview';

type PreviewTab = 'stable' | 'volatile' | 'all' | 'story';

const TABS: Array<{ id: PreviewTab; label: string }> = [
    { id: 'stable', label: '稳定段' },
    { id: 'volatile', label: '易变段' },
    { id: 'all', label: '全部' },
];

/**
 * 悬浮球里的小窗：看「这一刻真正会发给模型的系统提示词」。
 * 私聊走 ChatPrompts.buildSystemPromptParts；剧情模式则由 StoryTheaterSession
 * 把当前 compileStoryPreset 的结果登记进来，优先显示剧情预设，避免拿线上提示词冒充。
 */
const PromptPreviewPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
    const { characters, activeCharacterId: osActiveCharacterId, userProfile, groups } = useOS();
    const [charId, setCharId] = useState(() => osActiveCharacterId || characters[0]?.id || '');
    const [tab, setTab] = useState<PreviewTab>('stable');
    const [parts, setParts] = useState<{ stable: string; volatileState: string } | null>(null);
    const [story, setStory] = useState<StoryTheaterPreviewSnapshot | null>(() => getStoryTheaterPreview());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);

    useLocalBackHandler(() => { onClose(); return true; }, 1);

    useEffect(() => subscribeStoryTheaterPreview(() => setStory(getStoryTheaterPreview())), []);

    // 打开时默认跟随当前正在聊 / 正在约会的角色
    useEffect(() => {
        if (!charId && osActiveCharacterId) setCharId(osActiveCharacterId);
    }, [charId, osActiveCharacterId]);

    useEffect(() => {
        if (story) setTab('story');
        else setTab(current => current === 'story' ? 'stable' : current);
    }, [story?.entryId, story]);

    const build = useCallback(async () => {
        const char = characters.find(item => item.id === charId) || characters[0];
        if (!char) { setError('还没有角色，先在神经链接里创建一个角色'); return; }
        setBusy(true); setError('');
        try {
            await primePromptBlockSamples(char, userProfile, groups).catch(() => undefined);
            const [emojis, categories] = await Promise.all([
                DB.getEmojis().catch(() => []),
                DB.getEmojiCategories().catch(() => []),
            ]);
            const next = await ChatPrompts.buildSystemPromptParts(
                char, userProfile, groups, emojis, categories, [],
                undefined, undefined, null, false, undefined, undefined,
                { scene: 'chat.private' },
            );
            setParts({ stable: next.stable, volatileState: next.volatileState });
        } catch (err) {
            setError(`生成失败：${(err as Error).message}`);
        } finally {
            setBusy(false);
        }
    }, [characters, charId, userProfile, groups]);

    useEffect(() => {
        if (!story) void build();
    }, [build, story]);

    const storyText = story
        ? story.messages.map(message => `[${message.role}]\n${message.content}`).join('\n\n---\n\n')
        : '';
    const text = story
        ? storyText
        : !parts ? ''
            : tab === 'stable' ? parts.stable
                : tab === 'volatile' ? parts.volatileState
                    : [parts.stable, '--- 历史 ---', parts.volatileState].join('\n\n');
    const tabs = story ? [{ id: 'story' as const, label: '剧情预设' }] : TABS;

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
        } catch { setError('复制失败，可以长按选中文本手动复制'); }
    };

    return <div className="floating-settings-overlay">
        <div className="absolute inset-0 bg-black/35" onClick={() => handleLocalBack()} />
        <section role="dialog" aria-modal="true" aria-label="提示词预览"
            className="floating-settings-panel sully-system-ui" tabIndex={-1} onKeyDown={event => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); handleLocalBack(); }
            }}>
            <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 gap-2">
                <h1 className="text-sm font-semibold text-slate-700 whitespace-nowrap">提示词预览</h1>
                <div className="flex items-center gap-1.5 min-w-0">
                    {story
                        ? <span className="min-w-0 truncate text-[11px] text-slate-500" title={`${story.title} · ${story.presetName}`}>
                            {story.title} · {story.presetName}
                        </span>
                        : <select
                            value={charId}
                            onChange={event => setCharId(event.target.value)}
                            aria-label="选择角色"
                            className="h-8 min-w-0 max-w-[7.5rem] rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                        >
                            {characters.map(char => <option key={char.id} value={char.id}>{char.name}</option>)}
                        </select>}
                    <button type="button" onClick={() => void copy()} disabled={!text}
                        className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-600 disabled:opacity-40">
                        {copied ? '已复制' : '复制'}
                    </button>
                    <button type="button" onClick={() => handleLocalBack()} className="h-8 px-2 text-[11px] text-slate-600">关闭</button>
                </div>
            </header>
            <div className="flex items-center gap-1 px-3 py-2 bg-white border-b border-slate-100 overflow-x-auto">
                {tabs.map(item => <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`shrink-0 h-7 px-2.5 rounded-full text-[11px] font-bold ${tab === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'}`}
                >{item.label}</button>)}
            </div>
            <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50 p-3">
                {!story && busy && !parts && <p role="status" className="text-[11px] text-slate-400">正在组装…</p>}
                {error && <p role="alert" className="text-[11px] text-rose-500">{error}</p>}
                {story && !text && <p role="status" className="text-[11px] text-slate-400">剧情预设还没有可预览内容；进入剧情后会自动显示。</p>}
                {text && <>
                    <p className="mb-2 text-[10px] text-slate-400">
                        {story
                            ? `${text.length.toLocaleString()} 字 · ${story.messages.length} 条消息 · 当前剧情真正使用的预设`
                            : `${text.length.toLocaleString()} 字 · 顺序：${tab === 'all' ? '稳定段 → 历史 → 易变段（含收尾钢印）' : '这一段单独显示'}`}
                    </p>
                    <pre className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-5 text-slate-700">{text}</pre>
                </>}
            </div>
        </section>
    </div>;
};

export default PromptPreviewPanel;

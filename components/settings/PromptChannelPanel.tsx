import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useOS } from '../../context/OSContext';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { ChatPrompts } from '../../utils/chatPrompts';
import { DB } from '../../utils/db';
import { EXTRA_INJECTION_SECTIONS, primePromptBlockSamples } from '../../utils/promptDefaults';
import {
    PROMPT_ANCHORS,
    SYSTEM_SECTION_TOKENS,
    activatePromptPreset,
    addCustomPromptBlock,
    countPromptPresetEdits,
    createPromptPreset,
    deletePromptPreset,
    getActivePromptGeneration,
    getActivePromptPreset,
    getPresetItems,
    getPromptChannelState,
    getPromptChannelVersion,
    isPipelineOrderCustomized,
    movePromptItem,
    removeCustomPromptBlock,
    renamePromptPreset,
    resetActivePromptPreset,
    resetPipelineOrder,
    resetPromptItem,
    setActivePromptGeneration,
    setPromptItemContent,
    setPromptItemEnabled,
    setPromptItemLabel,
    setPromptItemPosition,
    setSectionTemplate,
    subscribePromptChannel,
    updateCustomPromptBlock,
    type PromptAnchor,
    type PromptItemPosition,
    type PromptRole,
} from '../../utils/promptChannel';
import {
    REGEX_CHANNELS,
    REGEX_SCOPES,
    REGEX_TIMINGS,
    createRegexRule,
    describeRegexRule,
    getRegexRules,
    getRegexRulesVersion,
    regexChannelLabel,
    setRegexRules,
    subscribeRegexRules,
    testRegexRule,
    type RegexChannel,
    type RegexRule,
    type RegexScope,
    type RegexTiming,
} from '../../utils/regexScripts';

const usePromptChannelVersion = () => useSyncExternalStore(subscribePromptChannel, getPromptChannelVersion, getPromptChannelVersion);
const useRegexVersion = () => useSyncExternalStore(subscribeRegexRules, getRegexRulesVersion, getRegexRulesVersion);

type Tab = 'online' | 'generation' | 'regex' | 'help';

const TABS: Array<{ id: Tab; label: string }> = [
    { id: 'online', label: '提示词条目' },
    { id: 'generation', label: '生成参数' },
    { id: 'regex', label: '正则替换' },
    { id: 'help', label: '说明' },
];

const field = 'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-5';
const label = 'text-[11px] font-bold text-slate-500';
const chip = 'px-2 py-1 rounded-full text-[10px] font-bold';
const primaryBtn = 'h-9 px-3 rounded-xl bg-slate-900 text-white text-[11px] font-bold disabled:opacity-40';
const ghostBtn = 'h-9 px-3 rounded-xl border border-slate-200 bg-white text-[11px] font-bold text-slate-600 disabled:opacity-40';
const miniBtn = 'h-6 px-2 rounded-md border border-slate-200 bg-white text-[10px] font-bold text-slate-500 disabled:opacity-30';

const KIND_META: Record<string, { label: string; className: string }> = {
    section: { label: '系统注入', className: 'bg-slate-100 text-slate-500' },
    block: { label: '内置片段', className: 'bg-sky-100 text-sky-700' },
    condition: { label: '条件段', className: 'bg-amber-100 text-amber-700' },
    custom: { label: '自定义', className: 'bg-emerald-100 text-emerald-700' },
    history: { label: '分隔条', className: 'bg-violet-100 text-violet-700' },
};

// 段内字段占位符：只在这一个段里有效，用来注入该段某一块运行时数据。
// 固定文案直接写在段模板里，用户想删就删；只有数据本身需要占位符。
const FIELD_PLACEHOLDER_HELP: Array<{ token: string; desc: string }> = [
    { token: '{{角色名}}', desc: '身份段：角色名字' },
    { token: '{{用户爱称}}', desc: '身份段：用户备注 / 爱称' },
    { token: '{{核心性格}}', desc: '身份段：核心性格与指令' },
    { token: '{{角色补充}}', desc: '身份段：其他补充信息' },
    { token: '{{内在认知列表}}', desc: '内在认知段：反思条目' },
    { token: '{{世界观内容}}', desc: '世界观段：设定正文' },
    { token: '{{用户名字}}', desc: '互动对象段：名字' },
    { token: '{{用户设定}}', desc: '互动对象段：设定 / 备注' },
    { token: '{{用户定位与节日}}', desc: '互动对象段：定位与节日提醒' },
    { token: '{{记忆库内容}}', desc: '记忆段：核心记忆与详细回忆' },
    { token: '{{时间信息}}', desc: '时间段：现在几点、对方那边几点' },
    { token: '{{召回内容}}', desc: '记忆宫殿召回段：本轮召回内容' },
    { token: '{{情绪状态}}', desc: '情绪段：当前情绪底色' },
    { token: '{{日程内容}}', desc: '日程段：今天要做的事' },
    { token: '{{世界书内容}}', desc: '世界书段：触发到的条目' },
    { token: '{{共同用户内容}}', desc: '共同用户段：群聊里的同一个用户' },
    { token: '{{私密档案内容}}', desc: '私密档案段：角色对你的私下印象' },
    { token: '{{门牌内容}}', desc: '门牌段：宫殿房间门牌' },
];

const PLACEHOLDER_HELP: Array<{ token: string; desc: string }> = [
    { token: '{{char}}', desc: '角色名' },
    { token: '{{user}}', desc: '你的名字' },
    { token: '{{group}}', desc: '群聊名（私聊为空）' },
    { token: '{{char.description}}', desc: '角色卡里的用户备注 / 爱称' },
    { token: '{{user.bio}}', desc: '你的设定 / 备注' },
    { token: '{{random::A::B}}', desc: '发送前随机抽一个' },
];

const PromptChannelPanel: React.FC = () => {
    const { characters, userProfile, groups } = useOS();
    const { requestConfirm, confirmDialog } = useConfirmDialog({ portal: true });
    const channelVersion = usePromptChannelVersion();
    useRegexVersion();
    const [tab, setTab] = useState<Tab>('online');

    // ── 预设 ──
    const state = getPromptChannelState();
    const activePreset = getActivePromptPreset();
    const items = getPresetItems(activePreset);
    const editCount = countPromptPresetEdits();
    const orderCustomized = isPipelineOrderCustomized();
    const generation = getActivePromptGeneration();
    const [presetName, setPresetName] = useState('');
    const [renaming, setRenaming] = useState(false);
    const [copiedToken, setCopiedToken] = useState('');

    // ── 条目展开（每一条就地编辑）──
    const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
    const [entriesCollapsed, setEntriesCollapsed] = useState(false);
    const [placeholdersCollapsed, setPlaceholdersCollapsed] = useState(false);

    const toggleExpanded = useCallback((key: string) => {
        setExpandedKeys(current => {
            const next = new Set(current);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });
    }, []);

    // ── 预览 ──
    const [preview, setPreview] = useState<{ stable: string; volatileState: string; chatCount: number } | null>(null);
    const [previewBusy, setPreviewBusy] = useState(false);
    const [previewError, setPreviewError] = useState('');
    const [previewCharId, setPreviewCharId] = useState(characters[0]?.id || '');

    // ── 自定义片段 ──
    const [customDraft, setCustomDraft] = useState<{
        name: string;
        anchor: PromptAnchor;
        position: PromptItemPosition;
        role: PromptRole;
        depth: number;
        content: string;
    }>({ name: '', anchor: 'system_top', position: 'pipeline', role: 'system', depth: 4, content: '' });

    // ── 正则 ──
    const rules = getRegexRules();
    const [regexGroupFilter, setRegexGroupFilter] = useState('__all__');
    const ruleGroups = useMemo(() => Array.from(new Set(rules.map(rule => (rule.group || '').trim()).filter(Boolean))), [rules]);
    const visibleRules = regexGroupFilter === '__all__'
        ? rules
        : rules.filter(rule => (rule.group || '').trim() === regexGroupFilter);
    const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
    const [ruleDraft, setRuleDraft] = useState<RegexRule | null>(null);
    const [testInput, setTestInput] = useState('');

    const buildPreview = useCallback(async () => {
        const char = characters.find(item => item.id === previewCharId) || characters[0];
        if (!char) { setPreviewError('还没有角色，先在神经链接里创建一个角色'); return; }
        setPreviewBusy(true); setPreviewError('');
        try {
            const [emojis, categories] = await Promise.all([DB.getEmojis().catch(() => []), DB.getEmojiCategories().catch(() => [])]);
            const parts = await ChatPrompts.buildSystemPromptParts(
                char, userProfile, groups, emojis, categories, [],
                undefined, undefined, null, false, undefined, undefined,
                { scene: 'chat.private' },
            );
            setPreview({
                stable: parts.stable,
                volatileState: parts.volatileState,
                chatCount: parts.chat?.length || 0,
            });
        } catch (error) {
            setPreviewError(`生成失败：${(error as Error).message}`);
        } finally {
            setPreviewBusy(false);
        }
    }, [characters, previewCharId, userProfile, groups]);

    // 进页面就把各内置片段的真实默认文本填进缓存，编辑框不会空着。
    useEffect(() => {
        const char = characters.find(item => item.id === previewCharId) || characters[0];
        if (!char) return;
        void primePromptBlockSamples(char, userProfile, groups).catch(() => undefined);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [previewCharId, characters.length]);

    // ── 正则编辑 ──
    const beginNewRule = () => {
        const draft = createRegexRule({ name: '新的正则规则', scope: ['ai'], timing: 'both' });
        setRuleDraft(draft);
        setEditingRuleId('__new__');
    };
    const beginEditRule = (rule: RegexRule) => { setRuleDraft({ ...rule }); setEditingRuleId(rule.id); };
    const saveRule = () => {
        if (!ruleDraft) return;
        const next = editingRuleId === '__new__'
            ? [...rules, ruleDraft]
            : rules.map(rule => (rule.id === ruleDraft.id ? ruleDraft : rule));
        setRegexRules(next);
        setEditingRuleId(null); setRuleDraft(null);
    };
    const removeRule = async (rule: RegexRule) => {
        const ok = await requestConfirm({ title: `删除正则「${rule.name}」？`, message: '删除后无法恢复。', confirmText: '删除', variant: 'danger' });
        if (ok) setRegexRules(rules.filter(item => item.id !== rule.id));
    };
    const toggleRule = (rule: RegexRule) => setRegexRules(rules.map(item => (item.id === rule.id ? { ...item, enabled: !item.enabled } : item)));

    const patchRule = (patch: Partial<RegexRule>) => setRuleDraft(current => (current ? { ...current, ...patch } : current));
    const toggleRuleScope = (scope: RegexScope) => setRuleDraft(current => {
        if (!current) return current;
        const has = current.scope.includes(scope);
        const scopeList = has ? current.scope.filter(item => item !== scope) : [...current.scope, scope];
        return { ...current, scope: scopeList.length ? scopeList : current.scope };
    });

    const testResult = useMemo(() => {
        if (!ruleDraft || !testInput.trim()) return null;
        return testRegexRule(ruleDraft, testInput, { charName: characters[0]?.name, userName: userProfile?.name });
    }, [ruleDraft, testInput, characters, userProfile]);

    const copyToken = (token: string) => {
        try {
            void navigator.clipboard?.writeText(token);
            setCopiedToken(token);
            window.setTimeout(() => setCopiedToken(''), 1200);
        } catch {
            setCopiedToken('');
        }
    };

    const presetOptions = state.presets;

    return <div className="space-y-4">
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
            {TABS.map(item => <button key={item.id} onClick={() => setTab(item.id)} className={`flex-1 py-2 rounded-lg text-[11px] font-bold ${tab === item.id ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}>{item.label}</button>)}
        </div>

        {tab === 'online' && <>
            <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <div className="text-xs font-bold">提示词预设</div>
                        <div className="mt-1 text-[10px] leading-4 text-slate-400">内置预设可以直接改，不需要先复制。当前预设已改动 {editCount} 处；条目从上到下就是模型读到的顺序。</div>
                    </div>
                    <span className={`${chip} shrink-0 ${activePreset.builtIn ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>{activePreset.builtIn ? '内置' : '自定义'}</span>
                </div>
                <select aria-label="选择提示词预设" value={activePreset.id} onChange={event => activatePromptPreset(event.target.value)} className={field}>
                    {presetOptions.map(preset => <option key={preset.id} value={preset.id}>{preset.name}{preset.builtIn ? '（内置）' : ''}</option>)}
                </select>
                <div className="flex flex-wrap gap-2">
                    <input aria-label="新预设名称" value={presetName} onChange={event => setPresetName(event.target.value)} placeholder="新预设名称" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs" />
                    <button className={ghostBtn} disabled={!presetName.trim()} onClick={() => { createPromptPreset(presetName); setPresetName(''); }}>另存为新预设</button>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button className={ghostBtn} onClick={() => setRenaming(true)}>重命名</button>
                    <button className={ghostBtn} onClick={async () => {
                        const ok = await requestConfirm({ title: '恢复当前预设出厂状态？', message: '会清掉这套预设里的所有条目改动、顺序和生成参数。', confirmText: '恢复出厂', variant: 'danger' });
                        if (ok) resetActivePromptPreset();
                    }}>恢复出厂</button>
                    <button className={ghostBtn} disabled={activePreset.builtIn} onClick={async () => {
                        const ok = await requestConfirm({ title: `删除预设「${activePreset.name}」？`, message: '删除后无法恢复。内置预设不能删除。', confirmText: '删除', variant: 'danger' });
                        if (ok) deletePromptPreset(activePreset.id);
                    }}>删除预设</button>
                </div>
                {renaming && <div className="flex gap-2">
                    <input aria-label="预设新名称" defaultValue={activePreset.name} onChange={event => setPresetName(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs" />
                    <button className={primaryBtn} onClick={() => { if (presetName.trim()) renamePromptPreset(activePreset.id, presetName); setRenaming(false); setPresetName(''); }}>保存</button>
                    <button className={ghostBtn} onClick={() => { setRenaming(false); setPresetName(''); }}>取消</button>
                </div>}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold">全部条目（从上到下 = 发送顺序）</div>
                    <button className={miniBtn} onClick={() => setEntriesCollapsed(value => !value)}>{entriesCollapsed ? '展开' : '收起'}</button>
                </div>
                {!entriesCollapsed && <>
                <p className="text-[10px] leading-4 text-slate-400">
                    每一条都能改名、排序、停用、改正文。系统注入条目里，固定标题/标签/说明可以直接改删，
                    <code>{'{{角色名}}'}</code> 这类段内占位符只代表运行时数据；<strong className="text-slate-600">条件段</strong>就是原来那一大块行为规范，按功能拆开；
                    <strong className="text-slate-600">分隔条</strong>以下的内容会放到历史消息之后（时间 / 召回 / 情绪 / 日程）。
                </p>
                <ol className="space-y-2">
                    {items.map((item, index) => {
                        const meta = KIND_META[item.kind] || KIND_META.block;
                        const open = expandedKeys.has(item.id);
                        const isHistory = item.kind === 'history';
                        const isSection = item.kind === 'section';
                        const isCustom = item.kind === 'custom';
                        return <li key={item.id} className={isHistory ? 'rounded-xl border border-violet-100 bg-violet-50/50 p-2' : 'border-t border-slate-100 pt-2'}>
                            <div className="flex items-start gap-2">
                                <span className="mt-0.5 shrink-0 text-[9px] font-bold text-slate-300">{String(index + 1).padStart(2, '0')}</span>
                                <button type="button" onClick={() => !isHistory && toggleExpanded(item.id)} className="min-w-0 flex-1 text-left">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <strong className="text-[11px]">{item.label}</strong>
                                        <span className={`${chip} ${meta.className}`}>{meta.label}</span>
                                        {item.customized && <span className={`${chip} bg-violet-100 text-violet-700`}>已改</span>}
                                        {!item.enabled && <span className={`${chip} bg-slate-100 text-slate-400`}>停用</span>}
                                        {item.token && <code className="rounded bg-slate-100 px-1 py-0.5 text-[9px] text-slate-500">{item.token}</code>}
                                        {!isHistory && <span className="text-[9px] text-slate-400">{open ? '收起' : '改 / 看内容'}</span>}
                                    </div>
                                    <p className="mt-1 text-[10px] leading-4 text-slate-500">{isHistory ? '从这里开始的内容会注入到历史消息之后；拖到别的位置会改变注入点。' : item.hint}</p>
                                </button>
                                <div className="flex shrink-0 flex-col items-end gap-1">
                                    <div className="flex gap-1">
                                        <button className={miniBtn} disabled={index === 0} onClick={() => movePromptItem(item.id, -1)} aria-label={`上移 ${item.label}`}>↑</button>
                                        <button className={miniBtn} disabled={index === items.length - 1} onClick={() => movePromptItem(item.id, 1)} aria-label={`下移 ${item.label}`}>↓</button>
                                    </div>
                                    {!isHistory && <button className={miniBtn} onClick={() => setPromptItemEnabled(item.id, !item.enabled)}>{item.enabled ? '停用' : '启用'}</button>}
                                </div>
                            </div>
                            {open && !isHistory && <div className="mt-2 space-y-3 rounded-xl bg-slate-50 p-2">
                                <div>
                                    <span className="text-[10px] font-bold text-slate-500">显示名称</span>
                                    <input
                                        key={`${activePreset.id}:label:${item.id}`}
                                        aria-label={`${item.label} 显示名称`}
                                        defaultValue={item.label}
                                        onBlur={event => { const value = event.target.value.trim(); if (value && value !== item.label) setPromptItemLabel(item.id, value); }}
                                        className={field + ' bg-white'}
                                    />
                                </div>
                                {isSection && <div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-bold text-slate-500">这一条的内容（固定文案直接改，数据用段内占位符）</span>
                                        {item.customized && <button className={miniBtn} onClick={() => resetPromptItem(item.id)}>恢复默认</button>}
                                    </div>
                                    <textarea
                                        key={`${activePreset.id}:content:${item.id}`}
                                        aria-label={`${item.label} 内容`}
                                        defaultValue={item.content}
                                        onBlur={event => setSectionTemplate(item.id.slice('ctx:'.length), event.target.value)}
                                        rows={8}
                                        className={field + ' font-mono leading-5'}
                                    />
                                    <p className="mt-1 text-[10px] leading-4 text-slate-400">
                                        标题、标签、说明这些固定文案都可以直接改或删；运行时数据用段内占位符（如 {'{{角色名}}'}、{'{{记忆库内容}}'}）插进来。删掉某个占位符 = 这一段不要那项数据；也可以把整段写成自己的 XML 结构。
                                    </p>
                                </div>}
                                {!isSection && <div>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-bold text-slate-500">正文</span>
                                        {item.customized && <button className={miniBtn} onClick={() => resetPromptItem(item.id)}>恢复默认</button>}
                                    </div>
                                    <textarea
                                        key={`${activePreset.id}:content:${item.id}`}
                                        aria-label={`${item.label} 正文`}
                                        defaultValue={item.content}
                                        onBlur={event => {
                                            const text = event.target.value;
                                            if (text === item.content) return;
                                            if (!text.trim()) resetPromptItem(item.id);
                                            else setPromptItemContent(item.id, text);
                                        }}
                                        rows={item.kind === 'condition' ? 10 : 6}
                                        className={field + ' font-mono leading-5'}
                                        placeholder={item.kind === 'condition' ? '先点上面的「生成预览」，这里会填入这段默认行为规范；清空 = 恢复默认' : '改完点一下别处自动保存；清空 = 恢复默认'}
                                    />
                                </div>}
                                {(isCustom || item.kind === 'block') && <div className="grid grid-cols-2 gap-2">
                                    <label className="block">
                                        <span className={label}>注入位置</span>
                                        <select
                                            value={item.position}
                                            onChange={event => setPromptItemPosition(item.id, { position: event.target.value as PromptItemPosition })}
                                            className={field + ' bg-white'}
                                        >
                                            <option value="pipeline">按顺序拼进系统提示词</option>
                                            <option value="chat">插进聊天历史（按深度）</option>
                                        </select>
                                    </label>
                                    {item.position === 'chat' && <>
                                        <label className="block">
                                            <span className={label}>角色</span>
                                            <select value={item.role} onChange={event => setPromptItemPosition(item.id, { role: event.target.value as PromptRole })} className={field + ' bg-white'}>
                                                <option value="system">system</option>
                                                <option value="user">user</option>
                                                <option value="assistant">assistant</option>
                                            </select>
                                        </label>
                                        <label className="block">
                                            <span className={label}>深度（0 = 最新）</span>
                                            <input type="number" min={0} value={item.depth} onChange={event => setPromptItemPosition(item.id, { depth: Math.max(0, Number(event.target.value) || 0) })} className={field + ' bg-white'} />
                                        </label>
                                    </>}
                                </div>}
                                {isCustom && item.custom && <div className="flex justify-end">
                                    <button className={ghostBtn} onClick={async () => {
                                        const ok = await requestConfirm({ title: `删除片段「${item.custom?.name || item.label}」？`, message: '删除后无法恢复。', confirmText: '删除', variant: 'danger' });
                                        if (ok) removeCustomPromptBlock(item.custom!.id);
                                    }}>删除这个片段</button>
                                </div>}
                            </div>}
                        </li>;
                    })}
                </ol>
                <details className="rounded-xl border border-slate-100 bg-slate-50/60 p-2">
                    <summary className="cursor-pointer text-[10px] font-bold text-slate-500">还有哪些东西会进系统提示词（不在这张顺序表里）</summary>
                    <ul className="mt-2 space-y-1.5">
                        {EXTRA_INJECTION_SECTIONS.map(item => <li key={item.label} className="text-[10px] leading-4">
                            <strong className="text-slate-600">{item.label}</strong>
                            <span className="text-slate-400"> · {item.source}</span>
                            {item.adjustable && <span className="text-violet-500"> · {item.adjustable}</span>}
                        </li>)}
                    </ul>
                </details>
                </>}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold">占位符</div>
                    <button className={miniBtn} onClick={() => setPlaceholdersCollapsed(value => !value)}>{placeholdersCollapsed ? '展开' : '收起'}</button>
                </div>
                {!placeholdersCollapsed && <>
                <div className="text-[10px] leading-4 text-slate-400">
                    字段宏可以重复写（角色名、你的名字、设定）；整段注入的令牌全局只该出现一次，重复会让同一段内容发两遍。点一下复制，粘到任意条目的正文里。
                </div>
                <details className="rounded-xl border border-slate-100 bg-slate-50/60 p-2">
                    <summary className="cursor-pointer text-[10px] font-bold text-slate-500">字段宏（可重复写在任意条目里）</summary>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                        {PLACEHOLDER_HELP.map(item => <button key={item.token} onClick={() => copyToken(item.token)} className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-1.5 text-left">
                            <code className="block truncate text-[10px] text-slate-700">{item.token}</code>
                            <span className="text-[9px] text-slate-400">{copiedToken === item.token ? '已复制' : item.desc}</span>
                        </button>)}
                    </div>
                </details>
                <details className="rounded-xl border border-slate-100 bg-slate-50/60 p-2">
                    <summary className="cursor-pointer text-[10px] font-bold text-slate-500">段内字段占位符（只替代数据，固定文案直接写在段里）</summary>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                        {FIELD_PLACEHOLDER_HELP.map(item => <button key={item.token} onClick={() => copyToken(item.token)} className="rounded-lg border border-slate-100 bg-slate-50 px-2 py-1.5 text-left">
                            <code className="block truncate text-[10px] text-slate-700">{item.token}</code>
                            <span className="text-[9px] text-slate-400">{copiedToken === item.token ? '已复制' : item.desc}</span>
                        </button>)}
                    </div>
                </details>
                <details className="rounded-xl border border-slate-100 bg-slate-50/60 p-2">
                    <summary className="cursor-pointer text-[10px] font-bold text-slate-500">全部系统注入令牌（每个只用一次）</summary>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                        {Object.entries(SYSTEM_SECTION_TOKENS).map(([id, name]) => <button key={id} onClick={() => copyToken(`{{${name}}}`)} className="rounded-lg border border-slate-100 bg-white px-2 py-1 text-left">
                            <code className="block truncate text-[10px] text-slate-700">{`{{${name}}}`}</code>
                            <span className="text-[9px] text-slate-400">{copiedToken === `{{${name}}}` ? '已复制' : id}</span>
                        </button>)}
                    </div>
                </details>
                </>}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
                <div className="text-xs font-bold">添加自定义片段</div>
                <div className="text-[10px] leading-4 text-slate-400">自己写的提示词。添加后会出现在上面的顺序表里，可以再拖到任意位置；「插入位置」只决定刚添加时落在哪一头。</div>
                <div className="space-y-2 rounded-xl bg-slate-50 p-2">
                    <div className="flex gap-2">
                        <input aria-label="自定义片段名称" value={customDraft.name} onChange={event => setCustomDraft(current => ({ ...current, name: event.target.value }))} placeholder="片段名称，如：叙述口吻" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs" />
                        <select aria-label="插入位置" value={customDraft.anchor} onChange={event => setCustomDraft(current => ({ ...current, anchor: event.target.value as PromptAnchor }))} className="w-36 shrink-0 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs">
                            {PROMPT_ANCHORS.map(anchor => <option key={anchor.id} value={anchor.id}>{anchor.label}</option>)}
                        </select>
                    </div>
                    <div className="flex gap-2">
                        <select aria-label="注入方式" value={customDraft.position} onChange={event => setCustomDraft(current => ({ ...current, position: event.target.value as PromptItemPosition }))} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs">
                            <option value="pipeline">拼进系统提示词</option>
                            <option value="chat">插进聊天历史</option>
                        </select>
                        {customDraft.position === 'chat' && <>
                            <select aria-label="注入角色" value={customDraft.role} onChange={event => setCustomDraft(current => ({ ...current, role: event.target.value as PromptRole }))} className="w-28 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs">
                                <option value="system">system</option>
                                <option value="user">user</option>
                                <option value="assistant">assistant</option>
                            </select>
                            <input aria-label="注入深度" type="number" min={0} value={customDraft.depth} onChange={event => setCustomDraft(current => ({ ...current, depth: Math.max(0, Number(event.target.value) || 0) }))} className="w-20 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs" />
                        </>}
                    </div>
                    <textarea aria-label="自定义片段内容" value={customDraft.content} onChange={event => setCustomDraft(current => ({ ...current, content: event.target.value }))} rows={4} placeholder="内容，可以用 {{char}}、{{user}}、{{random::A::B}}" className={field + ' font-mono'} />
                    <button className={primaryBtn} disabled={!customDraft.content.trim()} onClick={() => {
                        addCustomPromptBlock({
                            name: customDraft.name.trim() || '自定义片段',
                            anchor: customDraft.anchor,
                            enabled: true,
                            position: customDraft.position,
                            role: customDraft.role,
                            depth: customDraft.depth,
                            content: customDraft.content,
                        });
                        setCustomDraft({ name: '', anchor: 'system_top', position: 'pipeline', role: 'system', depth: 4, content: '' });
                    }}>添加片段</button>
                </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
                <div className="text-xs font-bold">看一遍实际会发出去的提示词</div>
                <div className="text-[10px] leading-4 text-slate-400">用下面这个角色真实构建一次。条件段填的是运行时按开关拼出来的文本；如果某段空白，点这里生成一次就会填上默认内容。</div>
                <div className="flex gap-2">
                    <select aria-label="预览角色" value={previewCharId || characters[0]?.id || ''} onChange={event => setPreviewCharId(event.target.value)} className={field + ' min-w-0 flex-1'}>
                        {characters.map(char => <option key={char.id} value={char.id}>{char.name}</option>)}
                    </select>
                    <button className={primaryBtn} disabled={previewBusy || characters.length === 0} onClick={() => void buildPreview()}>{previewBusy ? '生成中' : '生成预览'}</button>
                </div>
                {previewError && <p className="text-[10px] text-rose-500">{previewError}</p>}
                {preview && <div className="space-y-2">
                    <details className="rounded-xl bg-slate-50 p-3">
                        <summary className="cursor-pointer text-[11px] font-bold text-slate-600">① 稳定段：人设 / 世界书 / 记忆 / 行为规范（{preview.stable.length.toLocaleString()} 字）</summary>
                        <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-5 text-slate-600">{preview.stable}</pre>
                    </details>
                    <details className="rounded-xl bg-slate-50 p-3">
                        <summary className="cursor-pointer text-[11px] font-bold text-slate-600">② 易变段：历史之后的状态 / 模式切回 / 收尾钢印（{preview.volatileState.length.toLocaleString()} 字）</summary>
                        <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-5 text-slate-600">{preview.volatileState || '（这一次没有易变段内容）'}</pre>
                    </details>
                    <p className="text-[10px] leading-4 text-slate-400">模型实际读到的顺序：① → 历史消息（另有 {preview.chatCount} 条自定义注入按深度插在里面）→ ②。收尾钢印、模式切回、双语 / 思维链都在顺序表里，位置由你排。</p>
                </div>}
            </section>
        </>}

        {tab === 'generation' && <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-4">
            <div>
                <div className="text-xs font-bold">生成参数</div>
                <div className="mt-1 text-[10px] leading-4 text-slate-400">
                    这里是显式覆盖层：开关打开后，本预设的参数会盖过角色 / App 的 API 槽位；关着就完全按原来的 API 配置走。
                    思考链开启时不会发 temperature（沿用现有规则），只覆盖输出上限。
                </div>
            </div>
            <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-[11px] font-bold text-slate-700">启用本预设的生成参数</span>
                <input type="checkbox" checked={generation.enabled} onChange={event => setActivePromptGeneration({ enabled: event.target.checked })} />
            </label>
            <div className={generation.enabled ? 'space-y-4' : 'space-y-4 opacity-50'}>
                <label className="block">
                    <div className="flex items-center justify-between"><span className={label}>温度 temperature</span><span className="text-[11px] font-bold text-slate-700">{generation.temperature.toFixed(2)}</span></div>
                    <input aria-label="温度" type="range" min={0} max={2} step={0.05} disabled={!generation.enabled} value={generation.temperature} onChange={event => setActivePromptGeneration({ temperature: Number(event.target.value) })} className="mt-1 w-full" />
                    <p className="mt-1 text-[10px] text-slate-400">越低越稳，越高越发散。思考链开启时这一项不生效。</p>
                </label>
                <label className="block">
                    <div className="flex items-center justify-between"><span className={label}>输出上限 max_tokens</span><span className="text-[11px] font-bold text-slate-700">{generation.maxTokens.toLocaleString()}</span></div>
                    <input aria-label="输出上限" type="range" min={256} max={32000} step={256} disabled={!generation.enabled} value={generation.maxTokens} onChange={event => setActivePromptGeneration({ maxTokens: Number(event.target.value) })} className="mt-1 w-full" />
                    <p className="mt-1 text-[10px] text-slate-400">只影响本轮回复的长度上限，不会改模型的上下文窗口。</p>
                </label>
                <label className="block">
                    <div className="flex items-center justify-between"><span className={label}>top_p（部分模型支持）</span><span className="text-[11px] font-bold text-slate-700">{generation.topP.toFixed(2)}</span></div>
                    <input aria-label="top_p" type="range" min={0} max={1} step={0.05} disabled={!generation.enabled} value={generation.topP} onChange={event => setActivePromptGeneration({ topP: Number(event.target.value) })} className="mt-1 w-full" />
                    <p className="mt-1 text-[10px] leading-4 text-slate-400">作为 top_p 发给模型；不认识这个字段的中转 / 模型可能忽略，属于正常现象。</p>
                </label>
            </div>
            <div className="rounded-xl bg-amber-50 p-2 text-[10px] leading-4 text-amber-700">
                优先级：本预设（开关打开时）&gt; 角色 / App 独立 API &gt; 全局 API。识图、情绪评估等副 API 不受这里影响。
            </div>
        </section>}

        {tab === 'regex' && <>
            <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <div className="text-xs font-bold">正则替换</div>
                        <div className="mt-1 text-[10px] leading-4 text-slate-400">共 {rules.length} 条规则，{rules.filter(rule => rule.enabled).length} 条启用。规则按列表顺序执行。</div>
                    </div>
                    <button className={primaryBtn} onClick={beginNewRule}>新增规则</button>
                </div>

                {ruleGroups.length > 0 && <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => setRegexGroupFilter('__all__')} className={`px-2.5 py-1 rounded-full border text-[10px] font-bold ${regexGroupFilter === '__all__' ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-500'}`}>全部（{rules.length}）</button>
                    {ruleGroups.map(group => <button key={group} onClick={() => setRegexGroupFilter(group)} className={`px-2.5 py-1 rounded-full border text-[10px] font-bold ${regexGroupFilter === group ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-500'}`}>{group}（{rules.filter(rule => (rule.group || '').trim() === group).length}）</button>)}
                </div>}

                {rules.length === 0 && <p className="text-[10px] text-slate-400">还没有规则。可以试试：查找 `\([^)]*\)`、替换为空，作用是「显示时」把括号动作去掉。</p>}

                {visibleRules.map(rule => <div key={rule.id} className="border-t border-slate-100 pt-2">
                    <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <span className={`${chip} ${rule.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>{rule.enabled ? '启用' : '停用'}</span>
                                <span className={`${chip} bg-violet-50 text-violet-600`}>{regexChannelLabel(rule.channel)}</span>
                                {rule.group && <span className={`${chip} bg-slate-100 text-slate-500`}>{rule.group}</span>}
                                <strong className="truncate text-[11px]">{rule.name}</strong>
                            </div>
                            <p className="mt-1 text-[10px] text-slate-400">{describeRegexRule(rule)}</p>
                            <p className="mt-1 truncate font-mono text-[10px] text-slate-500">{rule.findRegex} → {rule.replaceString || '（空）'}</p>
                        </div>
                        <div className="flex shrink-0 flex-col gap-1">
                            <button className={ghostBtn} onClick={() => toggleRule(rule)}>{rule.enabled ? '停用' : '启用'}</button>
                            <button className={ghostBtn} onClick={() => beginEditRule(rule)}>编辑</button>
                            <button className={ghostBtn} onClick={() => void removeRule(rule)}>删除</button>
                        </div>
                    </div>
                </div>)}
            </section>

            {ruleDraft && editingRuleId && <section className="rounded-2xl border border-violet-200 bg-white p-3 space-y-3">
                <div className="flex items-center justify-between">
                    <div className="text-xs font-bold">{editingRuleId === '__new__' ? '新增规则' : '编辑规则'}</div>
                    <div className="flex gap-2">
                        <button className={ghostBtn} onClick={() => { setEditingRuleId(null); setRuleDraft(null); }}>取消</button>
                        <button className={primaryBtn} disabled={!ruleDraft.findRegex.trim()} onClick={saveRule}>保存规则</button>
                    </div>
                </div>
                <label className="block"><span className={label}>名称</span><input value={ruleDraft.name} onChange={event => patchRule({ name: event.target.value })} className={field} /></label>
                <div className="grid grid-cols-2 gap-2">
                    <label className="block"><span className={label}>分组（可留空）</span><input value={ruleDraft.group || ''} onChange={event => patchRule({ group: event.target.value })} placeholder="如：格式清理" className={field} /></label>
                    <label className="block"><span className={label}>生效于</span>
                        <select value={ruleDraft.channel || 'global'} onChange={event => patchRule({ channel: event.target.value as RegexChannel })} className={field}>
                            {REGEX_CHANNELS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                        </select>
                        <p className="mt-1 text-[10px] leading-4 text-slate-400">{REGEX_CHANNELS.find(item => item.id === (ruleDraft.channel || 'global'))?.hint}</p>
                    </label>
                </div>
                <div>
                    <span className={label}>作用范围（可多选）</span>
                    <div className="mt-1 flex flex-wrap gap-2">
                        {REGEX_SCOPES.map(scope => <button key={scope.id} onClick={() => toggleRuleScope(scope.id)} className={`px-3 py-1.5 rounded-full border text-[11px] font-bold ${ruleDraft.scope.includes(scope.id) ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>{scope.label}</button>)}
                    </div>
                    <p className="mt-1 text-[10px] leading-4 text-slate-400">{REGEX_SCOPES.filter(scope => ruleDraft.scope.includes(scope.id)).map(scope => scope.hint).join(' · ')}</p>
                </div>
                <label className="block"><span className={label}>执行时机</span>
                    <select value={ruleDraft.timing} onChange={event => patchRule({ timing: event.target.value as RegexTiming })} className={field}>
                        {REGEX_TIMINGS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                    </select>
                    <p className="mt-1 text-[10px] leading-4 text-slate-400">{REGEX_TIMINGS.find(item => item.id === ruleDraft.timing)?.hint}</p>
                </label>
                <label className="block"><span className={label}>查找正则</span><input value={ruleDraft.findRegex} onChange={event => patchRule({ findRegex: event.target.value })} placeholder="/\([^)]*\)/g 或 \([^)]*\)" className={field + ' font-mono'} /></label>
                <label className="block"><span className={label}>替换为</span><input value={ruleDraft.replaceString} onChange={event => patchRule({ replaceString: event.target.value })} placeholder="支持 {{match}}、$1、$<命名分组>、{{char}}、{{user}}" className={field + ' font-mono'} /></label>
                <div className="grid grid-cols-2 gap-2">
                    <label className="block"><span className={label}>最小深度（-1 不限）</span><input type="number" value={ruleDraft.minDepth ?? -1} onChange={event => patchRule({ minDepth: Number(event.target.value) })} className={field} /></label>
                    <label className="block"><span className={label}>最大深度（-1 不限）</span><input type="number" value={ruleDraft.maxDepth ?? -1} onChange={event => patchRule({ maxDepth: Number(event.target.value) })} className={field} /></label>
                </div>
                <p className="text-[10px] leading-4 text-slate-400">深度 = 这条消息距最后一条的条数，0 是最新一条；世界书不看深度。</p>
                <div className="grid grid-cols-2 gap-2">
                    <label className="block"><span className={label}>findRegex 里的宏</span>
                        <select value={ruleDraft.substituteRegex ?? 0} onChange={event => patchRule({ substituteRegex: Number(event.target.value) as 0 | 1 | 2 })} className={field}>
                            <option value={0}>不替换</option>
                            <option value={1}>替换（原样）</option>
                            <option value={2}>替换并转义</option>
                        </select>
                    </label>
                    <label className="flex items-end gap-2 pb-2 text-[11px] text-slate-600">
                        <input type="checkbox" checked={ruleDraft.runOnEdit === true} onChange={event => patchRule({ runOnEdit: event.target.checked })} />
                        手动编辑消息时也执行
                    </label>
                </div>
                <label className="block"><span className={label}>要删除的字面量（每行一个，插入捕获组前先删掉）</span>
                    <textarea value={(ruleDraft.trimStrings || []).join('\n')} onChange={event => patchRule({ trimStrings: event.target.value.split('\n').map(item => item.trim()).filter(Boolean) })} rows={3} className={field + ' font-mono'} />
                </label>
                <div className="rounded-xl bg-slate-50 p-2">
                    <div className="text-[11px] font-bold text-slate-600">测试</div>
                    <textarea aria-label="正则测试输入" value={testInput} onChange={event => setTestInput(event.target.value)} rows={3} placeholder="贴一段文本试试" className={field + ' font-mono'} />
                    {testResult && <div className="mt-2 space-y-1">
                        {testResult.error && <p className="text-[10px] text-rose-500">{testResult.error}</p>}
                        <p className="text-[10px] text-slate-400">命中 {testResult.matchCount} 处</p>
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-2 text-[10px] leading-5 text-slate-700">{testResult.output}</pre>
                    </div>}
                </div>
            </section>}
        </>}

        {tab === 'help' && <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-3 text-[11px] leading-6 text-slate-600">
            <div>
                <strong className="text-xs">条目怎么排</strong>
                <p className="mt-1 text-[10px] leading-5 text-slate-500">
                    从上到下就是模型读到的顺序。<strong>系统注入</strong>的标题、标签、说明等固定文案直接写在条目正文里，可以改可以删；运行时数据用段内占位符插进来。
                    <strong>条件段</strong>是行为规范按功能拆开的小块，关掉哪段就不发哪段；<strong>分隔条</strong>以下的内容会放在历史消息之后，天然更靠近模型开口的位置。
                    旧版的模式切回、双语 / 思维链和收尾钢印也都在这个表里，不再有表外入口。
                </p>
            </div>
            <div>
                <strong className="text-xs">占位符</strong>
                <p className="mt-1 text-[10px] leading-5 text-slate-500">
                    <code>{'{{char}}'}</code>、<code>{'{{user}}'}</code>、<code>{'{{group}}'}</code>、<code>{'{{char.description}}'}</code>、<code>{'{{user.bio}}'}</code> 是字段宏，写几次都行；
                    段内字段占位符（如 <code>{'{{角色名}}'}</code>、<code>{'{{记忆库内容}}'}</code>）只在所属段生效，用来替代那一项数据；
                    每段还有一个整段令牌（如 <code>{'{{角色身份}}'}</code>、<code>{'{{记忆库}}'}</code>），是兼容旧预设的兜底，默认模板已经不再只用它。
                </p>
            </div>
            <div>
                <strong className="text-xs">随机宏</strong>
                <p className="mt-1 text-[10px] leading-5 text-slate-500">
                    <code>{'{{random::2::1}}'}</code> 会在发请求前抽一个值（这里只会是 2 或 1）；多个候选就继续用 <code>::</code> 分隔。<code>{'{{random:A,B,C}}'}</code> 用逗号、竖线或换行分隔也行，<code>{'{{random}}'}</code> 给 1–100 的整数。
                    宏在提示词、预设、世界书、历史消息里都能写，抽签在本地完成，所以模型永远看不到宏本身。
                </p>
            </div>
            <div>
                <strong className="text-xs">正则的五个时机</strong>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[10px] leading-5 text-slate-500">
                    {REGEX_TIMINGS.map(item => <li key={item.id}><strong>{item.label}</strong>：{item.hint}</li>)}
                </ul>
            </div>
            <div>
                <strong className="text-xs">参数替换</strong>
                <p className="mt-1 text-[10px] leading-5 text-slate-500">替换文本里写 <code>{'{{match}}'}</code> 表示整个匹配，<code>$1</code>…<code>$9</code> 是捕获组，<code>{'$<名字>'}</code> 是命名分组；<code>{'{{char}}'}</code>、<code>{'{{user}}'}</code> 会换成当前角色与你自己的名字。</p>
            </div>
            <div>
                <strong className="text-xs">深度</strong>
                <p className="mt-1 text-[10px] leading-5 text-slate-500">0 = 最新一条消息，1 = 倒数第二条…填 -1 表示不限。用来只改最近几条，或不碰很早的历史。</p>
            </div>
        </section>}

        {confirmDialog}
    </div>;
};

export default PromptChannelPanel;

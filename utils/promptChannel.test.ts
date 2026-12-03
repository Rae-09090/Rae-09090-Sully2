import { describe, it, expect, beforeEach } from 'vitest';
import {
    DEFAULT_PROMPT_ORDER,
    HISTORY_ITEM_ID,
    SYSTEM_SECTION_TOKENS,
    activatePromptPreset,
    addCustomPromptBlock,
    assemblePromptPreset,
    chatPromptBlock,
    createPromptPreset,
    deletePromptPreset,
    getActivePromptGeneration,
    getActivePromptPreset,
    getLastPromptBlockDefault,
    getPresetItems,
    getPromptChannelState,
    movePromptItem,
    replaceRoleMacros,
    resetActivePromptPreset,
    setActivePromptGeneration,
    setPromptChannelState,
    setPromptItemContent,
    setPromptItemEnabled,
    setPromptItemLabel,
    setSectionTemplate,
    sectionToken,
} from './promptChannel';

const reset = () => {
    resetActivePromptPreset();
    activatePromptPreset('preset_online_builtin');
};

const assemble = (overrides: Partial<Parameters<typeof assemblePromptPreset>[0]> = {}) => assemblePromptPreset({
    sectionTexts: { identity: 'IDENTITY', memory_bank: 'MEMORY', time: 'TIME' },
    sectionFields: {
        identity: { name: '阿澈', nickname: '小满', instruction: '冷静', extra: '爱喝冰水' },
        memory_bank: { content: '记忆内容' },
        time: { content: '晚上十点' },
    },
    blockTexts: {
        'block:app_state': 'APP_STATE',
        'block:volatile_header': 'VOLATILE_HEADER',
        'block:collaboration': '',
        'block:voice': '',
        'block:bubble_rules': 'BUBBLE_RULES',
        'block:recency_tail': 'RECENCY',
    },
    conditionTexts: { top: 'APP_RULES_TOP', emoji: 'APP_RULES_EMOJI' },
    vars: { charName: '阿澈', userName: '小满', charDescription: '冷淡', userBio: '学生' },
    ...overrides,
});

describe('提示词预设 v3', () => {
    beforeEach(() => reset());

    it('默认顺序保留原内容，并把旧片段 / 收尾钢印放进同一条顺序表', () => {
        const order = getActivePromptPreset().order;
        expect(order).toEqual(DEFAULT_PROMPT_ORDER);
        expect(order[0]).toBe('ctx:worldbook_before');
        expect(order.indexOf('ctx:identity')).toBeLessThan(order.indexOf('cond:top'));
        expect(order.indexOf('cond:xhs')).toBeLessThan(order.indexOf(HISTORY_ITEM_ID));
        expect(order.indexOf(HISTORY_ITEM_ID)).toBeLessThan(order.indexOf('ctx:time'));
        expect(order.indexOf('block:bubble_rules')).toBeLessThan(order.indexOf('cond:emoji'));
        expect(order.indexOf('block:recency_tail')).toBe(order.length - 1);
    });

    it('稳定段与易变段以历史条为界，段内字段占位符填入对应数据', () => {
        const result = assemble();
        expect(result.stable).toContain('阿澈');
        expect(result.stable).toContain('小满');
        expect(result.stable).toContain('冷静');
        expect(result.stable).toContain('记忆内容');
        expect(result.stable).toContain('APP_RULES_TOP');
        expect(result.stable).not.toContain('晚上十点');
        expect(result.volatile).toContain('晚上十点');
        expect(result.volatile).toContain('VOLATILE_HEADER');
        expect(result.stable.indexOf('阿澈')).toBeLessThan(result.stable.indexOf('APP_RULES_TOP'));
    });

    it('固定文案直接出现在默认模板里，可以整段改写或删掉字段', () => {
        const identity = getPresetItems().find(item => item.id === 'ctx:identity');
        expect(identity?.content).toContain('你的身份');
        expect(identity?.content).toContain('{{角色名}}');

        // 删掉「用户爱称」和「备注说明」：这两项数据不再输出，但标题和名字仍在。
        setSectionTemplate('identity', '<char_info>\n名字：{{角色名}}\n核心性格：{{核心性格}}\n</char_info>');
        const result = assemble();
        expect(result.stable).toContain('<char_info>');
        expect(result.stable).toContain('名字：阿澈');
        expect(result.stable).not.toContain('小满');
        expect(result.stable).not.toContain('用户备注/爱称');
    });

    it('静态条目（配置标记 / 表达底线 / 语音 / 协同 / 实时状态开场白）直接显示正文', () => {
        const items = getPresetItems();
        const header = items.find(item => item.id === 'ctx:header')?.content || '';
        const antiFiller = items.find(item => item.id === 'ctx:anti_filler')?.content || '';
        const voice = items.find(item => item.id === 'block:voice')?.content || '';
        const collaboration = items.find(item => item.id === 'block:collaboration')?.content || '';
        const volatileHeader = items.find(item => item.id === 'block:volatile_header')?.content || '';
        expect(header.length).toBeGreaterThan(0);
        expect(antiFiller.length).toBeGreaterThan(0);
        expect(voice.length).toBeGreaterThan(0);
        expect(collaboration.length).toBeGreaterThan(0);
        expect(volatileHeader.length).toBeGreaterThan(0);
        // 不应再是一整段 {{content}} 或整段令牌。
        expect(header).not.toBe('{{content}}');
        expect(antiFiller).not.toContain('{{content}}');
        expect(voice).not.toBe('{{语音能力}}');
    });

    it('字段宏可重复，系统段令牌在模板里换成真实内容', () => {
        setPromptItemContent('cond:top', '{{char}} 对 {{user}}：{{char.description}} / {{user.bio}}');
        setSectionTemplate('identity', '【身份】{{角色身份}}');
        const result = assemble();
        expect(result.stable).toContain('阿澈 对 小满：冷淡 / 学生');
        expect(result.stable).toContain('【身份】IDENTITY');
        expect(SYSTEM_SECTION_TOKENS.identity).toBe('角色身份');
        expect(sectionToken('identity')).toBe('{{角色身份}}');
    });

    it('条目可改显示名、可停用、可上下移动', () => {
        setPromptItemLabel('cond:top', '我的开场规矩');
        expect(getPresetItems().find(item => item.id === 'cond:top')?.label).toBe('我的开场规矩');

        setPromptItemEnabled('cond:top', false);
        expect(assemble().stable).not.toContain('APP_RULES_TOP');

        const before = getActivePromptPreset().order;
        const index = before.indexOf('ctx:memory_bank');
        movePromptItem('ctx:memory_bank', -1);
        const after = getActivePromptPreset().order;
        expect(after.indexOf('ctx:memory_bank')).toBe(index - 1);
    });

    it('旧片段 block 覆盖会真正参与拼装（不再只是 UI 里的影子设置）', () => {
        setPromptItemContent('block:bubble_rules', 'ONLY ONE LINE');
        const result = assemble();
        expect(result.stable).toContain('ONLY ONE LINE');
        expect(result.stable).not.toContain('BUBBLE_RULES');
        setPromptItemEnabled('block:bubble_rules', false);
        expect(assemble().stable).not.toContain('ONLY ONE LINE');
    });

    it('自定义片段可留在提示词里，也可作为聊天注入带 role / depth', () => {
        const custom = addCustomPromptBlock({
            name: '插入旁白',
            content: '（旁白）',
            position: 'chat',
            role: 'assistant',
            depth: 2,
        });
        const result = assemble();
        expect(result.chat).toEqual([{ role: 'assistant', content: '（旁白）', depth: 2 }]);
        expect(result.stable).not.toContain('（旁白）');
        expect(custom.id).toBeTruthy();
    });

    it('生成参数默认关闭，开启后可单独覆盖采样值', () => {
        expect(getActivePromptGeneration()).toMatchObject({ enabled: false, temperature: 0.85, maxTokens: 8000, topP: 0.95 });
        setActivePromptGeneration({ enabled: true, temperature: 1.2 });
        expect(getActivePromptGeneration()).toMatchObject({ enabled: true, temperature: 1.2, maxTokens: 8000, topP: 0.95 });
    });

    it('旧 v1 预设迁移：顺序展开成条件段，整块行为规范覆盖不丢', () => {
        setPromptChannelState({
            version: 1,
            activePresetId: 'legacy',
            presets: [{
                id: 'legacy',
                name: '旧预设',
                blocks: { 'chat.app_rules': { enabled: true, content: 'LEGACY RULES' } },
                custom: [],
            }],
        });
        const preset = getActivePromptPreset();
        expect(preset.id).toBe('legacy');
        expect(preset.order).toContain('cond:top');
        expect(preset.conditions.top?.content).toBe('LEGACY RULES');
        expect(assemble().stable).toContain('LEGACY RULES');
    });

    it('另存预设互不影响，内置预设不可删除', () => {
        setPromptItemContent('cond:top', 'ONLY BUILTIN');
        const copy = createPromptPreset('副本');
        setPromptItemContent('cond:top', 'ONLY COPY');
        expect(copy.id).not.toBe(getActivePromptPreset().id);
        expect(getActivePromptPreset().id).toBe(copy.id);
        expect(getPromptChannelState().presets.find(item => item.id === 'preset_online_builtin')?.conditions.top?.content).toBe('ONLY BUILTIN');
        expect(() => deletePromptPreset('preset_online_builtin')).not.toThrow();
        expect(getPromptChannelState().presets.some(item => item.id === 'preset_online_builtin')).toBe(true);
    });

    it('chatPromptBlock 仍兼容旧调用：覆盖优先，未覆盖返回默认并记录默认值', () => {
        expect(chatPromptBlock('chat.voice', 'DEFAULT VOICE')).toBe('DEFAULT VOICE');
        expect(getLastPromptBlockDefault('chat.voice')).toBe('DEFAULT VOICE');
        setPromptItemContent('block:voice', 'OVERRIDE VOICE');
        expect(chatPromptBlock('chat.voice', 'DEFAULT VOICE')).toBe('OVERRIDE VOICE');
    });

    it('角色宏兼容旧写法', () => {
        expect(replaceRoleMacros('{{char}}/{{user}}/{{group}}', { charName: 'A', userName: 'B', groupName: 'C' }))
            .toBe('A/B/C');
    });
});

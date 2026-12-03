import { describe, it, expect } from 'vitest';
import {
    createRegexRule,
    applyRegexRules,
    testRegexRule,
    parseRegexLiteral,
    describeRegexRule,
    normalizeRegexRules,
} from './regexScripts';

const ctx = (patch: Partial<Parameters<typeof applyRegexRules>[1]> = {}) => ({
    phase: 'send' as const,
    scope: 'ai' as const,
    depth: 0,
    charName: '绫',
    userName: '我',
    ...patch,
});

describe('正则替换系统', () => {
    it('捕获组、命名分组与 {{match}} 参数替换', () => {
        const group = createRegexRule({ findRegex: '\\[(\\w+)\\]', replaceString: '<$1>', scope: ['ai'], timing: 'both' });
        expect(applyRegexRules('[lol]', ctx({ rules: [group] }))).toBe('<lol>');

        const named = createRegexRule({ findRegex: 'hi (?<n>\\w+)', replaceString: 'hello $<n>!', scope: ['ai'], timing: 'both' });
        expect(applyRegexRules('hi bob', ctx({ rules: [named] }))).toBe('hello bob!');

        const matchMacro = createRegexRule({ findRegex: '\\d+', replaceString: '({{match}})', scope: ['ai'], timing: 'both' });
        expect(applyRegexRules('x 42 y', ctx({ rules: [matchMacro] }))).toBe('x (42) y');
    });

    it('trimStrings 会先从捕获内容里删干净', () => {
        const rule = createRegexRule({ findRegex: '\\[(\\w+)\\]', replaceString: '<$1>', trimStrings: ['zzz'], scope: ['ai'], timing: 'both' });
        expect(applyRegexRules('[aazzza]', ctx({ rules: [rule] }))).toBe('<aaa>');
    });

    it('substituteRegex 在 findRegex 里替换宏并按需转义', () => {
        const raw = createRegexRule({ findRegex: '{{char}}', replaceString: 'X', substituteRegex: 1, scope: ['ai'], timing: 'both' });
        expect(applyRegexRules('绫', ctx({ rules: [raw] }))).toBe('X');
        const escaped = createRegexRule({ findRegex: '{{char}}', replaceString: 'Y', substituteRegex: 2, scope: ['ai'], timing: 'both' });
        expect(applyRegexRules('绫', ctx({ rules: [escaped] }))).toBe('Y');
    });

    it('作用范围各管各的', () => {
        const rule = createRegexRule({ findRegex: '\\d{3,}', replaceString: '***', scope: ['ai'], timing: 'both' });
        expect(applyRegexRules('卡号 123456', ctx({ rules: [rule] }))).toBe('卡号 ***');
        expect(applyRegexRules('卡号 123456', ctx({ scope: 'user', rules: [rule] }))).toBe('卡号 123456');
        expect(applyRegexRules('卡号 123456', ctx({ scope: 'worldbook', rules: [rule] }))).toBe('卡号 123456');
    });

    it('执行时机：显示时不影响发送，发送时不影响记录', () => {
        const displayOnly = createRegexRule({ findRegex: 'foo', replaceString: 'bar', scope: ['ai'], timing: 'display' });
        expect(applyRegexRules('foo', ctx({ phase: 'display', rules: [displayOnly] }))).toBe('bar');
        expect(applyRegexRules('foo', ctx({ phase: 'send', rules: [displayOnly] }))).toBe('foo');

        const sendOnly = createRegexRule({ findRegex: 'foo', replaceString: 'bar', scope: ['ai'], timing: 'send' });
        expect(applyRegexRules('foo', ctx({ phase: 'send', rules: [sendOnly] }))).toBe('bar');
        expect(applyRegexRules('foo', ctx({ phase: 'display', rules: [sendOnly] }))).toBe('foo');
    });

    it('接收并改写：新消息只在接收时改，发送时只补改历史', () => {
        const rule = createRegexRule({ findRegex: 'foo', replaceString: 'bar', scope: ['ai'], timing: 'receive_rewrite' });
        expect(applyRegexRules('foo', ctx({ phase: 'receive', rules: [rule] }))).toBe('bar');
        expect(applyRegexRules('foo', ctx({ phase: 'send', depth: 0, rules: [rule] }))).toBe('foo');
        expect(applyRegexRules('foo', ctx({ phase: 'send', depth: 1, rules: [rule] }))).toBe('bar');
    });

    it('深度筛选：世界书不看深度', () => {
        const rule = createRegexRule({ findRegex: 'x', replaceString: 'y', scope: ['ai'], timing: 'both', minDepth: 3, maxDepth: 5 });
        expect(applyRegexRules('x', ctx({ depth: 4, rules: [rule] }))).toBe('y');
        expect(applyRegexRules('x', ctx({ depth: 9, rules: [rule] }))).toBe('x');

        const bookRule = { ...rule, scope: ['worldbook' as const] };
        expect(applyRegexRules('x', ctx({ scope: 'worldbook', depth: 99, rules: [bookRule] }))).toBe('y');
    });

    it('坏正则不炸整段文本', () => {
        const broken = createRegexRule({ findRegex: '/(/', replaceString: 'x', scope: ['ai'], timing: 'both' });
        expect(applyRegexRules('原文', ctx({ rules: [broken] }))).toBe('原文');
        expect(testRegexRule(broken, '原文').error).toContain('正则语法错误');
    });

    it('支持 /pattern/flags 写法，不带斜杠默认 g', () => {
        expect(parseRegexLiteral('/abc/gi').regex?.flags).toBe('gi');
        expect(parseRegexLiteral('abc').regex?.flags).toBe('g');
        expect(parseRegexLiteral('/(/g').error).toBeTruthy();
    });

    it('测试面板与线上引擎同一条路', () => {
        const rule = createRegexRule({ findRegex: '\\[(\\w+)\\]', replaceString: '<$1>', scope: ['ai'], timing: 'both' });
        const result = testRegexRule(rule, '[lol] [x]');
        expect(result.matchCount).toBe(2);
        expect(result.output).toBe('<lol> <x>');
    });

    it('规则归一化：缺字段补默认值，范围至少一个', () => {
        const rules = normalizeRegexRules([{ id: 'a', name: 'n', findRegex: 'x', replaceString: '' }]);
        expect(rules[0].scope).toEqual(['ai']);
        expect(rules[0].timing).toBe('both');
        expect(rules[0].minDepth).toBe(-1);
        expect(describeRegexRule(rules[0])).toContain('AI');
    });
});

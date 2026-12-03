import { describe, it, expect } from 'vitest';
import { expandRandomMacros, hasRandomMacro } from './macros';

const seq = (values: number[]) => {
    let index = 0;
    return () => values[index++ % values.length];
};

describe('随机宏 {{random}}', () => {
    it('按 :: 抽一个候选，不是原样发给模型', () => {
        expect(expandRandomMacros('{{random::2::1}}', { random: () => 0 })).toBe('2');
        expect(expandRandomMacros('{{random::2::1}}', { random: () => 0.99 })).toBe('1');
        expect(expandRandomMacros('A{{random::a::b::c}}B', { random: () => 1 / 3 })).toBe('AbB');
    });

    it('兼容逗号 / 竖线 / 换行分隔', () => {
        expect(expandRandomMacros('{{random:甲,乙,丙}}', { random: () => 0.5 })).toBe('乙');
        expect(expandRandomMacros('{{random:甲|乙}}', { random: () => 0 })).toBe('甲');
        expect(expandRandomMacros('{{random:甲\n乙}}', { random: () => 0.9 })).toBe('乙');
    });

    it('裸 {{random}} 给 1–100 的整数', () => {
        expect(expandRandomMacros('{{random}}', { random: () => 0 })).toBe('1');
        expect(expandRandomMacros('{{random}}', { random: () => 0.999 })).toBe('100');
    });

    it('不认识的宏原样保留，交给下游管线', () => {
        expect(expandRandomMacros('{{char}} 和 {{user}}', { random: () => 0 })).toBe('{{char}} 和 {{user}}');
        expect(expandRandomMacros('{{randomX}}', { random: () => 0 })).toBe('{{randomX}}');
    });

    it('嵌套宏由内向外展开', () => {
        expect(expandRandomMacros('{{random::{{random::a::a}}::z}}', { random: () => 0 })).toBe('a');
    });

    it('空候选展开为空串，绝不把字面量发给模型', () => {
        expect(expandRandomMacros('{{random::}}')).toBe('');
    });

    it('没有宏时返回同一个字符串引用（热路径零开销）', () => {
        const text = '普通文本，没有宏';
        expect(expandRandomMacros(text)).toBe(text);
        expect(hasRandomMacro(text)).toBe(false);
        expect(hasRandomMacro('{{random::1::2}}')).toBe(true);
    });

    it('同一段文本里的多个宏各自抽签', () => {
        const random = seq([0, 0.99]);
        expect(expandRandomMacros('{{random::A::B}}-{{random::X::Y}}', { random })).toBe('A-Y');
    });
});

import type { StoryApiMessage } from './storyTheater';

/**
 * 悬浮球预览用：剧情模式当前真正会发给模型的提示词。
 *
 * 它不替代 `compileStoryPreset`，只是把会话里已经拼好的结果暂存下来。
 * 这样预览看到的是剧情预设（含角色/用户身份/场景/世界书连接位），
 * 而不是私聊那条 `buildSystemPromptParts`。
 */
export interface StoryTheaterPreviewSnapshot {
    entryId: string;
    title: string;
    presetName: string;
    messages: StoryApiMessage[];
    updatedAt: number;
}

let current: StoryTheaterPreviewSnapshot | null = null;
const listeners = new Set<() => void>();

const notify = () => {
    for (const listener of listeners) listener();
};

export function getStoryTheaterPreview(): StoryTheaterPreviewSnapshot | null {
    return current;
}

export function setStoryTheaterPreview(snapshot: StoryTheaterPreviewSnapshot | null): void {
    current = snapshot;
    notify();
}

export function clearStoryTheaterPreview(entryId?: string): void {
    if (!current) return;
    if (entryId && current.entryId !== entryId) return;
    current = null;
    notify();
}

export function subscribeStoryTheaterPreview(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

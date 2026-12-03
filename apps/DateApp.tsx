import React from 'react';
import StoryTheater from '../components/date/story/StoryTheater';
import { useOS } from '../context/OSContext';

/**
 * 见面 App：只保留剧情模式。
 * 陪伴玩法已移除，这里不再保留选人、开场、约会会话等分支。
 */
const DateApp: React.FC = () => {
    const { closeApp } = useOS();

    return (
        <StoryTheater
            onSwitchCompanion={() => {}}
            onClose={closeApp}
        />
    );
};

export default DateApp;

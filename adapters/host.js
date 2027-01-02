import { historyStore } from './history-store.js';

// This is the only boundary with SillyTavern. Never select a character to load it.
async function legacyNames() {
    const module = await import(new URL('scripts/world-info.js', document.baseURI).href);
    return module.world_names;
}

export function host(getContext, fallback = legacyNames) {
    const find = (avatar) => getContext().characters.find((c) => c?.avatar === avatar);
    const reader = {
        cards() {
            const { characters, characterId } = getContext();
            return characters
                .filter((c) => c?.avatar)
                .map((c) => ({
                    id: c.avatar,
                    name: c.name,
                    added: c.date_added,
                    lastChat: c.date_last_chat,
                    label: c.name + ' · ' + c.avatar,
                    current: c === characters[characterId],
                }));
        },
        async card(avatar) {
            const context = getContext();
            const index = context.characters.findIndex((c) => c?.avatar === avatar);
            if (index < 0) throw Error('角色已移除');
            if (context.characters[index].shallow) await context.unshallowCharacter(index);
            const card = find(avatar);
            if (!card || card.shallow || !card.data) throw Error('无法读取完整角色卡');
            return structuredClone(card.data);
        },
        async names() {
            const ctx = getContext();
            const names = await (ctx.getWorldInfoNames ? ctx.getWorldInfoNames() : fallback());
            if (!Array.isArray(names) || !names.every((n) => typeof n === 'string'))
                throw Error('书目不可用');
            return [...new Set(names)];
        },
        async book(name) {
            if (!(await reader.names()).includes(name)) throw Error('书目已变化');
            const book = await getContext().loadWorldInfo(name);
            if (!book?.entries) throw Error('读取失败');
            return structuredClone(book);
        },
    };
    async function fresh(path, body, signal) {
        const response = await fetch('/api/' + path, {
            method: 'POST',
            headers: getContext().getRequestHeaders(),
            cache: 'no-store',
            signal,
            body: JSON.stringify(body),
        });
        if (!response.ok) throw Error('无法核对来源');
        return response.json();
    }
    const revisionReader = {
        async card(avatar, signal) {
            const json = await fresh('characters/get', { avatar_url: avatar }, signal);
            if (!json?.data || json.avatar !== avatar) throw Error('角色来源不一致');
            return json.data;
        },
        async book(name, signal) {
            const json = await fresh('worldinfo/get', { name }, signal);
            if (!json?.entries) throw Error('书目不可用');
            return json;
        },
    };
    return {
        reader,
        revisionReader,
        historyStorage: historyStore(getContext().accountStorage),
        accountStorage: getContext().accountStorage,
        specialists: {
            load: () => getContext().extensionSettings.cardInspectorSpecialists,
            save(value) {
                const ctx = getContext();
                ctx.extensionSettings.cardInspectorSpecialists = structuredClone(value);
                ctx.saveSettingsDebounced();
            },
        },
        settings: {
            load: () => getContext().extensionSettings.cardInspector,
            save(value) {
                const ctx = getContext();
                ctx.extensionSettings.cardInspector = structuredClone(value);
                ctx.saveSettingsDebounced();
            },
        },
    };
}

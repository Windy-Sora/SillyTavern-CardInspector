const key = 'cardInspector.import.receipts.v1';
export function importHost(context, request = fetch) {
    async function post(path, body, missing = false) {
        const headers = new Headers(context().getRequestHeaders());
        if (body instanceof FormData) headers.delete('Content-Type');
        else {
            headers.set('Content-Type', 'application/json');
            body = JSON.stringify(body);
        }
        const response = await request('/api/' + path, {
            method: 'POST',
            headers,
            body,
            cache: 'no-store',
            signal: AbortSignal.timeout(45000),
        });
        if (missing && response.status === 404) return null;
        if (!response.ok) throw Error('宿主请求失败，状态码 ' + response.status);
        return response.json();
    }
    async function read({ kind, name }) {
        if (kind === 'book') return post('worldinfo/get', { name });
        const card = await post('characters/get', { avatar_url: name }, true);
        if (card === null) return null;
        if (!card?.data || card.avatar !== name) throw Error('角色回读不一致');
        return card.data;
    }
    function recent() {
        try {
            const rows = JSON.parse(sessionStorage.getItem(key) || '[]');
            return Array.isArray(rows) ? rows : [];
        } catch {
            return [];
        }
    }
    return {
        token: () =>
            [...crypto.getRandomValues(new Uint8Array(12))]
                .map((v) => v.toString(16).padStart(2, '0'))
                .join(''),
        convert: (book) => {
            const ctx = context();
            if (typeof ctx.convertCharacterBook !== 'function') throw Error('当前酒馆缺少内嵌书转换接口');
            return ctx.convertCharacterBook(book);
        },
        async exists(job) {
            if (job.kind === 'card') return (await read(job)) !== null;
            const files = await post('worldinfo/list', {});
            if (!Array.isArray(files) || files.some((f) => typeof f.file_id !== 'string'))
                throw Error('无法查验世界书名称');
            return files.some((f) => f.file_id.toLowerCase() === job.name.toLowerCase());
        },
        read,
        async writeBook(name, data) {
            if (!/^CI-[a-f0-9]{24}-[1-9]\d*$/.test(name)) throw Error('无效副本名称');
            const response = await post('worldinfo/edit', { name, data });
            if (!response?.ok) throw Error('世界书创建结果未知');
        },
        async writeCard(file) {
            const form = new FormData();
            form.set('file_type', 'json');
            form.set('avatar', new Blob([JSON.stringify(file)], { type: 'application/json' }), 'copy.json');
            const result = await post('characters/import', form);
            if (!result?.file_name) throw Error('角色创建结果未知');
            return result.file_name + '.png';
        },
        recent,
        record(rows) {
            const other = recent().filter((group) => group.at?.(-1)?.name !== rows.at(-1).name);
            sessionStorage.setItem(key, JSON.stringify([rows, ...other].slice(0, 8)));
        },
    };
}

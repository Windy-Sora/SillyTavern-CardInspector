import { endpoint, transport } from './providers.js';

// SillyTavern groups all compatible providers under CUSTOM. Labels are editable
// and cannot establish ownership. Persist only IDs and normalized destinations.
function destination(source, url) {
    return JSON.stringify([source, endpoint(url)]);
}

export function keyScopes(saved = [], items = []) {
    const scopes = new Map(saved);
    for (const { source, url, keyId } of items) {
        if (transport(source) !== 'custom' || keyId === 'none') continue;
        const target = destination(source, url);
        // Never resolve a legacy conflict by order or by deleting one profile.
        scopes.set(keyId, scopes.has(keyId) && scopes.get(keyId) !== target ? null : target);
    }
    return scopes;
}

export function scopedKeys(keys, scopes, source, url) {
    let target;
    try {
        target = destination(source, url);
    } catch {
        return [];
    }
    return keys
        .filter((k) => k.id && (!scopes.has(k.id) || scopes.get(k.id) === target))
        .map((k) => ({ ...k, unbound: !scopes.has(k.id) }));
}

export function requireScope(scopes, source, { keyId, url }, allowBinding = false) {
    if (transport(source) !== 'custom' || keyId === 'none') return;
    if (!scopes.has(keyId)) {
        if (allowBinding) return;
        throw Error('请先保存连接并确认密钥归属。');
    }
    if (scopes.get(keyId) !== destination(source, url))
        throw Error('密钥绑定冲突，请为该供应商和地址重新添加密钥。');
}

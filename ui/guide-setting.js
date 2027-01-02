import { button, el } from './dom.js';
import { tr } from './locale.js';

// UI-only preference, independent of presets, exports and model request identity.
export function guidePreference(storage) {
    const key = 'card-inspector.guides.v1';
    let on = false;
    try {
        on = storage()?.getItem(key) === '1';
    } catch {
        /* Blocked browser storage. */
    }
    return {
        enabled: () => on,
        set(value) {
            on = value === true;
            try {
                storage()?.setItem(key, on ? '1' : '0');
            } catch {
                /* Keep the session choice. */
            }
        },
    };
}
export const guides = guidePreference(() => globalThis.localStorage);
export function guideSwitch(update) {
    const control = button(
        '',
        () => {
            guides.set(!guides.enabled());
            reflect();
            update();
        },
        'ci-guide-toggle',
    );
    control.setAttribute('role', 'switch');
    control.append(el('span'), document.createTextNode(tr('标签与组合说明')));
    function reflect() {
        control.setAttribute('aria-checked', String(guides.enabled()));
    }
    reflect();
    return control;
}

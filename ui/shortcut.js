import { button } from './dom.js';
import { tr } from './locale.js';

// Sibling of the character editor action, never a listener on chat selection.
export function installShortcut(open) {
    const anchor = document.querySelector('#advanced_div');
    if (!anchor || document.getElementById('ci-character-open')) return;
    const entry = button('', open, 'menu_button fa-solid fa-shield-halved');
    entry.id = 'ci-character-open';
    entry.title = tr('检查当前角色卡');
    entry.setAttribute('aria-label', entry.title);
    anchor.after(entry);
}

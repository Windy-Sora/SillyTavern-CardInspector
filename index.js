import { installShortcut } from './ui/shortcut.js';
import { checkpointStore } from './adapters/checkpoint-store.js';
import { deepSessions } from './app/deep-session.js';
import { tr } from './ui/locale.js';
import { modelHost } from './adapters/model.js';
import { host } from './adapters/host.js';
import { openPanel } from './ui/panel.js';
import { download } from './adapters/export.js';
import { importHost } from './adapters/import-host.js';

const mount = document.querySelector('#extensions_settings2, #extensions_settings');
if (mount && !document.getElementById('card-inspector-open')) {
    const entry = document.createElement('button');
    entry.id = 'card-inspector-open';
    entry.type = 'button';
    entry.className = 'menu_button menu_button_icon';
    entry.textContent = tr('角色卡避雷 · CardInspector');
    let sessions;
    async function launch(initialAvatar) {
        const existing = document.querySelector('dialog.ci-main');
        if (existing) {
            existing.restoreInspector?.();
            return;
        }
        if (entry.disabled) return;
        const context = () => SillyTavern.getContext();
        entry.disabled = true;
        try {
            if (!sessions) {
                let store;
                try {
                    store = checkpointStore(context().accountStorage);
                } catch {
                    store = null;
                }
                sessions = deepSessions(store);
            }
            await sessions.ready;
        } finally {
            entry.disabled = false;
        }
        if (initialAvatar && !context().characters.some((c) => c?.avatar === initialAvatar)) return;
        openPanel({
            initialAvatar,
            ...host(context),
            sessions,
            models: modelHost(context),
            download,
            importer: importHost(context),
        });
    }
    entry.onclick = () => launch();
    installShortcut(() => {
        const avatar = document.querySelector('#avatar_url_pole')?.value;
        if (avatar) launch(avatar);
        else globalThis.toastr?.info(tr('请先保存角色卡'));
    });
    mount.append(entry);
}

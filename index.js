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
    entry.onclick = async () => {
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
        openPanel({
            ...host(context),
            sessions,
            models: modelHost(context),
            download,
            importer: importHost(context),
        });
    };
    mount.append(entry);
}

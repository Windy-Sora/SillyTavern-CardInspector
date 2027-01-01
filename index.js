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
    entry.onclick = () => {
        const context = () => SillyTavern.getContext();
        openPanel({
            ...host(context),
            models: modelHost(context),
            download,
            importer: importHost(context),
        });
    };
    mount.append(entry);
}

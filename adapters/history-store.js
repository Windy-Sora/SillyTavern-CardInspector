// The host persists a random account namespace only. All reports stay in this browser.
const dbName = 'CardInspector.history';
export function historyStore(accountStorage) {
    let account;
    try {
        if (!globalThis.indexedDB || !crypto.subtle || !accountStorage) return null;
        const key = dbName + '.account';
        account = accountStorage.getItem(key);
        if (!account) {
            account = crypto.randomUUID();
            accountStorage.setItem(key, account);
            if (accountStorage.getItem(key) !== account) return null;
        }
        if (typeof account !== 'string' || !account) return null;
    } catch {
        return null;
    }
    // Mutate the latest value inside a single transaction, including across tabs.
    return (change) =>
        new Promise((resolve, reject) => {
            let db,
                tx,
                finished = false,
                output;
            const timer = setTimeout(() => {
                try {
                    tx?.abort();
                } catch {
                    /* Already closed. */
                }
                finish(false);
            }, 4000);
            function finish(ok) {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                db?.close();
                if (ok) resolve(output);
                else reject(Error('History unavailable'));
            }
            const open = indexedDB.open(dbName, 1);
            open.onupgradeneeded = () => open.result.createObjectStore('accounts');
            open.onerror = open.onblocked = () => finish(false);
            open.onsuccess = () => {
                db = open.result;
                if (finished) {
                    db.close();
                    return;
                }
                try {
                    tx = db.transaction('accounts', 'readwrite');
                    tx.oncomplete = () => finish(true);
                    tx.onabort = tx.onerror = () => finish(false);
                    const store = tx.objectStore('accounts');
                    const read = store.get(account);
                    read.onsuccess = () => {
                        try {
                            const rows = read.result;
                            output = change(Array.isArray(rows) ? rows : []);
                            if (!output.length) {
                                if (rows !== undefined) store.delete(account);
                            } else if (output.length !== rows?.length || output.some((r, i) => r !== rows[i]))
                                store.put(output, account);
                        } catch {
                            tx.abort();
                        }
                    };
                } catch {
                    finish(false);
                }
            };
        });
}

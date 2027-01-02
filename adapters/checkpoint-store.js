// Only a random namespace is stored in account settings. The checkpoint
// stays in this browser. Each transaction resolves after commit, not put().
const name = 'CardInspector.deep';
function transact(account, change) {
    return new Promise((resolve, reject) => {
        const open = indexedDB.open(name, 1);
        let expired = false;
        function unavailable() {
            expired = true;
            reject(Error('Storage unavailable'));
        }
        const timeout = setTimeout(unavailable, 3500);
        open.onupgradeneeded = () => open.result.createObjectStore('jobs');
        open.onerror = open.onblocked = () => {
            clearTimeout(timeout);
            unavailable();
        };
        open.onsuccess = () => {
            clearTimeout(timeout);
            const db = open.result;
            if (expired) {
                db.close();
                return;
            }
            try {
                const tx = db.transaction('jobs', change ? 'readwrite' : 'readonly');
                const store = tx.objectStore('jobs');
                const read = store.get(account);
                let value;
                read.onsuccess = () => {
                    value = read.result;
                    if (!change) return;
                    if (value?.checksum !== change.expected) {
                        tx.abort();
                        return;
                    }
                    if (change.record) store.put(change.record, account);
                    else store.delete(account);
                };
                tx.oncomplete = () => resolve(value);
                tx.onabort = () => reject(tx.error ?? Error('Checkpoint changed'));
            } catch (e) {
                reject(e);
            } finally {
                db.close();
            }
        };
    });
}

export function checkpointStore(accountStorage) {
    if (!globalThis.indexedDB || !globalThis.crypto?.subtle) throw Error('Storage unavailable');
    const key = name + '.account';
    let account = accountStorage?.getItem(key);
    if (!account) {
        account = crypto.randomUUID();
        accountStorage?.setItem(key, account);
        if (accountStorage?.getItem(key) !== account) throw Error('Missing account');
    }
    let revision;
    return {
        async read() {
            const record = await transact(account);
            revision = record?.checksum;
            return record;
        },
        async write(record) {
            await transact(account, { expected: revision, record });
            revision = record?.checksum;
        },
        async exclusive(run, conflict) {
            const check = async () => {
                const current = await transact(account);
                if (current?.checksum !== revision) return conflict();
                return run();
            };
            if (!navigator.locks) return check();
            return navigator.locks.request(name + account, { ifAvailable: true }, (lock) =>
                lock ? check() : conflict(),
            );
        },
    };
}

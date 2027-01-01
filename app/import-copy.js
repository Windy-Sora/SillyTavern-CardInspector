import { prepareCopy, same } from '../domain/import-plan.js';

// Keep a per-operation journal. A failed write can still have reached the server.
export async function createImport(port, load, signal) {
    const input = structuredClone(await load());
    signal.throwIfAborted();
    const plan = prepareCopy(input, port.token(), port.convert);
    const jobs = plan.copies.map((b) => ({
        kind: 'book',
        name: b.name,
        expected: b.content,
        primary: b.primary,
    }));
    jobs.push({ kind: 'card', name: plan.file.data.name + '.png', expected: plan.file.data });
    const rows = jobs.map(({ name, kind, primary, expected }) => ({
        name,
        kind,
        primary,
        count: kind === 'book' ? Object.keys(expected.entries).length : 0,
        state: 'planned',
    }));
    const receipt = () => structuredClone(rows);
    let busy = false,
        done = false;
    const record = () => port.record(receipt());
    const check = () => signal.throwIfAborted();
    async function verify(i) {
        const job = jobs[i];
        if (rows[i].actual) throw Error('文件名与计划不一致，禁止自动重试');
        rows[i].state = 'uncertain';
        record();
        const current = await port.read(job);
        check();
        if (!same(current, job.expected)) throw Error('回读内容不符或对象缺失，已停止。请核对本次清单。');
        rows[i].state = 'verified';
        record();
    }
    async function guard() {
        check();
        if (!sameInput(input, await load())) throw Error('导入来源已变化，请重新预览');
        check();
    }
    async function run() {
        if (busy || done) throw Error('此导入正在进行或已完成');
        busy = true;
        try {
            await guard();
            for (const [i, job] of jobs.entries()) {
                if (rows[i].state === 'planned' && (await port.exists(job)))
                    throw Error('副本名称已占用，请重新生成编号');
                check();
            }
            for (const [i, job] of jobs.entries()) {
                check();
                if (rows[i].state !== 'planned') {
                    await verify(i);
                    continue;
                }
                if (job.kind === 'card') await guard();
                if (await port.exists(job)) throw Error('副本名称已占用，已停止写入');
                check();
                rows[i].state = 'uncertain';
                try {
                    record();
                } catch {
                    rows[i].state = 'planned';
                    throw Error('清单保存失败，已阻止写入');
                }
                if (job.kind === 'book') await port.writeBook(job.name, job.expected);
                else {
                    const avatar = await port.writeCard(plan.file);
                    if (avatar !== job.name) {
                        rows[i].actual = avatar;
                        record();
                        throw Error('宿主返回了不同的角色文件名，请核对清单');
                    }
                }
                check();
                await verify(i);
            }
            // Verify the primary binding and every book again after character import.
            for (let i = 0; i < jobs.length - 1; i++) await verify(i);
            done = true;
            return receipt();
        } finally {
            busy = false;
        }
    }
    return { run, receipt, warnings: plan.warnings };
}
function sameInput(a, b) {
    return same(a.card, b.card) && same([...a.books], [...b.books]);
}

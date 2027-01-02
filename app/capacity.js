import { InspectionInputError } from './inspection-input.js';
export const limits = Object.freeze({ oneshot: 560000, focused: 480000, specialist: 480000, units: 600 });
export class CapacityError extends InspectionInputError {
    constructor(actual, limit, unit = 'chars') {
        super(
            '所选材料超出容量上限 ' +
                limit +
                (unit === 'batches' ? ' 批' : unit === 'units' ? ' 项' : ' 字符') +
                '，未发起请求。',
        );
        Object.assign(this, { actual, limit, unit });
    }
}
export function checkSize(actual, limit, unit) {
    if (actual > limit) throw new CapacityError(actual, limit, unit);
}
// Raw text is a lower bound before numbering, quoting and instructions.
export function checkSourceSize(report, mode) {
    checkSize(
        report.index.sources.reduce((sum, s) => sum + s.fragment.text.length, 0),
        limits[mode],
    );
}
// This approximation is only a display hint. Never use it to authorize or reject requests.
export function estimateInput(messages) {
    let chars = 0,
        weight = 0;
    for (const { content } of messages) {
        chars += content.length;
        for (const c of content) weight += c.charCodeAt(0) < 128 ? 0.32 : 0.85;
    }
    return { chars, tokens: Math.ceil(weight) };
}

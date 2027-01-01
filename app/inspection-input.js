// Only these planning failures are safe to show verbatim in the UI.
export class InspectionInputError extends Error {}

export function missingInput(report, message) {
    report.inputErrors.push(message);
    report.gaps.push(message);
}

export function requireCompleteInput(report) {
    if (report.inputErrors?.length)
        throw new InspectionInputError(report.inputErrors.join(' · ') + '。未发起请求。');
}

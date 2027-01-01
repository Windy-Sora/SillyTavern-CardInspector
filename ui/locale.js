import { english } from './en.js';

const storageKey = 'card-inspector.ui.language.v1';
const supported = new Set(['auto', 'zh', 'en']);
const reportKey = 'card-inspector.report.language.v1';
function initialChoice(key) {
    try {
        const value = globalThis.localStorage?.getItem(key);
        if (supported.has(value)) return value;
    } catch {
        // Storage can be disabled in embedded browsers.
    }
    return 'auto';
}

let choice = initialChoice(storageKey);
let reportChoice = initialChoice(reportKey);
export const reportLanguageChoice = () => reportChoice;
export const reportLocale = () => (reportChoice === 'auto' ? interfaceLocale() : reportChoice);
export function setReportLanguage(next) {
    saveChoice(reportKey, next);
    reportChoice = next;
}
export const languageChoice = () => choice;

export function setLanguage(next) {
    saveChoice(storageKey, next);
    choice = next;
}
function saveChoice(key, next) {
    if (!supported.has(next)) throw new RangeError('Unsupported language');
    try {
        globalThis.localStorage?.setItem(key, next);
    } catch {
        // Keep the choice for the current page.
    }
}

// SillyTavern sets <html lang> at startup and reloads after a language change.
export function interfaceLocale(preference = choice, host = globalThis.document?.documentElement?.lang) {
    if (preference !== 'auto') return preference;
    const language = host || globalThis.navigator?.language || 'zh';
    return /^zh(?:[-_]|$)/i.test(language) ? 'zh' : 'en';
}

export function tr(message, params) {
    return translate(interfaceLocale(), message, params);
}
export function translate(locale, message, params) {
    const text = locale === 'en' && Object.hasOwn(english, message) ? english[message] : message;
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (token, key) =>
        Object.hasOwn(params, key) ? String(params[key]) : token,
    );
}

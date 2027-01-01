import { isBuiltin, original } from '../domain/library.js';
import { tr } from './locale.js';

// User-defined titles and renamed built-ins must survive language changes verbatim.
export function presetTitle({ id, profile }) {
    return isBuiltin(id) && original(id).profile.name === profile.name ? tr(profile.name) : profile.name;
}

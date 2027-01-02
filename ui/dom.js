export function el(tag, text = '', className = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}
export function button(label, action, style = '') {
    const node = el('button', label, style);
    node.type = 'button';
    node.onclick = action;
    return node;
}
export function select(entries, value, action) {
    const node = el('select');
    for (const [key, name] of entries) node.add(new Option(name, key));
    if (value != null) node.value = value;
    node.onchange = () => action?.(node.value);
    return node;
}
export function label(text, control) {
    const node = el('label');
    node.append(control, document.createTextNode(text));
    return node;
}
export function check(value, action) {
    const node = el('input');
    node.type = 'checkbox';
    node.checked = value;
    node.onchange = () => action?.(node.checked);
    return node;
}
export function row(...children) {
    const node = el('div', '', 'ci-row');
    node.append(...children);
    return node;
}
export function search(placeholder, onInput) {
    const input = el('input');
    input.type = 'search';
    input.placeholder = placeholder;
    input.oninput = () => onInput(input.value.trim().toLowerCase());
    return input;
}

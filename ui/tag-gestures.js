// Native click remains the selection action. Suppress only the click generated
// by a hold/drag, not a keyboard activation or the next independent tap.
export function guideGestures(button, open, preview) {
    let timer,
        origin,
        held = false,
        moved = false;
    const clear = () => clearTimeout(timer);
    const show = () => {
        clear();
        if (!button.isConnected || held || moved) return;
        held = true;
        open();
    };
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-keyshortcuts', 'F2');
    button.addEventListener('pointerenter', (e) => {
        if (!preview || e.pointerType !== 'mouse' || e.buttons) return;
        clear();
        timer = setTimeout(() => {
            if (button.isConnected && button.matches(':hover')) preview();
        }, 480);
    });
    button.addEventListener('pointerdown', (e) => {
        clear();
        held = moved = false;
        if (e.button !== 0 || !e.isPrimary) return;
        origin = { x: e.clientX, y: e.clientY };
        timer = setTimeout(show, 550);
    });
    button.addEventListener('pointermove', (e) => {
        if (origin && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 9) {
            moved = true;
            clear();
        }
    });
    for (const event of ['pointerleave', 'pointerup', 'pointercancel'])
        button.addEventListener(event, () => {
            origin = null;
            clear();
        });
    button.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        show();
    });
    button.addEventListener('keydown', (e) => {
        if (e.key === '?' || e.key === 'F2') {
            e.preventDefault();
            clear();
            if (!e.repeat) open();
        }
    });
    button.addEventListener(
        'click',
        (e) => {
            if (e.detail && (held || moved)) {
                e.preventDefault();
                e.stopImmediatePropagation();
            }
            held = moved = false;
        },
        true,
    );
}

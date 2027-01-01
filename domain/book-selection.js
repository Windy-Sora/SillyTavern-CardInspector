// A failed or partial catalog is not a user deselection. Keep the requested
// names for retries, but only pass currently listed books to inspections.
export function bookSelection(names, linked, previous) {
    const wanted = new Set(previous ?? (linked ? [linked] : []));
    const available = new Set(names ?? []);
    const selected = () => [...wanted].filter((name) => available.has(name));
    const unavailable =
        !names || Boolean(linked && !available.has(linked)) || wanted.size !== selected().length;
    return { wanted, selected, unavailable };
}

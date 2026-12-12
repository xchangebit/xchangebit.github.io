export function resolveReplacement(source, sourcesById) {
  const seen = new Set([source.id]);
  let current = source;
  while (current.replaced_by) {
    const id = current.replaced_by;
    if (seen.has(id)) return { error: `replacement cycle involving ${id}` };
    const next = sourcesById.get(id);
    if (!next) return { error: `unknown replacement ${id}` };
    seen.add(id);
    current = next;
  }
  return { source: current === source ? null : current };
}

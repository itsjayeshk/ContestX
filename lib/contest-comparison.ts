export const COMPARISON_LIMIT = 3;

export function setCompared(ids: string[], id: string, checked: boolean): string[] {
  if (!checked) return ids.filter((current) => current !== id);
  if (ids.includes(id) || ids.length >= COMPARISON_LIMIT) return ids;
  return [...ids, id];
}

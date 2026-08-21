export type NodeType = 'PRIMARY' | 'FALLBACK' | 'BRIDGE';

export function resolveNodeName(
  countryCode: string,
  nodeType: NodeType,
  existingNames: readonly string[],
): string {
  const base = `${countryCode}_${nodeType}`;
  const taken = new Set(existingNames.map((name) => name.toUpperCase()));

  if (!taken.has(base)) return base;

  let count = 2;
  while (taken.has(`${base}_${count}`)) count++;
  return `${base}_${count}`;
}

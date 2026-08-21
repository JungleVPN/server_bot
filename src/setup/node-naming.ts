export type NodeType = 'PRIMARY' | 'FALLBACK' | 'BRIDGE';

export function resolveUniqueName(base: string, existingNames: readonly string[]): string {
  const taken = new Set(existingNames.map((name) => name.toUpperCase()));

  if (!taken.has(base.toUpperCase())) return base;

  let count = 2;
  while (taken.has(`${base}_${count}`.toUpperCase())) count++;
  return `${base}_${count}`;
}

export function resolveNodeName(
  countryCode: string,
  nodeType: NodeType,
  existingNames: readonly string[],
): string {
  return resolveUniqueName(`${countryCode}_${nodeType}`, existingNames);
}

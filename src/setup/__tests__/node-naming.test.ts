import { describe, expect, it } from 'vitest';
import { resolveNodeName } from '../node-naming.js';

describe('resolveNodeName', () => {
  it('builds the name from country code and node type', () => {
    expect(resolveNodeName('DE', 'PRIMARY', [])).toBe('DE_PRIMARY');
    expect(resolveNodeName('NL', 'FALLBACK', [])).toBe('NL_FALLBACK');
    expect(resolveNodeName('US', 'BRIDGE', [])).toBe('US_BRIDGE');
  });

  it('returns the base name when it does not collide with existing names', () => {
    expect(resolveNodeName('DE', 'PRIMARY', ['NL_PRIMARY', 'US_BRIDGE'])).toBe('DE_PRIMARY');
  });

  it('appends _2 when the base name already exists', () => {
    expect(resolveNodeName('DE', 'PRIMARY', ['DE_PRIMARY'])).toBe('DE_PRIMARY_2');
  });

  it('keeps incrementing the count until a free name is found', () => {
    expect(resolveNodeName('DE', 'PRIMARY', ['DE_PRIMARY', 'DE_PRIMARY_2', 'DE_PRIMARY_3'])).toBe(
      'DE_PRIMARY_4',
    );
  });

  it('is case-insensitive when comparing against existing names', () => {
    expect(resolveNodeName('DE', 'PRIMARY', ['de_primary'])).toBe('DE_PRIMARY_2');
  });
});

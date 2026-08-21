import { describe, expect, it } from 'vitest';
import { buildHostAddress, resolveNodeName, resolveUniqueName } from '../node-naming.js';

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

describe('resolveUniqueName', () => {
  it('returns the base name when it does not collide with existing names', () => {
    expect(resolveUniqueName('NL Host', ['DE Host', 'US Host'])).toBe('NL Host');
  });

  it('appends _2 when the base name already exists', () => {
    expect(resolveUniqueName('NL Host', ['NL Host'])).toBe('NL Host_2');
  });

  it('keeps incrementing the count until a free name is found', () => {
    expect(resolveUniqueName('NL Host', ['NL Host', 'NL Host_2', 'NL Host_3'])).toBe('NL Host_4');
  });

  it('is case-insensitive when comparing against existing names', () => {
    expect(resolveUniqueName('NL Host', ['nl host'])).toBe('NL Host_2');
  });

  it('returns the base name for an empty existing list', () => {
    expect(resolveUniqueName('NL Host', [])).toBe('NL Host');
  });
});

describe('buildHostAddress', () => {
  it('builds a subdomain from the node name and zone', () => {
    expect(buildHostAddress('RU_PRIMARY', 'junglenode.win')).toBe('ru-primary.junglenode.win');
  });

  it('lowercases and dashes an incrementing suffix', () => {
    expect(buildHostAddress('RU_PRIMARY_2', 'junglenode.win')).toBe('ru-primary-2.junglenode.win');
    expect(buildHostAddress('RU_FALLBACK', 'junglenode.win')).toBe('ru-fallback.junglenode.win');
  });
});

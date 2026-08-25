import { describe, expect, it } from 'vitest';
import { getCountryDisplayName, getCountryFlagEmoji, getCountryLabel } from '../country.js';

describe('getCountryFlagEmoji', () => {
  it('builds a regional indicator flag emoji from a 2-letter code', () => {
    expect(getCountryFlagEmoji('US')).toBe('🇺🇸');
  });

  it('is case-insensitive', () => {
    expect(getCountryFlagEmoji('us')).toBe('🇺🇸');
  });

  it('works for any ISO country code without hardcoding', () => {
    expect(getCountryFlagEmoji('DE')).toBe('🇩🇪');
    expect(getCountryFlagEmoji('JP')).toBe('🇯🇵');
  });
});

describe('getCountryDisplayName', () => {
  it('resolves the English display name for a country code', () => {
    expect(getCountryDisplayName('US')).toBe('United States');
  });

  it('is case-insensitive', () => {
    expect(getCountryDisplayName('de')).toBe('Germany');
  });
});

describe('getCountryLabel', () => {
  it('combines flag emoji and display name', () => {
    expect(getCountryLabel('US')).toBe('🇺🇸 United States');
  });
});

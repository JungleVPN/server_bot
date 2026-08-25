const REGIONAL_INDICATOR_OFFSET = 0x1f1a5;

export function getCountryFlagEmoji(countryCode: string): string {
  return countryCode
    .toUpperCase()
    .split('')
    .map((letter) => String.fromCodePoint(REGIONAL_INDICATOR_OFFSET + letter.charCodeAt(0)))
    .join('');
}

export function getCountryDisplayName(countryCode: string): string {
  return new Intl.DisplayNames(['en'], { type: 'region' }).of(countryCode.toUpperCase()) ??
    countryCode.toUpperCase();
}

export function getCountryLabel(countryCode: string): string {
  return `${getCountryFlagEmoji(countryCode)} ${getCountryDisplayName(countryCode)}`;
}

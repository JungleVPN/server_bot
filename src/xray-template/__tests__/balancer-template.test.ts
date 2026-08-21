import { describe, expect, it } from 'vitest';
import { getXrayBalancerTemplate } from '../balancer-template.js';

describe('getXrayBalancerTemplate', () => {
  it('sets the primary host selector pattern using the country code', () => {
    const template = getXrayBalancerTemplate({ countryCode: 'NL' });
    const primarySelector = template.remnawave.injectHosts[0].selector;
    expect(primarySelector.pattern).toBe('^NL_PRIMARY$');
  });

  it('sets the fallback selector pattern using the country code', () => {
    const template = getXrayBalancerTemplate({ countryCode: 'NL' });
    const directSelector = template.remnawave.injectHosts[1].selector;
    expect(directSelector.pattern).toBe('^NL_FALLBACK$');
  });

  it('sets the bridge selector pattern using the country code', () => {
    const template = getXrayBalancerTemplate({ countryCode: 'NL' });
    const bridgeSelector = template.remnawave.injectHosts[2].selector;
    expect(bridgeSelector.pattern).toBe('^NL_BRIDGE$');
  });

  it('uppercases the country code in all patterns', () => {
    const template = getXrayBalancerTemplate({ countryCode: 'de' });
    expect(template.remnawave.injectHosts[0].selector.pattern).toBe('^DE_PRIMARY$');
    expect(template.remnawave.injectHosts[1].selector.pattern).toBe('^DE_FALLBACK$');
    expect(template.remnawave.injectHosts[2].selector.pattern).toBe('^DE_BRIDGE$');
  });

  it('keeps all constant structure intact (dns, routing, inbounds, outbounds, observatory)', () => {
    const template = getXrayBalancerTemplate({ countryCode: 'DE' });
    expect(template.dns).toBeDefined();
    expect(template.routing.balancers).toHaveLength(1);
    expect(template.routing.balancers[0].tag).toBe('balancer');
    expect(template.inbounds).toHaveLength(2);
    expect(template.outbounds).toHaveLength(3);
    expect(template.observatory).toBeDefined();
    expect(template.burstObservatory).toBeDefined();
  });
});

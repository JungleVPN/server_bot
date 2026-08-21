export const getXrayBalancerTemplate = (config: { countryCode: string }) => {
  const cc = config.countryCode.toUpperCase();

  return {
    dns: {
      hosts: {
        'dns.google': ['8.8.8.8', '8.8.4.4', '2001:4860:4860::8844', '2001:4860:4860::8888'],
        'common.dot.dns.yandex.net': ['77.88.8.8', '77.88.8.1'],
      },
      servers: [
        { address: 'https://dns.google/dns-query', timeoutMs: 3000 },
        {
          address: 'https://common.dot.dns.yandex.net/dns-query',
          timeoutMs: 3000,
          disableFallbackIfMatch: true,
        },
        'localhost',
      ],
      serveStale: true,
      queryStrategy: 'UseIPv4',
      serveExpiredTTL: 43200,
      enableParallelQuery: true,
    },
    log: {
      dnsLog: false,
      loglevel: 'error',
    },
    routing: {
      rules: [
        {
          ip: [
            '0.0.0.0/8',
            '10.0.0.0/8',
            '100.64.0.0/10',
            '127.0.0.0/8',
            '169.254.0.0/16',
            '172.16.0.0/12',
            '192.0.0.0/24',
            '192.0.2.0/24',
            '192.88.99.0/24',
            '192.168.0.0/16',
            '198.18.0.0/15',
            '198.51.100.0/24',
            '203.0.113.0/24',
            '::/127',
            'fc00::/7',
            'fe80::/10',
            'ff00::/8',
            '224.0.0.0/3',
          ],
          type: 'field',
          ruleTag: 'geoip-private',
          outboundTag: 'direct',
        },
        {
          type: 'field',
          domain: [
            'localhost',
            'localhost.localdomain',
            'local',
            '*.local',
            '*.localdomain',
            '*.lan',
            '*.internal',
          ],
          outboundTag: 'direct',
        },
        {
          type: 'field',
          domain: [
            'geosite:category-ru',
            'regexp:(^|\\.)[^\\.]+\\.ru$',
            'regexp:(^|\\.)[^\\.]+\\.xn--p1ai$',
          ],
          ruleTag: 'ru-and-services-direct',
          outboundTag: 'direct',
        },
        {
          ip: ['geoip:ru'],
          type: 'field',
          ruleTag: 'geoip-ru',
          outboundTag: 'direct',
        },
        {
          type: 'field',
          domain: [
            'domain:push.apple.com',
            'domain:api.push.apple.com',
            'domain:courier.push.apple.com',
          ],
          ruleTag: 'apple-push-direct',
          outboundTag: 'direct',
        },
        {
          type: 'field',
          domain: [
            'dns.google',
            'cloudflare-dns.com',
            'full:sub.thejungle.pro',
            'domain:gstatic.com',
            'domain:connectivitycheck.gstatic.com',
          ],
          ruleTag: 'sub-and-probe-direct',
          outboundTag: 'direct',
        },
        {
          ip: ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '77.88.8.8', '77.88.8.1'],
          type: 'field',
          ruleTag: 'dns-resolvers-direct',
          outboundTag: 'direct',
        },
        {
          port: '53',
          type: 'field',
          ruleTag: 'dns-hijack',
          outboundTag: 'dns-out',
        },
        {
          type: 'field',
          ruleTag: 'bittorrent-direct',
          protocol: ['bittorrent'],
          outboundTag: 'direct',
        },
        {
          type: 'field',
          network: 'tcp,udp',
          ruleTag: 'rest-to-balancer',
          balancerTag: 'balancer',
        },
      ],
      balancers: [
        {
          tag: 'balancer',
          selector: ['node_primary', 'node_fallback'],
          strategy: {
            type: 'leastLoad',
            settings: {
              maxRTT: '2s',
              expected: 1,
              baselines: ['1s'],
              tolerance: 0.1,
            },
          },
          fallbackTag: 'node_bridge',
        },
      ],
      domainMatcher: 'hybrid',
      domainStrategy: 'IPIfNonMatch',
    },
    inbounds: [
      {
        tag: 'socks',
        port: 10808,
        listen: '127.0.0.1',
        protocol: 'socks',
        settings: { udp: true, auth: 'noauth' },
        sniffing: {
          enabled: true,
          routeOnly: false,
          destOverride: ['http', 'tls', 'quic'],
          domainsExcluded: [
            'courier.push.apple.com',
            'push.apple.com',
            'api.push.apple.com',
            'regexp:(^|\\.)wa\\.me$',
            'regexp:(^|\\.)whatsapp\\.com$',
            'regexp:(^|\\.)whatsapp\\.net$',
            'regexp:(^|\\.)whatsapp\\.org$',
            'regexp:(^|\\.)whatsapp\\.info$',
            'regexp:(^|\\.)whatsapp\\.cc$',
            'regexp:(^|\\.)whatsapp\\.tv$',
            'regexp:(^|\\.)whatsappbrand\\.com$',
            'regexp:(^|\\.)whatsapp-plus\\.info$',
            'regexp:(^|\\.)whatsapp-plus\\.me$',
            'regexp:(^|\\.)whatsapp-plus\\.net$',
          ],
        },
      },
      {
        tag: 'http',
        port: 10809,
        listen: '127.0.0.1',
        protocol: 'http',
        settings: { allowTransparent: false },
        sniffing: {
          enabled: true,
          routeOnly: false,
          destOverride: ['http', 'tls', 'quic'],
          domainsExcluded: [
            'courier.push.apple.com',
            'push.apple.com',
            'api.push.apple.com',
            'regexp:(^|\\.)wa\\.me$',
            'regexp:(^|\\.)whatsapp\\.com$',
            'regexp:(^|\\.)whatsapp\\.net$',
            'regexp:(^|\\.)whatsapp\\.org$',
            'regexp:(^|\\.)whatsapp\\.info$',
            'regexp:(^|\\.)whatsapp\\.cc$',
            'regexp:(^|\\.)whatsapp\\.tv$',
            'regexp:(^|\\.)whatsappbrand\\.com$',
            'regexp:(^|\\.)whatsapp-plus\\.info$',
            'regexp:(^|\\.)whatsapp-plus\\.me$',
            'regexp:(^|\\.)whatsapp-plus\\.net$',
          ],
        },
      },
    ],
    outbounds: [
      {
        tag: 'direct',
        protocol: 'freedom',
        settings: { domainStrategy: 'UseIPv4' },
        streamSettings: {
          sockopt: {
            tcpFastOpen: true,
            tcpcongestion: 'bbr',
            tcpUserTimeout: 15000,
            tcpKeepAliveIdle: 60,
            tcpKeepAliveInterval: 10,
          },
        },
      },
      {
        tag: 'block',
        protocol: 'blackhole',
        settings: { response: { type: 'http' } },
      },
      {
        tag: 'dns-out',
        protocol: 'dns',
      },
    ],
    remnawave: {
      injectHosts: [
        {
          selector: { type: 'tagRegex', pattern: `^${cc}_PRIMARY$` },
          tagPrefix: 'node_primary',
          selectFrom: 'HIDDEN',
        },
        {
          selector: { type: 'tagRegex', pattern: `^${cc}_FALLBACK$` },
          tagPrefix: 'node_fallback',
          selectFrom: 'HIDDEN',
        },
        {
          selector: { type: 'tagRegex', pattern: `^${cc}_BRIDGE$` },
          tagPrefix: 'node_bridge',
          selectFrom: 'HIDDEN',
        },
      ],
    },
    observatory: {
      probeURL: 'http://www.gstatic.com/generate_204',
      probeInterval: '30s',
      subjectSelector: ['node_primary', 'node_fallback', 'node_bridge'],
      enableConcurrency: true,
    },
    burstObservatory: {
      pingConfig: {
        timeout: '3s',
        interval: '20s',
        sampling: 1,
        destination: 'http://www.gstatic.com/generate_204',
      },
      subjectSelector: ['node_primary', 'node_fallback', 'node_bridge'],
    },
  };
};

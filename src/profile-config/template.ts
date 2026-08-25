export const getTemplate = (config: {
  // profile name
  tag: string;
  //server IP
  listen: string;
  network?: string;
  // 3 generated shortIds
  shortIds: string[];
  // generated
  privateKey: string;
  // SNI
  serverNames: string[];
}) => {
  return {
    log: {
      loglevel: 'error',
    },
    dns: {
      servers: ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4'],
      queryStrategy: 'UseIPv4',
    },
    inbounds: [
      {
        tag: config.tag,
        port: 443,
        listen: config.listen,
        protocol: 'vless',
        settings: {
          clients: [],
          decryption: 'none',
        },
        sniffing: {
          enabled: true,
          routeOnly: false,
          destOverride: ['http', 'tls'],
        },
        streamSettings: {
          network: config.network || 'grpc',
          sockopt: {
            tcpNoDelay: true,
            tcpFastOpen: true,
            tcpcongestion: 'bbr',
            tcpUserTimeout: 15000,
            tcpKeepAliveIdle: 60,
            tcpKeepAliveInterval: 10,
          },
          security: 'reality',
          grpcSettings: {
            multiMode: false,
            idleTimeout: 60,
            serviceName: 'api.v2.ObjectService',
            healthCheckTimeout: 20,
            permitWithoutStream: false,
          },
          realitySettings: {
            show: false,
            xver: 0,
            target: '127.0.0.1:9443',
            shortIds: config.shortIds,
            privateKey: config.privateKey,
            maxTimeDiff: 60000,
            serverNames: config.serverNames,
          },
        },
      },
    ],
    outbounds: [
      {
        tag: 'DIRECT',
        protocol: 'freedom',
        settings: {
          domainStrategy: 'UseIPv4',
        },
        streamSettings: {
          sockopt: {
            tcpNoDelay: true,
            tcpFastOpen: true,
            tcpcongestion: 'bbr',
            domainStrategy: 'UseIP',
            tcpUserTimeout: 15000,
            tcpKeepAliveIdle: 60,
            tcpKeepAliveInterval: 10,
          },
        },
      },
      {
        tag: 'BLOCK',
        protocol: 'blackhole',
        settings: {},
      },
    ],
    routing: {
      rules: [
        {
          ip: ['geoip:private'],
          type: 'field',
          outboundTag: 'BLOCK',
        },
        {
          port: '25,465,587,2525',
          type: 'field',
          network: 'tcp',
          outboundTag: 'BLOCK',
        },
        {
          type: 'field',
          protocol: ['bittorrent'],
          outboundTag: 'BLOCK',
        },
      ],
      domainMatcher: 'hybrid',
      domainStrategy: 'IPIfNonMatch',
    },
    policy: {
      levels: {
        '0': {
          connIdle: 300,
          handshake: 8,
          bufferSize: 4,
          uplinkOnly: 2,
          downlinkOnly: 5,
        },
      },
      system: {
        statsInboundUplink: true,
        statsOutboundUplink: true,
        statsInboundDownlink: true,
        statsOutboundDownlink: true,
      },
    },
    stats: {},
  };
};

export const getVirtualTemplate = (config: {
  // country code, e.g. "DE"
  countryCode: string;
  // 3 generated shortIds
  shortIds: string[];
  // generated
  privateKey: string;
}) => {
  const tag = `${config.countryCode}_VIRT`;

  return {
    log: {
      loglevel: 'error',
    },
    dns: {
      servers: [
        'https://1.1.1.1/dns-query',
        'https://8.8.8.8/dns-query',
        '1.1.1.1',
        '8.8.8.8',
      ],
      queryStrategy: 'UseIPv4',
    },
    inbounds: [
      {
        tag,
        port: 443,
        listen: '0.0.0.0',
        protocol: 'vless',
        settings: {
          clients: [],
          decryption: 'none',
        },
        sniffing: {
          enabled: true,
          destOverride: ['http', 'tls', 'quic'],
        },
        streamSettings: {
          network: 'raw',
          security: 'reality',
          realitySettings: {
            show: false,
            target: '127.0.0.1:443',
            spiderX: '/',
            shortIds: config.shortIds,
            privateKey: config.privateKey,
            serverNames: ['virt.host.com'],
          },
        },
      },
    ],
    outbounds: [
      {
        tag: 'DIRECT',
        protocol: 'freedom',
      },
      {
        tag: 'BLOCK',
        protocol: 'blackhole',
      },
    ],
  };
};

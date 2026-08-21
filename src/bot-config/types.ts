export type BotConfig = {
  ssh: {
    port: number;
    username: string;
    newPort: number;
  };
  panel: {
    url: string;
    apiToken?: string;
  };
  node: {
    port: number;
  };
  cloudflare: {
    apiToken?: string;
    zoneName?: string;
  };
};

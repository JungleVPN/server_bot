export type BotConfig = {
  ssh: {
    port: number;
    username: string;
  };
  panel: {
    url: string;
    apiToken?: string;
  };
  node: {
    port: number;
  };
};

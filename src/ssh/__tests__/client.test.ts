import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SshConfig } from '../../setup/types.js';
import { connectSsh } from '../client.js';

function makeSshConfig(overrides: Partial<SshConfig> = {}): SshConfig {
  return {
    host: '192.168.1.1',
    port: 22,
    username: 'root',
    password: 'secret',
    ...overrides,
  };
}

class FakeStream extends EventEmitter {
  stderr = new EventEmitter();
}

class FakeClient extends EventEmitter {
  connect = vi.fn();
  exec = vi.fn();
  end = vi.fn();
}

let fakeClient: FakeClient;

vi.mock('ssh2', () => ({
  // eslint-disable-next-line prefer-arrow-callback
  Client: vi.fn(function () {
    return fakeClient;
  }),
}));

beforeEach(() => {
  fakeClient = new FakeClient();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('connectSsh', () => {
  it('connects using provided SSH credentials', async () => {
    const config = makeSshConfig();

    const connectionPromise = connectSsh(config);
    fakeClient.emit('ready');
    await connectionPromise;

    expect(fakeClient.connect).toHaveBeenCalledWith({
      host: config.host,
      port: config.port,
      username: config.username,
      password: config.password,
    });
  });

  it('rejects when the server refuses connection', async () => {
    const error = new Error('Connection refused');
    const connectionPromise = connectSsh(makeSshConfig());
    fakeClient.emit('error', error);

    await expect(connectionPromise).rejects.toThrow('Connection refused');
  });

  it('rejects with a descriptive message on authentication failure', async () => {
    const error = new Error('All configured authentication methods failed');
    const connectionPromise = connectSsh(makeSshConfig());
    fakeClient.emit('error', error);

    await expect(connectionPromise).rejects.toThrow(
      'All configured authentication methods failed',
    );
  });

  describe('exec', () => {
    it('resolves with stdout, stderr and exit code on success', async () => {
      const stream = new FakeStream();
      fakeClient.exec.mockImplementation((_cmd: string, cb: (err: null, s: FakeStream) => void) =>
        cb(null, stream),
      );

      const connectionPromise = connectSsh(makeSshConfig());
      fakeClient.emit('ready');
      const connection = await connectionPromise;

      const resultPromise = connection.exec('echo hello');
      stream.emit('data', Buffer.from('hello\n'));
      stream.stderr.emit('data', Buffer.from(''));
      stream.emit('close', 0);

      const result = await resultPromise;
      expect(result).toEqual({ stdout: 'hello\n', stderr: '', exitCode: 0 });
    });

    it('captures non-empty stderr alongside stdout', async () => {
      const stream = new FakeStream();
      fakeClient.exec.mockImplementation((_cmd: string, cb: (err: null, s: FakeStream) => void) =>
        cb(null, stream),
      );

      const connectionPromise = connectSsh(makeSshConfig());
      fakeClient.emit('ready');
      const connection = await connectionPromise;

      const resultPromise = connection.exec('ls /nonexistent');
      stream.emit('data', Buffer.from(''));
      stream.stderr.emit('data', Buffer.from('ls: /nonexistent: No such file or directory\n'));
      stream.emit('close', 2);

      const result = await resultPromise;
      expect(result).toEqual({
        stdout: '',
        stderr: 'ls: /nonexistent: No such file or directory\n',
        exitCode: 2,
      });
    });

    it('concatenates multiple stdout chunks', async () => {
      const stream = new FakeStream();
      fakeClient.exec.mockImplementation((_cmd: string, cb: (err: null, s: FakeStream) => void) =>
        cb(null, stream),
      );

      const connectionPromise = connectSsh(makeSshConfig());
      fakeClient.emit('ready');
      const connection = await connectionPromise;

      const resultPromise = connection.exec('cat big-file');
      stream.emit('data', Buffer.from('chunk1'));
      stream.emit('data', Buffer.from('chunk2'));
      stream.emit('close', 0);

      const result = await resultPromise;
      expect(result.stdout).toBe('chunk1chunk2');
    });

    it('rejects when the command stream errors', async () => {
      const stream = new FakeStream();
      fakeClient.exec.mockImplementation((_cmd: string, cb: (err: null, s: FakeStream) => void) =>
        cb(null, stream),
      );

      const connectionPromise = connectSsh(makeSshConfig());
      fakeClient.emit('ready');
      const connection = await connectionPromise;

      const resultPromise = connection.exec('bad-command');
      stream.emit('error', new Error('Stream error'));

      await expect(resultPromise).rejects.toThrow('Stream error');
    });

    it('rejects when exec cannot start the command', async () => {
      fakeClient.exec.mockImplementation(
        (_cmd: string, cb: (err: Error, s: null) => void) =>
          cb(new Error('exec failed'), null),
      );

      const connectionPromise = connectSsh(makeSshConfig());
      fakeClient.emit('ready');
      const connection = await connectionPromise;

      await expect(connection.exec('bad')).rejects.toThrow('exec failed');
    });
  });

  describe('disconnect', () => {
    it('ends the underlying SSH connection', async () => {
      const connectionPromise = connectSsh(makeSshConfig());
      fakeClient.emit('ready');
      const connection = await connectionPromise;

      connection.disconnect();

      expect(fakeClient.end).toHaveBeenCalledOnce();
    });
  });
});

import { describe, expect, it } from 'vitest';
import { STEP_SSH_HARDEN, STEP_UFW } from '../node-setup-script.js';

describe('STEP_SSH_HARDEN', () => {
  describe('cloud-init drop-in handling', () => {
    it('iterates over all drop-in files in sshd_config.d', () => {
      expect(STEP_SSH_HARDEN).toContain('sshd_config.d/*.conf');
    });

    it('patches PasswordAuthentication inside drop-in files', () => {
      // The loop body must contain a sed command targeting PasswordAuthentication
      const loopBody = STEP_SSH_HARDEN.slice(
        STEP_SSH_HARDEN.indexOf('sshd_config.d/*.conf'),
        STEP_SSH_HARDEN.indexOf('done'),
      );
      expect(loopBody).toContain('PasswordAuthentication no');
    });
  });

  describe('sshd_config patching', () => {
    it('uses a regex that handles a commented Port line', () => {
      // #\? matches an optional leading #
      expect(STEP_SSH_HARDEN).toContain('#\\?Port');
    });

    it('uses a regex that handles a commented PasswordAuthentication line', () => {
      expect(STEP_SSH_HARDEN).toContain('#\\?PasswordAuthentication');
    });

    it('uses [[:space:]] to match any whitespace after the directive name', () => {
      expect(STEP_SSH_HARDEN).toContain('[[:space:]]');
    });
  });

  describe('append fallback', () => {
    it('appends Port when no Port directive is present', () => {
      expect(STEP_SSH_HARDEN).toContain("echo \"Port $SSH_PORT\"");
    });

    it('appends PasswordAuthentication when the directive is absent', () => {
      expect(STEP_SSH_HARDEN).toContain('echo "PasswordAuthentication no"');
    });
  });

  it('hardcodes SSH_PORT to 1702', () => {
    expect(STEP_SSH_HARDEN).toContain('SSH_PORT=1702');
  });

  it('restarts ssh after applying changes', () => {
    expect(STEP_SSH_HARDEN).toContain('systemctl restart ssh');
  });
});

describe('STEP_UFW', () => {
  it('allows traffic on SSH port 1702', () => {
    expect(STEP_UFW).toContain('SSH_PORT=1702');
    expect(STEP_UFW).toContain('"$SSH_PORT/tcp"');
  });

  it('restricts node port 2222 to the panel IP', () => {
    expect(STEP_UFW).toContain('PANEL_IP="144.31.196.234"');
    expect(STEP_UFW).toContain('NODE_PORT=2222');
    expect(STEP_UFW).toContain('from "$PANEL_IP" to any port "$NODE_PORT"');
  });

  it('allows Beszel port 45876', () => {
    expect(STEP_UFW).toContain('BESZEL_PORT=45876');
    expect(STEP_UFW).toContain('"$BESZEL_PORT/tcp"');
  });

  it('enables UFW with deny incoming default', () => {
    expect(STEP_UFW).toContain('default deny incoming');
    expect(STEP_UFW).toContain('--force enable');
  });
});

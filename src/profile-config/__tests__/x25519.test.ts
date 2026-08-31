import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { derivePublicKey } from '../x25519.js';

function generateRawKeyPair(): { privateKeyBase64Url: string; publicKeyBase64Url: string } {
  const { privateKey, publicKey } = generateKeyPairSync('x25519');
  const rawPrivateKey = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32);
  const rawPublicKey = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return {
    privateKeyBase64Url: rawPrivateKey.toString('base64url'),
    publicKeyBase64Url: rawPublicKey.toString('base64url'),
  };
}

describe('derivePublicKey', () => {
  it('derives the matching public key for a given X25519 private key', () => {
    const { privateKeyBase64Url, publicKeyBase64Url } = generateRawKeyPair();

    expect(derivePublicKey(privateKeyBase64Url)).toBe(publicKeyBase64Url);
  });

  it('derives different public keys for different private keys', () => {
    const first = generateRawKeyPair();
    const second = generateRawKeyPair();

    expect(derivePublicKey(first.privateKeyBase64Url)).not.toBe(
      derivePublicKey(second.privateKeyBase64Url),
    );
  });

  it('is deterministic for the same private key', () => {
    const { privateKeyBase64Url } = generateRawKeyPair();

    expect(derivePublicKey(privateKeyBase64Url)).toBe(derivePublicKey(privateKeyBase64Url));
  });
});

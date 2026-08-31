import { createPrivateKey, createPublicKey } from 'node:crypto';

const X25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b656e04220420', 'hex');

export function derivePublicKey(privateKeyBase64Url: string): string {
  const rawPrivateKey = Buffer.from(privateKeyBase64Url, 'base64url');
  const der = Buffer.concat([X25519_PKCS8_PREFIX, rawPrivateKey]);
  const privateKey = createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  const publicKeyDer = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
  const rawPublicKey = publicKeyDer.subarray(publicKeyDer.length - 32);
  return rawPublicKey.toString('base64url');
}

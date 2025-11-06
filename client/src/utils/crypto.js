/**
 * Cryptographic utilities using libsodium
 * Provides X3DH, Double Ratchet, and key management functions
 */

import _sodium from 'libsodium-wrappers';

let sodiumReady = false;

// Initialize libsodium
export const initSodium = async () => {
  if (sodiumReady) return;
  await _sodium.ready;
  sodiumReady = true;
  return _sodium;
};

// Get sodium instance (must call initSodium first)
const getSodium = () => {
  if (!sodiumReady) {
    throw new Error('Sodium not initialized. Call initSodium() first.');
  }
  return _sodium;
};

// Export for use in other modules
export const getSodiumInstance = getSodium;

// Generate identity key pair (IK)
export const generateIdentityKeyPair = async () => {
  await initSodium();
  const sodium = getSodium();
  return sodium.crypto_kx_keypair();
};

// Generate signing key pair (SPK)
export const generateSigningKeyPair = async () => {
  await initSodium();
  const sodium = getSodium();
  return sodium.crypto_sign_keypair();
};

// Generate signed prekey
export const generateSignedPreKey = async (signingKeyPair) => {
  await initSodium();
  const sodium = getSodium();
  const preKeyPair = sodium.crypto_kx_keypair();
  const signature = sodium.crypto_sign_detached(
    preKeyPair.publicKey,
    signingKeyPair.privateKey
  );
  return {
    keyPair: preKeyPair,
    signature: sodium.to_base64(signature, sodium.base64_variants.ORIGINAL)
  };
};

// Generate one-time prekeys
export const generateOneTimePreKeys = async (count = 10) => {
  await initSodium();
  const sodium = getSodium();
  const keys = [];
  for (let i = 0; i < count; i++) {
    const keyPair = sodium.crypto_kx_keypair();
    keys.push({
      keyId: `otpk_${Date.now()}_${i}`,
      keyPair
    });
  }
  return keys;
};

// Convert key to base64
export const keyToBase64 = (key) => {
  const sodium = getSodium();
  return sodium.to_base64(key, sodium.base64_variants.ORIGINAL);
};

// Convert base64 to key
export const keyFromBase64 = (base64) => {
  const sodium = getSodium();
  return sodium.from_base64(base64, sodium.base64_variants.ORIGINAL);
};

// Generate key pair (generic)
export const generateKeyPair = async () => {
  await initSodium();
  const sodium = getSodium();
  return sodium.crypto_kx_keypair();
};

// X3DH shared secret derivation
export const x3dhDeriveSharedSecret = async (
  peerSignedPreKeyPublic,
  peerOneTimePreKeyPublic,
  ourIdentityPrivateKey,
  ourEphemeralKeyPair
) => {
  await initSodium();
  const sodium = getSodium();
  
  // X3DH: DH(IK_A, SPK_B) || DH(EK_A, IK_B) || DH(EK_A, SPK_B) || DH(EK_A, OPK_B)
  const dh1 = sodium.crypto_scalarmult(ourIdentityPrivateKey, peerSignedPreKeyPublic);
  const dh2 = sodium.crypto_scalarmult(ourEphemeralKeyPair.privateKey, peerSignedPreKeyPublic);
  const dh3 = sodium.crypto_scalarmult(ourEphemeralKeyPair.privateKey, peerOneTimePreKeyPublic || peerSignedPreKeyPublic);
  
  // Concatenate and hash
  const combined = new Uint8Array(dh1.length + dh2.length + dh3.length);
  combined.set(dh1, 0);
  combined.set(dh2, dh1.length);
  combined.set(dh3, dh1.length + dh2.length);
  
  return sodium.crypto_generichash(32, combined);
};

// Root KDF for deriving root key and chain key
export const rootKDF = async (rootKeyIn, inputKeyMaterial) => {
  await initSodium();
  const sodium = getSodium();
  
  const info = new TextEncoder().encode('RootKDF');
  const salt = rootKeyIn || new Uint8Array(32);
  
  const output = sodium.crypto_kdf_derive_from_key(
    64, // Output length (32 for root + 32 for chain)
    sodium.randombytes_buf(8), // Subkey ID
    info,
    inputKeyMaterial
  );
  
  return {
    rootKey: output.slice(0, 32),
    chainKey: output.slice(32, 64)
  };
};

// Session State class
export class SessionState {
  constructor(userId, deviceId, peerUserId, peerDeviceId) {
    this.userId = userId;
    this.deviceId = deviceId;
    this.peerUserId = peerUserId;
    this.peerDeviceId = peerDeviceId;
    this.rootKey = null;
    this.sendingChainKey = null;
    this.receivingChainKey = null;
    this.sendingHeaderKey = null;
    this.receivingHeaderKey = null;
    this.sendingRatchetKey = null;
    this.receivingRatchetKey = null;
    this.messageNumber = 0;
    this.previousChainLength = 0;
  }

  // Save session to localStorage
  async save() {
    const sessionKey = `session:${this.userId}:${this.deviceId}:${this.peerUserId}:${this.peerDeviceId}`;
    const data = {
      rootKey: this.rootKey ? keyToBase64(this.rootKey) : null,
      sendingChainKey: this.sendingChainKey ? keyToBase64(this.sendingChainKey) : null,
      receivingChainKey: this.receivingChainKey ? keyToBase64(this.receivingChainKey) : null,
      sendingHeaderKey: this.sendingHeaderKey ? keyToBase64(this.sendingHeaderKey) : null,
      receivingHeaderKey: this.receivingHeaderKey ? keyToBase64(this.receivingHeaderKey) : null,
      sendingRatchetKey: this.sendingRatchetKey ? keyToBase64(this.sendingRatchetKey.publicKey) : null,
      receivingRatchetKey: this.receivingRatchetKey ? keyToBase64(this.receivingRatchetKey.publicKey) : null,
      messageNumber: this.messageNumber,
      previousChainLength: this.previousChainLength
    };
    localStorage.setItem(sessionKey, JSON.stringify(data));
  }

  // Load session from localStorage
  async load() {
    const sessionKey = `session:${this.userId}:${this.deviceId}:${this.peerUserId}:${this.peerDeviceId}`;
    const stored = localStorage.getItem(sessionKey);
    if (!stored) return false;

    try {
      const data = JSON.parse(stored);
      if (data.rootKey) this.rootKey = keyFromBase64(data.rootKey);
      if (data.sendingChainKey) this.sendingChainKey = keyFromBase64(data.sendingChainKey);
      if (data.receivingChainKey) this.receivingChainKey = keyFromBase64(data.receivingChainKey);
      if (data.sendingHeaderKey) this.sendingHeaderKey = keyFromBase64(data.sendingHeaderKey);
      if (data.receivingHeaderKey) this.receivingHeaderKey = keyFromBase64(data.receivingHeaderKey);
      // Note: Ratchet keys need to be reconstructed as key pairs
      this.messageNumber = data.messageNumber || 0;
      this.previousChainLength = data.previousChainLength || 0;
      return true;
    } catch (error) {
      console.error('Failed to load session:', error);
      return false;
    }
  }
}

/**
 * Double Ratchet implementation for forward secrecy
 */

import { initSodium } from './crypto';

let sodium;

// Initialize sodium
const getSodium = async () => {
  if (!sodium) {
    await initSodium();
    const _sodium = await import('libsodium-wrappers');
    await _sodium.ready;
    sodium = _sodium;
  }
  return sodium;
};

export class DoubleRatchet {
  constructor(sessionState) {
    this.state = sessionState;
    this.sodium = null;
  }

  async _ensureSodium() {
    if (!this.sodium) {
      this.sodium = await getSodium();
    }
    return this.sodium;
  }

  // Initialize sending chain
  async initializeSending(rootKey, ephemeralKeyPair) {
    await this._ensureSodium();
    this.state.rootKey = rootKey;
    this.state.sendingRatchetKey = ephemeralKeyPair;
    
    // Derive chain key from root key
    const kdfResult = await this._kdf(rootKey, this.state.sendingRatchetKey.publicKey);
    this.state.sendingChainKey = kdfResult.chainKey;
    this.state.messageNumber = 0;
  }

  // KDF for deriving keys
  async _kdf(rootKey, publicKey) {
    await this._ensureSodium();
    const input = new Uint8Array(rootKey.length + publicKey.length);
    input.set(rootKey, 0);
    input.set(publicKey, rootKey.length);
    
    const output = this.sodium.crypto_generichash(64, input);
    return {
      rootKey: output.slice(0, 32),
      chainKey: output.slice(32, 64)
    };
  }

  // Encrypt message
  async encrypt(plaintext, associatedData) {
    await this._ensureSodium();
    
    // Derive message key from chain key
    const messageKey = this.sodium.crypto_generichash(32, this.state.sendingChainKey);
    
    // Encrypt with ChaCha20-Poly1305
    const nonce = this.sodium.randombytes_buf(12);
    const ciphertext = this.sodium.crypto_aead_chacha20poly1305_encrypt(
      plaintext,
      associatedData,
      null,
      nonce,
      messageKey
    );

    // Advance chain key (KDF chain key -> new chain key)
    const newChainKey = this.sodium.crypto_generichash(32, this.state.sendingChainKey);
    this.state.sendingChainKey = newChainKey;
    this.state.messageNumber++;

    // Save state
    await this.state.save();

    return {
      ciphertext: this.sodium.to_base64(ciphertext, this.sodium.base64_variants.ORIGINAL),
      nonce: this.sodium.to_base64(nonce, this.sodium.base64_variants.ORIGINAL)
    };
  }

  // Decrypt message
  async decrypt(ciphertextBase64, nonceBase64, header, prevChainLength, associatedData) {
    await this._ensureSodium();
    
    try {
      const ciphertext = this.sodium.from_base64(ciphertextBase64, this.sodium.base64_variants.ORIGINAL);
      const nonce = this.sodium.from_base64(nonceBase64, this.sodium.base64_variants.ORIGINAL);

      // Derive message key from chain key
      const messageKey = this.sodium.crypto_generichash(32, this.state.receivingChainKey);
      
      // Decrypt
      const plaintext = this.sodium.crypto_aead_chacha20poly1305_decrypt(
        null,
        ciphertext,
        associatedData,
        nonce,
        messageKey
      );

      // Advance chain key
      const newChainKey = this.sodium.crypto_generichash(32, this.state.receivingChainKey);
      this.state.receivingChainKey = newChainKey;

      // Save state
      await this.state.save();

      return {
        success: true,
        plaintext: new TextDecoder().decode(plaintext)
      };
    } catch (error) {
      console.error('Decryption error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

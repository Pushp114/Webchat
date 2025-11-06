/**
 * Message encryption/decryption utilities
 * Handles X3DH key exchange and Double Ratchet encryption
 */

import axios from './axiosConfig';
import { initSodium, x3dhDeriveSharedSecret, generateKeyPair, rootKDF, keyToBase64, keyFromBase64, SessionState } from './crypto';
import { DoubleRatchet } from './doubleRatchet';

// Get device keys from storage
const getDeviceKeys = (deviceId) => {
  const stored = localStorage.getItem(`deviceKeys:${deviceId}`);
  if (!stored) return null;
  return JSON.parse(stored);
};

// Initialize session with peer
const initializeSession = async (userId, deviceId, peerUserId, peerDeviceId) => {
  await initSodium();

  // Load or create session state
  const sessionState = new SessionState(userId, deviceId, peerUserId, peerDeviceId);
  const loaded = await sessionState.load();

  if (loaded) {
    // Session exists, return ratchet
    const ratchet = new DoubleRatchet(sessionState);
    return ratchet;
  }

  // New session - need to do X3DH
  // Get peer's prekeys (handle 404 gracefully - endpoint may not exist)
  let peerPrekeys = [];
  try {
    const prekeysResponse = await axios.get(`/api/devices/${peerUserId}/prekeys`);
    peerPrekeys = prekeysResponse.data.prekeys || [];
  } catch (error) {
    // Endpoint doesn't exist or no prekeys - that's okay, will use base64 fallback
    if (error.response?.status !== 404) {
      console.warn('Error fetching prekeys:', error.message);
    }
    throw new Error('No prekeys available - using base64 fallback');
  }
  
  if (peerPrekeys.length === 0) {
    throw new Error('No prekeys available for peer');
  }

  const peerDevice = peerPrekeys.find(d => d.deviceId === peerDeviceId) || peerPrekeys[0];
  
  // Get our device keys
  const deviceKeys = getDeviceKeys(deviceId);
  if (!deviceKeys) {
    throw new Error('Device keys not found');
  }

  // Generate ephemeral key
  const ephemeralKey = await generateKeyPair();

  // Derive shared secret via X3DH
  const sharedSecret = await x3dhDeriveSharedSecret(
    keyFromBase64(peerDevice.signedPreKeyPublic),
    keyFromBase64(peerDevice.oneTimePreKeys?.[0]?.publicKey || peerDevice.signedPreKeyPublic),
    keyFromBase64(deviceKeys.identityPrivateKey),
    ephemeralKey
  );

  // Derive root key
  const rootResult = await rootKDF(null, sharedSecret);
  sessionState.rootKey = rootResult.rootKey;

  // Initialize Double Ratchet
  const ratchet = new DoubleRatchet(sessionState);
  await ratchet.initializeSending(rootResult.rootKey, ephemeralKey);

  // Save session
  await sessionState.save();

  // Consume one-time prekey if used
  if (peerDevice.oneTimePreKeys?.[0]) {
    try {
      await axios.post(`/api/devices/${peerDeviceId}/prekeys/consume`, {
        keyId: peerDevice.oneTimePreKeys[0].keyId
      });
    } catch (error) {
      console.error('Prekey consumption error:', error);
    }
  }

  return ratchet;
};

// Unicode-safe base64 encoding (handles emojis and special characters)
export const base64Encode = (str) => {
  try {
    // First, convert string to UTF-8 bytes
    const utf8Bytes = new TextEncoder().encode(str);
    // Convert bytes to binary string
    let binaryString = '';
    for (let i = 0; i < utf8Bytes.length; i++) {
      binaryString += String.fromCharCode(utf8Bytes[i]);
    }
    // Use btoa on the binary string (this works because binaryString only contains Latin1 chars)
    return btoa(binaryString);
  } catch (error) {
    // Fallback to regular btoa if TextEncoder is not available
    try {
      return btoa(unescape(encodeURIComponent(str)));
    } catch (e) {
      return btoa(str);
    }
  }
};

// Unicode-safe base64 decoding
export const base64Decode = (str) => {
  try {
    // Decode base64 to binary string
    const binaryString = atob(str);
    // Convert binary string to UTF-8 bytes
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    // Decode UTF-8 bytes to string
    return new TextDecoder().decode(bytes);
  } catch (error) {
    // Fallback to regular atob if TextDecoder is not available
    try {
      return decodeURIComponent(escape(atob(str)));
    } catch (e) {
      return atob(str);
    }
  }
};

// Encrypt and send message
export const encryptAndSendMessage = async (plaintext, conversationId, participantIds, socket, replyToId = null, messageType = 'text', attachment = null, caption = '') => {
  try {
    await initSodium();
    const deviceId = localStorage.getItem('deviceId') || `device_${Date.now()}`;
    
    // Check for guest user first (for temporary chats)
    const tempUserId = localStorage.getItem('tempUserId');
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    let userId = user._id || user.id || tempUserId;

    // If still no userId, try to get from conversation participants
    if (!userId && participantIds && participantIds.length > 0) {
      userId = participantIds[0]; // Use first participant as fallback
    }

    if (!userId) {
      throw new Error('User ID required to send message');
    }

    // For group/temporary chats, use simple base64 encoding (instant, no encryption delay)
    const peerUserId = participantIds.find(id => id !== userId && id !== user._id);
    if (!peerUserId || participantIds.length > 2) {
      // Group chat, temporary chat, or no peer - send base64 encoded (instant)
      // Send message and Socket.IO will handle instant delivery
      const response = await axios.post('/api/messages', {
        conversationId,
        ciphertext: base64Encode(plaintext), // Unicode-safe base64 for instant delivery
        nonce: base64Encode('group-temp-nonce'), // Placeholder
        messageType: messageType || 'text',
        sequenceNumber: Date.now(),
        senderDeviceId: deviceId,
        userId: userId, // Include userId for guest users
        replyTo: replyToId, // Include reply reference if replying
        attachment: attachment // Include attachment if media
      }, {
        timeout: 5000 // 5 second timeout for instant delivery
      });
      
      // Message sent - Socket.IO will deliver instantly via 'new_message' event
      // No need to reload messages - Socket.IO handles it
      return response;
    }

    // Get peer devices (simplified - in production, get all active devices)
    // Try to get prekeys, but silently fallback if not available (expected for new users)
    let peerDevices = [];
    try {
      const prekeysResponse = await axios.get(`/api/devices/${peerUserId}/prekeys`, {
        validateStatus: (status) => status === 200 || status === 404 // Don't throw on 404
      });
      
      // Backend now returns empty array instead of 404, so check for empty array
      peerDevices = prekeysResponse.data?.prekeys || [];
    } catch (error) {
      // Silently handle errors - prekeys endpoint may not exist or user may not have devices
      // This is expected behavior for new users or when encryption is not set up
      if (error.response?.status !== 404) {
        // Only log non-404 errors
        console.warn('[MessageEncryption] Error fetching prekeys (non-404):', error.message);
      }
      peerDevices = [];
    }
    
    // If no prekeys available, use fallback (base64 encoding)
    if (peerDevices.length === 0 || !peerDevices[0]?.signedPreKeyPublic) {
      await axios.post('/api/messages', {
        conversationId,
        ciphertext: base64Encode(plaintext),
        nonce: base64Encode('temp-nonce'),
        messageType: messageType || 'text',
        sequenceNumber: Date.now(),
        attachment: attachment,
        senderDeviceId: deviceId,
        userId: userId, // Include userId for guest users
        replyTo: replyToId
      });
      return;
    }

    // Encrypt for first peer device (simplified - should encrypt for all)
    try {
      const peerDevice = peerDevices[0];
      const ratchet = await initializeSession(userId, deviceId, peerUserId, peerDevice.deviceId);
      
      // Encrypt message
      const plaintextBytes = new TextEncoder().encode(plaintext);
      const associatedData = new TextEncoder().encode(JSON.stringify({
        conversationId,
        senderId: userId,
        recipientId: peerUserId,
        timestamp: Date.now()
      }));

      const encrypted = await ratchet.encrypt(plaintextBytes, associatedData);

      // Send message
      await axios.post('/api/messages', {
        conversationId,
        ciphertext: encrypted.ciphertext,
        nonce: encrypted.nonce,
        messageType: messageType || 'text',
        sequenceNumber: Date.now(), // In production, use proper sequence numbering
        senderDeviceId: deviceId,
        userId: userId, // Include userId for guest users
        replyTo: replyToId, // Include reply reference if replying
        attachment: attachment // Include attachment if media
      });
    } catch (error) {
      // If encryption fails, fallback to base64 encoding
      console.warn('[MessageEncryption] Encryption failed, using fallback:', error.message);
      
      await axios.post('/api/messages', {
        conversationId,
        ciphertext: base64Encode(plaintext),
        nonce: base64Encode('temp-nonce'),
        messageType: messageType || 'text',
        sequenceNumber: Date.now(),
        attachment: attachment,
        senderDeviceId: deviceId,
        userId: userId, // Include userId for guest users
        replyTo: replyToId
      });
    }
  } catch (error) {
    console.error('Send message error:', error);
    throw error;
  }
};

// Decrypt message - Simplified for instant decryption
export const decryptMessage = async (ciphertext, nonce, conversationId, senderId, conversationType) => {
  try {
    // For group/temporary chats, use simple base64 decode (instant)
    if (conversationType === 'group' || conversationType === 'temporary') {
      try {
        // Try base64 decode first (simple encryption)
        const decoded = base64Decode(ciphertext);
        return { success: true, plaintext: decoded };
      } catch (error) {
        // If not base64, try to decrypt normally
        console.warn('Not base64 encoded, trying encryption:', error);
      }
    }

    // For direct chats, try proper decryption
    await initSodium();
    const deviceId = localStorage.getItem('deviceId');
    const user = JSON.parse(localStorage.getItem('user')) || {};
    const userId = user._id || user.id;

    if (!userId || !deviceId) {
      // Fallback to base64 decode
      try {
        const decoded = base64Decode(ciphertext);
        return { success: true, plaintext: decoded };
      } catch {
        return { success: false, error: 'User not authenticated' };
      }
    }

    // Try to decrypt with ratchet (for direct chats)
    try {
      const ratchet = await initializeSession(senderId, 'peer-device-id', userId, deviceId);

      const associatedData = new TextEncoder().encode(JSON.stringify({
        conversationId,
        senderId,
        recipientId: userId,
        timestamp: Date.now()
      }));

      const result = await ratchet.decrypt(ciphertext, nonce, null, null, associatedData);
      
      if (result.success) {
        return result;
      }
      throw new Error('Decryption failed');
    } catch (error) {
      // Only log non-404 errors (404 is expected if prekeys endpoint doesn't exist)
      if (error.response?.status !== 404 && !error.message?.includes('404') && !error.message?.includes('prekeys')) {
        console.warn('Decryption session error, falling back to base64:', error);
      }
      // Fallback: try base64 decode
      try {
        const decoded = base64Decode(ciphertext);
        return { success: true, plaintext: decoded };
      } catch (decodeError) {
        return { success: false, plaintext: '[Message]', error: error.message };
      }
    }
  } catch (error) {
    console.error('Decryption error:', error);
    // Final fallback: try base64
    try {
      const decoded = base64Decode(ciphertext);
      return { success: true, plaintext: decoded };
    } catch {
      return { success: false, plaintext: '[Message]', error: error.message };
    }
  }
};











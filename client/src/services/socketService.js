import { io } from 'socket.io-client';

let socket = null;

/**
 * Initialize Socket.IO connection
 */
export const initializeSocket = (userId, token = null, guestUserId = null) => {
  if (socket && socket.connected) {
    return socket;
  }

  const auth = {};
  if (token) auth.token = token;
  if (guestUserId) auth.guestUserId = guestUserId;

  socket = io(import.meta.env.VITE_API_URL || 'http://localhost:5000', {
    auth,
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    withCredentials: true
  });

  socket.on('connect', () => {
    console.log('✅ Socket connected');
    if (userId || guestUserId) {
      socket.emit('user-connected', userId || guestUserId);
    }
  });

  socket.on('disconnect', (reason) => {
    console.log('❌ Socket disconnected:', reason);
  });

  socket.on('connect_error', (error) => {
    console.error('Socket connection error:', error);
  });

  return socket;
};

/**
 * Get current socket instance
 */
export const getSocket = () => socket;

/**
 * Disconnect socket
 */
export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};

/**
 * Socket event listeners setup
 */
export const setupSocketListeners = (handlers = {}) => {
  if (!socket) return;

  // Remove existing listeners to prevent duplicates
  const events = [
    'receive-message',
    'message-status-update',
    'user-typing',
    'user-status',
    'message-deleted',
    'message-edited',
    'conversation-updated',
    'new_message',
    'message_delivery_status'
  ];

  events.forEach(event => {
    socket.off(event);
  });

  // Setup new listeners
  if (handlers.onMessage) {
    socket.on('receive-message', handlers.onMessage);
    socket.on('new_message', handlers.onMessage);
  }

  if (handlers.onMessageStatus) {
    socket.on('message-status-update', handlers.onMessageStatus);
    socket.on('message_delivery_status', handlers.onMessageStatus);
  }

  if (handlers.onTyping) {
    socket.on('user-typing', handlers.onTyping);
  }

  if (handlers.onUserStatus) {
    socket.on('user-status', handlers.onUserStatus);
  }

  if (handlers.onMessageDeleted) {
    socket.on('message-deleted', handlers.onMessageDeleted);
  }

  if (handlers.onMessageEdited) {
    socket.on('message-edited', handlers.onMessageEdited);
  }

  if (handlers.onConversationUpdated) {
    socket.on('conversation-updated', handlers.onConversationUpdated);
  }
};

/**
 * Emit events
 */
export const emitSendMessage = (data) => {
  if (!socket) return;
  socket.emit('send-message', data);
};

export const emitTyping = (conversationId, userId, isTyping) => {
  if (!socket) return;
  socket.emit('typing', { conversationId, userId, isTyping });
};

export const emitJoinConversation = (conversationId) => {
  if (!socket) return;
  socket.emit('join_conversation', conversationId);
};

export const emitLeaveConversation = (conversationId) => {
  if (!socket) return;
  socket.emit('leave_conversation', conversationId);
};

export const emitMessageRead = (messageId, conversationId) => {
  if (!socket) return;
  socket.emit('message-read', { messageId, conversationId });
};




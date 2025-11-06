import { create } from 'zustand';

export const useChatStore = create((set, get) => ({
  // State
  conversations: [],
  currentConversation: null,
  messages: {}, // { conversationId: [messages] }
  onlineUsers: new Map(),
  typingUsers: new Map(), // { conversationId: Set of userIds }
  loading: false,
  error: null,
  unreadCounts: {}, // { conversationId: count }

  // Actions - Conversations
  setConversations: (conversations) => set({ conversations }),
  addConversation: (conversation) => set((state) => ({
    conversations: [...state.conversations, conversation]
  })),
  updateConversation: (conversationId, updates) => set((state) => ({
    conversations: state.conversations.map(c =>
      c._id === conversationId ? { ...c, ...updates } : c
    )
  })),
  removeConversation: (conversationId) => set((state) => ({
    conversations: state.conversations.filter(c => c._id !== conversationId)
  })),
  setCurrentConversation: (conv) => set({ currentConversation: conv }),

  // Actions - Messages
  setMessages: (conversationId, msgs) => set((state) => ({
    messages: { ...state.messages, [conversationId]: msgs }
  })),
  addMessage: (conversationId, msg) => set((state) => {
    const existing = state.messages[conversationId] || [];
    // Check for duplicates
    const exists = existing.some(m => m._id === msg._id);
    if (exists) return state;
    
    return {
      messages: {
        ...state.messages,
        [conversationId]: [...existing, msg]
      }
    };
  }),
  updateMessage: (conversationId, messageId, updates) => set((state) => {
    const msgs = state.messages[conversationId] || [];
    return {
      messages: {
        ...state.messages,
        [conversationId]: msgs.map(m =>
          m._id === messageId ? { ...m, ...updates } : m
        )
      }
    };
  }),
  deleteMessage: (conversationId, messageId) => set((state) => {
    const msgs = state.messages[conversationId] || [];
    return {
      messages: {
        ...state.messages,
        [conversationId]: msgs.filter(m => m._id !== messageId)
      }
    };
  }),
  clearMessages: (conversationId) => set((state) => {
    const updated = { ...state.messages };
    delete updated[conversationId];
    return { messages: updated };
  }),

  // Actions - Online Users
  setOnlineUsers: (usersMap) => {
    const map = new Map(usersMap);
    set({ onlineUsers: map });
  },
  setUserOnline: (userId, isOnline, lastSeen = null) => set((state) => {
    const map = new Map(state.onlineUsers);
    map.set(userId, { isOnline, lastSeen: lastSeen || new Date() });
    return { onlineUsers: map };
  }),
  getUserOnlineStatus: (userId) => {
    const map = get().onlineUsers;
    return map.get(userId) || { isOnline: false, lastSeen: null };
  },

  // Actions - Typing Users
  setTypingUser: (conversationId, userId, isTyping) => set((state) => {
    const map = new Map(state.typingUsers);
    if (!map.has(conversationId)) {
      map.set(conversationId, new Set());
    }
    const users = map.get(conversationId);
    if (isTyping) {
      users.add(userId);
    } else {
      users.delete(userId);
    }
    return { typingUsers: map };
  }),
  getTypingUsers: (conversationId) => {
    const map = get().typingUsers;
    return Array.from(map.get(conversationId) || []);
  },
  clearTyping: (conversationId) => set((state) => {
    const map = new Map(state.typingUsers);
    map.delete(conversationId);
    return { typingUsers: map };
  }),

  // Actions - Unread Counts
  setUnreadCount: (conversationId, count) => set((state) => ({
    unreadCounts: { ...state.unreadCounts, [conversationId]: count }
  })),
  incrementUnread: (conversationId) => set((state) => ({
    unreadCounts: {
      ...state.unreadCounts,
      [conversationId]: (state.unreadCounts[conversationId] || 0) + 1
    }
  })),
  clearUnread: (conversationId) => set((state) => {
    const updated = { ...state.unreadCounts };
    delete updated[conversationId];
    return { unreadCounts: updated };
  }),

  // Actions - Loading & Error
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),

  // Actions - Reset
  resetChat: () => set({
    messages: {},
    currentConversation: null,
    typingUsers: new Map()
  }),
  resetAll: () => set({
    conversations: [],
    currentConversation: null,
    messages: {},
    onlineUsers: new Map(),
    typingUsers: new Map(),
    loading: false,
    error: null,
    unreadCounts: {}
  })
}));




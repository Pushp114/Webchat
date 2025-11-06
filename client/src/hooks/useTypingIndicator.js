import { useEffect, useRef } from 'react';
import { useChatStore } from '../store/chatStore';
import { emitTyping } from '../services/socketService';

/**
 * Hook to handle typing indicators
 */
export const useTypingIndicator = (conversationId, userId) => {
  const typingTimeoutRef = useRef(null);
  const { getTypingUsers } = useChatStore();

  const startTyping = () => {
    if (!conversationId || !userId) return;
    
    emitTyping(conversationId, userId, true);
    
    // Clear existing timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    
    // Stop typing after 3 seconds of inactivity
    typingTimeoutRef.current = setTimeout(() => {
      stopTyping();
    }, 3000);
  };

  const stopTyping = () => {
    if (!conversationId || !userId) return;
    
    emitTyping(conversationId, userId, false);
    
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopTyping();
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [conversationId, userId]);

  const typingUsers = conversationId ? getTypingUsers(conversationId) : [];

  return {
    startTyping,
    stopTyping,
    typingUsers,
    isTyping: typingUsers.length > 0
  };
};




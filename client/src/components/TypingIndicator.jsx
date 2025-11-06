import React from 'react';
import { useChatStore } from '../store/chatStore';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';

const TypingIndicator = ({ conversationId }) => {
  const chatStore = useChatStore();
  const { user } = useAuth();
  const { conversations } = useChat();
  const currentUserId = user?._id || user?.id;

  if (!conversationId) return null;

  const typingUserIds = chatStore.getTypingUsers(conversationId);
  
  // Filter out current user
  const otherTypingUsers = typingUserIds.filter(id => id !== currentUserId);

  if (otherTypingUsers.length === 0) return null;

  // Get user names from conversation participants
  const conversation = conversations.find(c => c._id === conversationId);
  const typingNames = otherTypingUsers.map(userId => {
    if (conversation?.participants) {
      const participant = conversation.participants.find(p => {
        const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
        return participantUserId && participantUserId === userId?.toString();
      });
      
      if (participant) {
        // Priority: guestName > name (registered) > displayName > accountCode
        if (participant.guestName && participant.guestName.trim()) {
          return participant.guestName;
        }
        
        // Check if user is populated (object) or just ObjectId
        if (participant.user && typeof participant.user === 'object') {
          // User is already populated (could be full object or just _id)
          if (participant.user._id || participant.user.name || participant.user.displayName) {
            const user = participant.user;
            // Priority: name > displayName > accountCode
            if (user.name && user.name.trim()) return user.name;
            if (user.displayName && user.displayName.trim()) return user.displayName;
            if (user.accountCode && user.accountCode.trim()) return user.accountCode;
          }
        }
        
        // If user is ObjectId, it means participant wasn't properly populated
        // This shouldn't happen, but we'll return a fallback
        console.warn('[TypingIndicator] User not populated for participant:', participant);
      }
    }
    
    // Last resort fallback: show userId token (should rarely happen)
    return userId ? `User ${userId.toString().slice(-6)}` : 'User';
  });

  const displayText = typingNames.length === 1 
    ? `${typingNames[0]} is typing...`
    : `${typingNames.length} people are typing...`;

  return (
    <div className="flex items-center gap-2 px-4 py-2 text-xs italic">
      <div className="flex gap-1">
        <span className="w-2 h-2 bg-green-600 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
        <span className="w-2 h-2 bg-green-600 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
        <span className="w-2 h-2 bg-green-600 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
      </div>
      <span className="font-medium" style={{ color: '#15803d' }}>{displayText}</span>
    </div>
  );
};

export default TypingIndicator;

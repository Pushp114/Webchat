import React, { useState, useEffect, useRef } from 'react';
import { format, formatDistanceToNow, isToday, isYesterday, isSameDay, isSameYear } from 'date-fns';
import { FiBookmark, FiSearch } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';
import { useChatStore } from '../store/chatStore';
import ConversationActions from './ConversationActions';
import MarkUnreadButton from './MarkUnreadButton';

const ConversationList = ({ showArchived = false, onToggleArchived = null }) => {
  const { conversations, activeConversation, setActiveConversation, loadMessages, messages, setConversations } = useChat();
  const { user } = useAuth();
  const { socket } = useSocket();
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef(null);
  const [onlineStatus, setOnlineStatus] = useState({}); // Track online status per userId
  
  // Check for guest user (temporary chat)
  const tempUserId = localStorage.getItem('tempUserId');
  const tempUserName = localStorage.getItem('tempUserName');
  const effectiveUser = user || (tempUserId ? {
    _id: tempUserId,
    id: tempUserId,
    displayName: tempUserName || 'Guest',
    accountCode: `guest_${tempUserId.slice(-6)}`,
    isGuest: true
  } : null);
  
  // Check if conversation has new messages (not currently open) - improved logic
  const hasNewMessages = (conversation) => {
    if (activeConversation?._id === conversation._id) return false; // Currently open
    
    // Use unreadCount from conversation if available (more reliable)
    const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
    const unreadCount = conversation.unreadCount?.get?.(currentUserId) || 0;
    if (unreadCount > 0) return true;
    
    // Fallback: Check last message delivery status
    const conversationMessages = messages[conversation._id] || [];
    if (conversationMessages.length === 0) return false;
    
    const lastMessage = conversationMessages[conversationMessages.length - 1];
    const isOwnMessage = lastMessage?.senderId?._id?.toString() === currentUserId || 
                        lastMessage?.senderId?.toString() === currentUserId;
    
    // If not own message and no delivery status read, it's new
    return !isOwnMessage && !lastMessage?.deliveryStatus?.read;
  };
  
  // Get timeline text (X minutes ago, sent/received)
  const getTimelineText = (conversation) => {
    if (!conversation.lastMessage?.timestamp) {
      if (conversation.updatedAt) {
        return formatDistanceToNow(new Date(conversation.updatedAt), { addSuffix: true });
      }
      return null;
    }
    
    const messageDate = new Date(conversation.lastMessage.timestamp);
    const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
    
    // Check if last message is from current user
    const lastMsgInChat = messages[conversation._id]?.[messages[conversation._id]?.length - 1];
    const isFromMe = lastMsgInChat?.senderId?._id?.toString() === currentUserId ||
                    lastMsgInChat?.senderId?.toString() === currentUserId;
    
    const timeAgo = formatDistanceToNow(messageDate, { addSuffix: true });
    return isFromMe ? `Sent ${timeAgo}` : `Received ${timeAgo}`;
  };

  const handleConversationClick = async (conversation) => {
    try {
      // Reload conversation to ensure participants are fully populated
      const response = await axios.get(`/api/conversations/${conversation._id}`);
      setActiveConversation(response.data.conversation);
      await loadMessages(conversation._id);
    } catch (error) {
      console.error('Error loading conversation:', error);
      // Fallback to original conversation if reload fails
      setActiveConversation(conversation);
      await loadMessages(conversation._id);
    }
  };

  // Filter conversations to show only frequently/recently chatted
  // Show conversations with messages or updated in last 30 days
  const filteredConversations = React.useMemo(() => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    return conversations.filter(conv => {
      // Always show pinned
      const isPinned = conv.participants?.find(p => {
        const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
        const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
        return participantUserId === currentUserId;
      })?.pinned;
      if (isPinned) return true;
      
      // Show if has messages
      if (conv.lastMessage?.timestamp) {
        const lastMessageDate = new Date(conv.lastMessage.timestamp);
        return lastMessageDate >= thirtyDaysAgo;
      }
      
      // Show if updated recently
      if (conv.updatedAt) {
        const updatedDate = new Date(conv.updatedAt);
        return updatedDate >= thirtyDaysAgo;
      }
      
      return false;
    });
  }, [conversations, effectiveUser?._id]);

  const getConversationName = (conversation) => {
    // For temporary chats, show the name if available
    if (conversation.type === 'temporary' || conversation.type === 'group') {
      if (conversation.name && conversation.name.trim()) {
        return conversation.name;
      }
      // For temporary chats without name, show participants' guest names
      if (conversation.type === 'temporary' && conversation.participants) {
        const guestNames = conversation.participants
          .filter(p => p.guestName)
          .map(p => p.guestName)
          .filter(Boolean);
        if (guestNames.length > 0) {
          return guestNames.join(', ');
        }
      }
    }
    
    if (conversation.name && conversation.name.trim()) return conversation.name;
    
    if (conversation.type === 'direct') {
      if (!conversation.participants || !Array.isArray(conversation.participants)) {
        console.warn('[ConversationList] No participants array for conversation:', conversation._id);
        return 'Chat';
      }
      if (!effectiveUser || !effectiveUser._id) {
        // Try to get name from participants (guest names)
        const guestNames = conversation.participants
          .filter(p => p.guestName)
          .map(p => p.guestName)
          .filter(Boolean);
        if (guestNames.length > 0) {
          return guestNames.join(', ');
        }
        return 'Chat';
      }
      
      const currentUserId = effectiveUser._id.toString();
      const other = conversation.participants.find(p => {
        if (!p || !p.user) return false;
        const participantUserId = p.user._id?.toString() || p.user.id?.toString() || p.user?.toString();
        return participantUserId && participantUserId !== currentUserId;
      });
      
      if (!other || !other.user) {
        // Check for guestName in participant
        const guestParticipant = conversation.participants.find(p => p.guestName);
        if (guestParticipant && guestParticipant.guestName) {
          return guestParticipant.guestName;
        }
        return 'Friend';
      }
      
      // Priority: guestName > name (registered) > displayName > accountCode
      if (other.guestName && other.guestName.trim()) {
        return other.guestName;
      }
      
      const registeredName = other.user.name;
      const displayName = other.user.displayName;
      const accountCode = other.user.accountCode || other.user.code;
      
      if (registeredName && registeredName.trim()) return registeredName;
      if (displayName && displayName.trim()) return displayName;
      if (accountCode && accountCode.trim()) return accountCode;
      
      // Last resort: try to get name from user object directly
      if (other.user && typeof other.user === 'object' && other.user.name) {
        return other.user.name;
      }
      
      return 'Friend';
    }
    return conversation.name || 'Group Chat';
  };

  const getConversationAvatar = (conversation) => {
    // Check conversation avatar first
    if (conversation.avatar) {
      // Return full URL if it's a relative path
      return conversation.avatar.startsWith('http') 
        ? conversation.avatar 
        : `${window.location.origin}${conversation.avatar}`;
    }
    
    if (conversation.type === 'direct') {
      if (!conversation.participants || !Array.isArray(conversation.participants)) return '';
      if (!effectiveUser || !effectiveUser._id) return '';
      
      const currentUserId = effectiveUser._id.toString();
      const other = conversation.participants.find(p => {
        const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
        return participantUserId && participantUserId !== currentUserId;
      });
      const avatar = other?.user?.avatar || '';
      // Return full URL if it's a relative path
      return avatar && !avatar.startsWith('http') 
        ? `${window.location.origin}${avatar}` 
        : avatar;
    }
    return '';
  };

  const getUnreadCount = (conversation) => {
    const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
    const unread = conversation.unreadCount?.get?.(currentUserId) || 0;
    return unread > 0 ? unread : null;
  };

  // Filter archived/non-archived conversations and apply search
  const visibleConversations = React.useMemo(() => {
    let filtered = filteredConversations.filter(conversation => {
      if (!conversation.participants || !Array.isArray(conversation.participants)) {
        return false; // Skip conversations without participants
      }
      
      const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
      if (!currentUserId) {
        return false; // Skip if no current user
      }
      
      const participant = conversation.participants.find(p => {
        const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
        return participantUserId && participantUserId === currentUserId;
      });
      
      if (!participant) {
        return false; // Skip if current user is not a participant
      }
      
      const isArchived = participant?.archived === true; // Explicitly check for true
      // If showArchived is true, show only archived. If false, show only non-archived
      return showArchived ? isArchived : !isArchived;
    });

    // Apply search filter if search query exists
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      filtered = filtered.filter(conversation => {
        const name = getConversationName(conversation).toLowerCase();
        const lastMessage = conversation.lastMessage?.preview?.toLowerCase() || '';
        return name.includes(query) || lastMessage.includes(query);
      });
    }

    return filtered;
  }, [filteredConversations, searchQuery, effectiveUser, showArchived]);

  // Listen for real-time online status updates
  useEffect(() => {
    if (!socket) return;

    const handleUserStatus = (data) => {
      console.log('[ConversationList] Received user_status:', data);
      setOnlineStatus(prev => ({
        ...prev,
        [data.userId]: {
          isOnline: data.isOnline,
          lastSeen: data.lastSeen || new Date()
        }
      }));

      // Update conversations state to reflect online status changes
      setConversations(prev => prev.map(conv => {
        const updatedParticipants = conv.participants?.map(p => {
          const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
          if (participantUserId === data.userId?.toString()) {
            return {
              ...p,
              user: {
                ...p.user,
                isOnline: data.isOnline,
                lastSeen: data.lastSeen || new Date()
              }
            };
          }
          return p;
        });
        return {
          ...conv,
          participants: updatedParticipants || conv.participants
        };
      }));
    };

    socket.on('user_status', handleUserStatus);
    return () => {
      socket.off('user_status', handleUserStatus);
    };
  }, [socket, setConversations]);

  // Auto-focus search on mount and handle keyboard shortcuts
  useEffect(() => {
    const handleKeyPress = (e) => {
      // If user starts typing (not in input/textarea) and no search query, focus search
      if (
        !e.target.matches('input, textarea, [contenteditable]') &&
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !searchQuery
      ) {
        searchInputRef.current?.focus();
        setSearchQuery(e.key);
        e.preventDefault();
      }
      // Escape to clear search
      else if (e.key === 'Escape' && searchQuery) {
        setSearchQuery('');
        searchInputRef.current?.blur();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [searchQuery]);

  return (
    <div className="flex-1 overflow-y-auto flex flex-col">
      {/* Instant Search Bar */}
      <div className="sticky top-0 z-10 bg-[#fdfaf5] border-b border-[#E8E4D8] px-3 py-2">
        <div className="relative">
          <FiSearch className="absolute left-2 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Type to search chats..."
            className="w-full pl-8 pr-2 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-[#1F1F1A] text-[#2C2416] dark:text-[#F9F8F4] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto">
        {visibleConversations.length === 0 ? (
          <div className="px-4 py-8 text-center text-[#6B6B5E] text-sm">
            {searchQuery 
              ? `No chats found for "${searchQuery}"` 
              : showArchived 
                ? 'No archived conversations' 
                : 'No conversations yet'}
          </div>
        ) : (
          visibleConversations.map((conversation) => {
        const isActive = activeConversation?._id === conversation._id;
        const unreadCount = getUnreadCount(conversation);
        
        return (
          <div
            key={conversation._id}
            onClick={(e) => {
              // Don't trigger conversation click if clicking on options menu
              if (!e.target.closest('.conversation-options')) {
                handleConversationClick(conversation);
              }
            }}
            className={`
              px-3 py-2.5 cursor-pointer border-b border-[#E8E4D8]
              hover:bg-[#f5e6b3]/20 transition-colors group relative rounded-lg mx-2 my-1
              ${isActive ? 'bg-[#f5e6b3]/30 shadow-subtle' : ''}
              ${hasNewMessages(conversation) ? 'bg-green-50 dark:bg-green-900/10 border-l-4 border-green-500' : ''}
            `}
          >
            <div className="flex items-center gap-2.5">
              {/* Compact Avatar with Online Indicator */}
              <div className="relative w-10 h-10 flex-shrink-0">
                <div className="w-10 h-10 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-xs font-medium shadow-subtle">
                  {getConversationAvatar(conversation) ? (
                    <img
                      src={getConversationAvatar(conversation)}
                      alt={getConversationName(conversation)}
                      className="w-full h-full rounded-full object-cover"
                      onError={(e) => {
                        e.target.style.display = 'none';
                        const parent = e.target.parentElement;
                        if (parent && !parent.querySelector('span')) {
                          const span = document.createElement('span');
                          span.textContent = getConversationName(conversation)[0]?.toUpperCase() || '?';
                          span.className = 'flex items-center justify-center w-full h-full';
                          parent.appendChild(span);
                        }
                      }}
                    />
                  ) : (
                    <span>{getConversationName(conversation)[0]?.toUpperCase() || '?'}</span>
                  )}
                </div>
              </div>

              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    {conversation.participants?.find(p => {
                      const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
                      const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
                      return participantUserId === currentUserId;
                    })?.pinned && (
                      <FiBookmark size={11} className="text-[#6B6B5E] flex-shrink-0" />
                    )}
                    <h3 className="text-sm font-medium text-[#2C2416] truncate">
                      {getConversationName(conversation)}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {/* Online/Active Status and Typing Indicator */}
                    {conversation.type === 'direct' && (() => {
                      const otherParticipant = conversation.participants?.find(p => {
                        const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
                        const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
                        return participantUserId && participantUserId !== currentUserId;
                      });
                      
                      if (!otherParticipant) return null;
                      
                      const otherUserId = otherParticipant.user?._id || otherParticipant.user?.id || otherParticipant.user;
                      const realTimeStatus = onlineStatus[otherUserId];
                      const isOnline = realTimeStatus?.isOnline !== undefined 
                        ? realTimeStatus.isOnline 
                        : (otherParticipant?.user?.isOnline === true);
                      
                      // Check if user is typing
                      const chatStore = useChatStore.getState();
                      const typingUsers = chatStore.getTypingUsers(conversation._id);
                      const isTyping = typingUsers.includes(otherUserId?.toString());
                      
                      return (
                        <div className="flex items-center gap-1.5">
                          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${
                            isOnline 
                              ? 'bg-green-500 animate-pulse' 
                              : 'bg-gray-400'
                          }`} title={isOnline ? 'Online' : 'Offline'} />
                          {isTyping && (
                            <span className="text-[10px] text-[#15803d] font-medium whitespace-nowrap">
                              typing...
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    {(() => {
                      const timelineText = getTimelineText(conversation);
                      if (!timelineText) return null;
                      
                      return (
                        <span className="text-xs text-[#6B6B5E] flex-shrink-0">
                          {timelineText}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-xs truncate flex-1 ${
                    hasNewMessages(conversation) 
                      ? 'text-green-600 dark:text-green-400 font-bold' 
                      : 'text-[#6B6B5E]'
                  }`}>
                    {(() => {
                      // Priority 1: Show preview if available (NEVER show timeline if preview exists)
                      if (conversation.lastMessage?.preview && conversation.lastMessage.preview.trim()) {
                        return conversation.lastMessage.preview;
                      }
                      
                      // Priority 2: Try to generate preview from lastMessage.messageId if exists
                      if (conversation.lastMessage?.messageId) {
                        const msg = conversation.lastMessage.messageId;
                        if (msg.messageType === 'image') return '🖼️ Image';
                        if (msg.messageType === 'video') return '🎥 Video';
                        if (msg.messageType === 'audio' || msg.messageType === 'voice_note') return '🎵 Audio';
                        if (msg.messageType === 'file') return '📎 File';
                        if (msg.messageType === 'location') return '📍 Location';
                        if (msg.messageType === 'contact') return '👤 Contact';
                        if (msg.messageType === 'sticker') return '😀 Sticker';
                        if (msg.ciphertext) {
                          try {
                            const plaintext = Buffer.from(msg.ciphertext, 'base64').toString('utf-8');
                            const preview = plaintext.substring(0, 50);
                            return preview.length > 50 ? preview + '...' : preview;
                          } catch (e) {
                            // Continue to fallback
                          }
                        }
                      }
                      
                      // Priority 3: Check if we have messages in memory
                      const conversationMessages = messages[conversation._id];
                      if (conversationMessages && conversationMessages.length > 0) {
                        const lastMsg = conversationMessages[conversationMessages.length - 1];
                        if (lastMsg.messageType === 'image') return '🖼️ Image';
                        if (lastMsg.messageType === 'video') return '🎥 Video';
                        if (lastMsg.messageType === 'audio' || lastMsg.messageType === 'voice_note') return '🎵 Audio';
                        if (lastMsg.messageType === 'file') return '📎 File';
                        if (lastMsg.messageType === 'location') return '📍 Location';
                        if (lastMsg.messageType === 'contact') return '👤 Contact';
                        if (lastMsg.messageType === 'sticker') return '😀 Sticker';
                        if (lastMsg.ciphertext) {
                          try {
                            const plaintext = Buffer.from(lastMsg.ciphertext, 'base64').toString('utf-8');
                            const preview = plaintext.substring(0, 50);
                            return preview.length > 50 ? preview + '...' : preview;
                          } catch (e) {
                            // Continue to fallback
                          }
                        }
                      }
                      
                      // Priority 4: Only show timeline as last resort if NO messages at all
                      if (conversation.updatedAt && (!conversationMessages || conversationMessages.length === 0)) {
                        const timelineText = getTimelineText(conversation);
                        return timelineText || 'Chat started';
                      }
                      
                      return 'No messages yet';
                    })()}
                  </p>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                    {unreadCount && unreadCount > 0 && (
                      <span className="bg-green-500 text-white text-xs font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center shadow-subtle">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                    {/* Options always visible - improved visibility */}
                    <div 
                      className="opacity-100 flex items-center gap-1 conversation-options"
                      onClick={(e) => {
                        e.stopPropagation(); // Prevent conversation click when clicking options
                      }}
                    >
                      <MarkUnreadButton conversation={conversation} />
                      <ConversationActions conversation={conversation} onShowGroupInfo={undefined} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
        })
        )}
      </div>
    </div>
  );
};

export default ConversationList;

















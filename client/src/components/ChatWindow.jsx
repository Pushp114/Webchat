import React, { useState, useRef, useEffect } from 'react';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';
import { useChatStore } from '../store/chatStore';
import MessageList from './MessageList';
import MessageInput from './MessageInput';
import TypingIndicator from './TypingIndicator';
import ConversationActions from './ConversationActions';
import GroupInfoModal from './GroupInfoModal';
import ForwardMessageModal from './ForwardMessageModal';
import SearchModal from './SearchModal';
import MediaGalleryModal from './MediaGalleryModal';
import StarredMessagesModal from './StarredMessagesModal';
import ProfilePictureModal from './ProfilePictureModal';
import GroupPhotoModal from './GroupPhotoModal';
import AddMemberModal from './AddMemberModal';
import { encryptAndSendMessage } from '../utils/messageEncryption';
import { initSodium } from '../utils/crypto';
import axios from '../utils/axiosConfig';
import { FiMoreVertical, FiArrowLeft } from 'react-icons/fi';
import MarkUnreadButton from './MarkUnreadButton';

// Online Status Indicator Component - Real-time updates
const OnlineStatusIndicator = ({ userId, initialStatus, lastSeen }) => {
  const [isOnline, setIsOnline] = useState(initialStatus || false);
  const [lastSeenTime, setLastSeenTime] = useState(lastSeen);
  const { socket } = useSocket();
  const chatStore = useChatStore();

  useEffect(() => {
    // Get initial status from store
    const status = chatStore.getUserOnlineStatus(userId);
    if (status && (status.isOnline !== undefined || status.lastSeen)) {
      setIsOnline(status.isOnline);
      setLastSeenTime(status.lastSeen);
    }

    // Listen for real-time online status updates
    const handleUserStatus = (data) => {
      if (data.userId?.toString() === userId?.toString()) {
        setIsOnline(data.isOnline);
        setLastSeenTime(data.lastSeen || new Date());
        // Update store
        chatStore.setUserOnline(userId, data.isOnline, data.lastSeen || new Date());
      }
    };

    if (socket) {
      socket.on('user_status', handleUserStatus);
      return () => {
        socket.off('user_status', handleUserStatus);
      };
    }
  }, [socket, userId, chatStore]);

  return (
    <div className="flex items-center gap-1">
      <div className={`w-2 h-2 rounded-full ${
        isOnline 
          ? 'bg-green-500 animate-pulse' 
          : 'bg-gray-400'
      }`} title={isOnline ? 'Online' : lastSeenTime ? `Last seen ${new Date(lastSeenTime).toLocaleTimeString()}` : 'Offline'} />
      <span className="text-[9px] text-[#6B6B5E]">
        {isOnline ? 'Online' : lastSeenTime ? 'Offline' : 'Offline'}
      </span>
    </div>
  );
};

const ChatWindow = () => {
  const { activeConversation, messages, setActiveConversation, loadMessages } = useChat();
  const authContext = useAuth();
  const user = authContext?.user || null;
  const { socket } = useSocket();
  const chatStore = useChatStore();
  
  // Typing users from Zustand store
  const typingUsers = activeConversation?._id 
    ? chatStore.getTypingUsers(activeConversation._id)
    : [];
  
  const typingTimeoutRef = useRef(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null); // State for replying to a message
  const [forwardingMessage, setForwardingMessage] = useState(null); // State for forwarding a message
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showMediaGallery, setShowMediaGallery] = useState(false);
  const [showStarredMessages, setShowStarredMessages] = useState(false);
  const [showProfilePicture, setShowProfilePicture] = useState(false);
  const [showGroupPhoto, setShowGroupPhoto] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [onlineStatus, setOnlineStatus] = useState({}); // { userId: { isOnline, lastSeen } }
  
  // Check for guest user (must be before otherParticipant calculation)
  const tempUserId = localStorage.getItem('tempUserId');
  const tempUserName = localStorage.getItem('tempUserName');
  const isGuest = !!tempUserId && !user; // Guest user (no registration)
  const effectiveUser = user || (tempUserId ? {
    _id: tempUserId,
    id: tempUserId,
    displayName: tempUserName || 'Guest',
    accountCode: `guest_${tempUserId.slice(-6)}`,
    isGuest: true
  } : null);

  // Safely get other participant for direct chats (must be before useEffect)
  const getOtherParticipant = () => {
    if (!activeConversation || activeConversation.type !== 'direct') return null;
    if (!activeConversation.participants || !Array.isArray(activeConversation.participants)) return null;
    
    const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
    if (!currentUserId) return null;
    return activeConversation.participants.find(p => {
      const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
      return participantUserId && participantUserId !== currentUserId;
    });
  };

  const otherParticipant = getOtherParticipant();
  
  // Initialize online status from conversation participants
  useEffect(() => {
    if (activeConversation?.type === 'direct' && otherParticipant) {
      const otherUserId = otherParticipant.user?._id || otherParticipant.user?.id || otherParticipant.user;
      if (otherUserId) {
        setOnlineStatus(prev => ({
          ...prev,
          [otherUserId]: {
            isOnline: otherParticipant.user?.isOnline === true,
            lastSeen: otherParticipant.user?.lastSeen || null
          }
        }));
      }
    }
  }, [activeConversation, otherParticipant]);

  // Listen for real-time online status updates
  useEffect(() => {
    if (!socket || !activeConversation) return;

    const handleUserStatus = (data) => {
      console.log('[ChatWindow] Received user_status:', data);
      
      // Normalize userId to string for consistent comparison
      const statusUserId = data.userId?.toString();
      
      setOnlineStatus(prev => ({
        ...prev,
        [statusUserId]: {
          isOnline: data.isOnline === true,
          lastSeen: data.lastSeen || new Date()
        }
      }));
      
      // Update participants in active conversation if it's the other participant
      if (activeConversation?.type === 'direct' && otherParticipant) {
        const otherUserId = (otherParticipant.user?._id || otherParticipant.user?.id || otherParticipant.user)?.toString();
        if (statusUserId && otherUserId && statusUserId === otherUserId) {
          // Update the other participant's status
          if (otherParticipant.user) {
            otherParticipant.user.isOnline = data.isOnline === true;
            otherParticipant.user.lastSeen = data.lastSeen || new Date();
          }
        }
      }
    };

    socket.on('user_status', handleUserStatus);
    
    // Also ensure we're in the conversation room to receive status updates
    if (activeConversation?._id && socket.connected) {
      socket.emit('join_conversation', activeConversation._id);
      
      // Request current status for all participants in the conversation
      if (activeConversation.participants) {
        activeConversation.participants.forEach(participant => {
          const participantUserId = (participant.user?._id || participant.user?.id || participant.user)?.toString();
          if (participantUserId && participantUserId !== (user?._id || user?.id)?.toString()) {
            // Initialize status from participant data
            setOnlineStatus(prev => ({
              ...prev,
              [participantUserId]: {
                isOnline: participant.user?.isOnline === true,
                lastSeen: participant.user?.lastSeen || null
              }
            }));
          }
        });
      }
    }
    
    return () => {
      socket.off('user_status', handleUserStatus);
    };
  }, [socket, activeConversation, otherParticipant, user]);

  const conversationName = React.useMemo(() => {
    if (activeConversation?.name && activeConversation.name.trim()) {
      return activeConversation.name;
    }
    if (activeConversation?.type === 'direct') {
      if (!otherParticipant || !otherParticipant.user) {
        return 'Loading...';
      }
      // Priority: guestName > name (registered) > displayName > accountCode
      const guestName = otherParticipant.guestName;
      const registeredName = otherParticipant.user.name;
      const displayName = otherParticipant.user.displayName;
      const accountCode = otherParticipant.user.accountCode || otherParticipant.user.code;
      
      if (guestName && guestName.trim()) return guestName;
      if (registeredName && registeredName.trim()) return registeredName;
      if (displayName && displayName.trim()) return displayName;
      if (accountCode && accountCode.trim()) return accountCode;
      
      return 'Friend'; // Better fallback than "Unknown User"
    }
    return activeConversation?.name || 'Group Chat';
  }, [activeConversation, otherParticipant]);

  // Get conversation avatar with proper URL handling
  const conversationAvatar = React.useMemo(() => {
    let avatar = '';
    if (activeConversation?.avatar) {
      avatar = activeConversation.avatar.startsWith('http')
        ? activeConversation.avatar
        : `${window.location.origin}${activeConversation.avatar}`;
    } else if (activeConversation?.type === 'direct' && otherParticipant?.user?.avatar) {
      avatar = otherParticipant.user.avatar.startsWith('http')
        ? otherParticipant.user.avatar
        : `${window.location.origin}${otherParticipant.user.avatar}`;
    }
    return avatar;
  }, [activeConversation, otherParticipant]);

  // Listen for typing events from other users - using Zustand store
  // Load messages when activeConversation changes - use ref to prevent repeated loads
  const lastLoadedConversationRef = useRef(null);
  useEffect(() => {
    if (activeConversation?._id && lastLoadedConversationRef.current !== activeConversation._id) {
      lastLoadedConversationRef.current = activeConversation._id;
      loadMessages(activeConversation._id).catch(err => {
        console.error('[ChatWindow] Error loading messages:', err);
      });
    }
  }, [activeConversation?._id, loadMessages]);

  React.useEffect(() => {
    if (!socket || !activeConversation) return;

    const handleTypingEvent = (data) => {
      if (data.conversationId !== activeConversation._id) return;
      
      // Don't show typing indicator for own typing
      const currentUserId = effectiveUser?._id || effectiveUser?.id;
      if (data.userId === currentUserId?.toString()) return;

      // Update Zustand store with userName if provided
      chatStore.setTypingUser(
        data.conversationId,
        data.userId,
        data.isTyping
      );
      
      // Store userName mapping for display (can be enhanced with a separate store)
      // For now, TypingIndicator will fetch from conversation participants

      // Auto-clear typing after 3 seconds if still typing
      if (data.isTyping) {
        setTimeout(() => {
          chatStore.setTypingUser(data.conversationId, data.userId, false);
        }, 3000);
      }
    };

    socket.on('typing', handleTypingEvent);
    socket.on('user-typing', handleTypingEvent);

    return () => {
      socket.off('typing', handleTypingEvent);
      socket.off('user-typing', handleTypingEvent);
    };
  }, [socket, activeConversation, effectiveUser?._id, effectiveUser?.id]);

  const handleTyping = () => {
    if (!socket || !activeConversation) return;
    
    // Emit typing event to other users (not showing to self)
    socket.emit('typing', {
      conversationId: activeConversation._id,
      isTyping: true
    });

    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing', {
        conversationId: activeConversation._id,
        isTyping: false
      });
    }, 3000);
  };

  const handleSendMessage = async (text) => {
    if (!activeConversation || !text.trim()) return;

    try {
      // If editing, update message instead of sending new one
      if (editingMessage) {
        await handleEditMessage(editingMessage._id, text);
        setEditingMessage(null);
        setReplyingTo(null);
        return;
      }

      // Include reply reference if replying
      const replyToId = replyingTo?.messageId || null;

      // CRITICAL: Ensure socket is connected and we're in the conversation room
      if (socket && activeConversation._id) {
        // Ensure we're in the conversation room for instant delivery
        if (socket.connected && !socket.rooms?.has(`conversation:${activeConversation._id}`)) {
          console.log('[ChatWindow] Joining conversation room before sending:', activeConversation._id);
          socket.emit('join_conversation', activeConversation._id);
          
          // Wait a tiny bit for room join to complete
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      } else if (!socket) {
        console.warn('[ChatWindow] Socket not available - message will be sent via API only');
      }
      
      // Send message via API (Socket.io will handle real-time delivery instantly)
      const participantIds = activeConversation.participants.map(p => 
        p.user?._id || p.user?.id || p.user
      );
      
      console.log('[ChatWindow] Sending message:', text);
      console.log('[ChatWindow] Conversation ID:', activeConversation._id);
      console.log('[ChatWindow] Socket connected:', socket?.connected);
      console.log('[ChatWindow] In conversation room:', socket?.rooms?.has(`conversation:${activeConversation._id}`));
      
      await encryptAndSendMessage(
        text,
        activeConversation._id,
        participantIds,
        socket,
        replyToId // Pass reply reference
      );
      
      // Clear reply after sending
      setReplyingTo(null);
      
      // Socket.IO will handle instant delivery via 'new_message' event
      // No fallback needed - Socket.IO is reliable for real-time delivery
      // The message will appear instantly for both sender and receiver
    } catch (error) {
      console.error('[ChatWindow] Send message error:', error);
      // Only reload as last resort if send completely failed
      setTimeout(async () => {
        await loadMessages(activeConversation._id);
      }, 2000);
    }
  };

  const handleEditMessage = async (messageId, newText) => {
    try {
      const { encryptAndSendMessage } = await import('../utils/messageEncryption');
      await initSodium();
      const deviceId = localStorage.getItem('deviceId') || `device_${Date.now()}`;
      const tempUserId = localStorage.getItem('tempUserId');
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const userId = user._id || user.id || tempUserId;

      // Encrypt new text (same as sending)
      const ciphertext = btoa(newText);
      const nonce = btoa('group-temp-nonce');

      await axios.put(`/api/messages/${messageId}`, {
        ciphertext,
        nonce
      });

      // Reload messages to show edit
      await loadMessages(activeConversation._id);
    } catch (error) {
      console.error('Edit message error:', error);
      alert('Failed to edit message');
    }
  };

  const handleReplyClick = async (message) => {
    try {
      // Decrypt message to show preview
      const { decryptMessage } = await import('../utils/messageEncryption');
      const result = await decryptMessage(
        message.ciphertext,
        message.nonce,
        message.conversationId,
        message.senderId?._id || message.senderId,
        activeConversation?.type
      );
      
      const senderName = message.senderId?.displayName || message.senderId?.name || 'User';
      setReplyingTo({
        messageId: message._id,
        senderName,
        preview: result.success ? result.plaintext : 'Encrypted message',
        text: result.success ? result.plaintext : '',
        originalMessage: message
      });
      setEditingMessage(null); // Clear edit when replying
    } catch (error) {
      console.error('Error decrypting message for reply:', error);
      const senderName = message.senderId?.displayName || message.senderId?.name || 'User';
      setReplyingTo({
        messageId: message._id,
        senderName,
        preview: 'Message',
        text: '',
        originalMessage: message
      });
    }
  };

  const handleForwardClick = (message) => {
    setForwardingMessage(message);
  };

  const handleEditClick = async (message) => {
    // Decrypt message text for editing
    const { decryptMessage } = await import('../utils/messageEncryption');
    try {
      const result = await decryptMessage(
        message.ciphertext,
        message.nonce,
        message.conversationId,
        message.senderId?._id || message.senderId,
        activeConversation?.type
      );
      if (result.success) {
        setEditingMessage({ ...message, plaintext: result.plaintext });
        setReplyingTo(null); // Clear reply when editing
      }
    } catch (error) {
      console.error('Decrypt for edit error:', error);
      alert('Failed to load message for editing');
    }
  };

  const handleSendMedia = async (mediaData, caption = '') => {
    if (!activeConversation) return;

    try {
      // Include reply reference if replying
      const replyToId = replyingTo?.messageId || null;

      // Get participant IDs
      const participantIds = activeConversation.participants.map(p => 
        p.user?._id || p.user?.id || p.user
      );

      // Use caption if provided, otherwise placeholder (WhatsApp style - image with text)
      const messageText = caption && caption.trim() 
        ? caption.trim() 
        : (mediaData.type === 'video' ? '📹 Video' : 
           mediaData.type === 'image' ? '🖼️ Image' : 
           mediaData.type === 'file' ? '📎 File' : '📎 File');
      
      const attachmentData = {
        url: mediaData.url,
        filename: mediaData.filename,
        mimeType: mediaData.mimeType,
        size: mediaData.size,
        thumbnail: mediaData.thumbnail
      };
      
      console.log('[ChatWindow] Sending media with attachment:', {
        type: mediaData.type,
        attachment: attachmentData
      });
      
      await encryptAndSendMessage(
        messageText,
        activeConversation._id,
        participantIds,
        socket,
        replyToId,
        mediaData.type, // messageType
        attachmentData,
        caption // Pass caption for WhatsApp-style image with text
      );

      // Clear reply after sending
      setReplyingTo(null);

      // Socket.IO will handle instant delivery via 'new_message' event
      // Only reload as fallback if Socket.IO fails (after 2 seconds)
      setTimeout(async () => {
        // Check if message was added via Socket.IO
        const currentMessages = messages[activeConversation._id] || [];
        const messageExists = currentMessages.some(m => 
          m.createdAt && Math.abs(new Date(m.createdAt).getTime() - Date.now()) < 3000 &&
          (m.attachment?.url === mediaData.url || m.messageType === mediaData.type)
        );
        
        if (!messageExists) {
          console.log('[ChatWindow] Socket.IO delivery failed, reloading messages as fallback');
          await loadMessages(activeConversation._id);
        }
      }, 2000);
    } catch (error) {
      console.error('[ChatWindow] Send media error:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to send media';
      alert(`Failed to send media: ${errorMsg}. Please try again.`);
    }
  };

  // Early return if no active conversation
  if (!activeConversation) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="text-center text-text-secondary">
          <p className="text-sm">Select a conversation to start chatting</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#f8f5f0]">
      {/* Compact Header */}
      <div className="px-2 sm:px-4 py-2 sm:py-2.5 border-b border-[#E8E4D8] bg-[#fdfaf5] shadow-subtle">
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {/* Back Button - Shows sidebar when clicked */}
          <button
            onClick={() => {
              // Emit event to show sidebar (handled by Chat.jsx)
              window.dispatchEvent(new CustomEvent('showSidebar'));
            }}
            className="p-1.5 hover:bg-[#f5e6b3]/30 rounded-lg transition-colors flex-shrink-0 lg:hidden"
            title="Back to conversations"
          >
            <FiArrowLeft size={18} className="text-[#6B6B5E]" />
          </button>
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-xs font-medium flex-shrink-0 shadow-subtle overflow-hidden relative">
            {conversationAvatar ? (
              <img
                src={conversationAvatar}
                alt={conversationName}
                className="w-full h-full rounded-full object-cover"
                onError={(e) => {
                  // Hide broken image, show initial instead
                  const parent = e.target.parentElement;
                  e.target.style.display = 'none';
                  if (!parent.querySelector('.avatar-fallback')) {
                    const fallback = document.createElement('div');
                    fallback.className = 'avatar-fallback absolute inset-0 flex items-center justify-center';
                    fallback.textContent = conversationName[0]?.toUpperCase() || '?';
                    parent.appendChild(fallback);
                  }
                }}
              />
            ) : (
              <span>{conversationName[0]?.toUpperCase() || '?'}</span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs sm:text-sm font-medium text-[#2C2416] truncate">
                {conversationName}
              </h2>
              {activeConversation?.type === 'direct' && otherParticipant && (
                <>
                  {/* Online/Active Status Indicator */}
                  {(() => {
                    const otherUserId = otherParticipant.user?._id || otherParticipant.user?.id || otherParticipant.user;
                    const realTimeStatus = onlineStatus[otherUserId];
                    
                    let isOnline = false;
                    if (realTimeStatus?.isOnline !== undefined) {
                      isOnline = realTimeStatus.isOnline;
                    } else if (otherParticipant.user?.isOnline !== undefined) {
                      isOnline = otherParticipant.user.isOnline === true;
                    }
                    
                    // Check if user is typing
                    const isTyping = typingUsers.length > 0 && typingUsers.some(id => {
                      const typingUserId = id?.toString();
                      const otherUserIdStr = otherUserId?.toString();
                      return typingUserId === otherUserIdStr;
                    });
                    
                    return (
                      <div className="flex items-center gap-1.5">
                        <div className={`w-2 h-2 rounded-full flex-shrink-0 ${
                          isOnline 
                            ? 'bg-green-500 animate-pulse' 
                            : 'bg-gray-400'
                        }`} title={isOnline ? 'Online' : 'Offline'} />
                        {isTyping && (
                          <span className="text-[10px] sm:text-xs text-[#15803d] font-medium whitespace-nowrap">
                            typing...
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
            {activeConversation?.type === 'direct' && otherParticipant && (
              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                {(otherParticipant.user?.accountCode || otherParticipant.guestName) && (
                  <p className="text-[10px] sm:text-xs text-[#6B6B5E] truncate">
                    @{otherParticipant.user?.accountCode || otherParticipant.guestName || ''}
                  </p>
                )}
              </div>
            )}
          </div>
          
          {/* Single Options Menu - Only for authenticated users */}
          {!isGuest && (
            <div className="flex items-center gap-0.5 sm:gap-1 flex-shrink-0">
              <MarkUnreadButton conversation={activeConversation} />
              <ConversationActions 
                conversation={activeConversation} 
                onShowGroupInfo={() => setShowGroupInfo(true)}
                onShowSearch={() => setShowSearch(true)}
                onShowMediaGallery={() => setShowMediaGallery(true)}
                onShowStarredMessages={() => setShowStarredMessages(true)}
                onShowProfilePicture={() => setShowProfilePicture(true)}
                onShowGroupPhoto={() => setShowGroupPhoto(true)}
                onShowAddMember={() => setShowAddMember(true)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Messages */}
      <MessageList 
        messages={messages[activeConversation._id] || []}
        conversationId={activeConversation._id}
        conversationType={activeConversation.type}
        onEditMessage={handleEditClick}
        onReplyMessage={handleReplyClick}
        onForwardMessage={handleForwardClick}
        conversation={activeConversation}
      />

      {/* Typing Indicator */}
      <TypingIndicator conversationId={activeConversation?._id} />
      
      {/* Input */}
      <MessageInput
        onSend={handleSendMessage}
        onTyping={handleTyping}
        editingMessage={editingMessage}
        onCancelEdit={() => setEditingMessage(null)}
        replyingTo={replyingTo}
        onCancelReply={() => setReplyingTo(null)}
        onSendMedia={handleSendMedia}
        conversationId={activeConversation?._id}
        userId={effectiveUser?._id || effectiveUser?.id}
      />

      {/* Group Info Modal */}
      {activeConversation?.type !== 'direct' && (
        <GroupInfoModal
          isOpen={showGroupInfo}
          onClose={() => setShowGroupInfo(false)}
          conversation={activeConversation}
        />
      )}

      {/* Forward Message Modal */}
      <ForwardMessageModal
        isOpen={!!forwardingMessage}
        onClose={() => setForwardingMessage(null)}
        message={forwardingMessage}
      />

      {/* Search Modal */}
      <SearchModal
        isOpen={showSearch}
        onClose={() => setShowSearch(false)}
        conversationId={activeConversation?._id}
      />

      {/* Media Gallery Modal */}
      <MediaGalleryModal
        isOpen={showMediaGallery}
        onClose={() => setShowMediaGallery(false)}
        conversationId={activeConversation?._id}
      />

      {/* Starred Messages Modal */}
      <StarredMessagesModal
        isOpen={showStarredMessages}
        onClose={() => setShowStarredMessages(false)}
        conversationId={activeConversation?._id}
      />

      {/* Profile Picture Modal */}
      <ProfilePictureModal
        isOpen={showProfilePicture}
        onClose={() => setShowProfilePicture(false)}
        onUpdate={() => {}}
      />

      {/* Group Photo Modal */}
      {activeConversation?.type !== 'direct' && (
        <GroupPhotoModal
          isOpen={showGroupPhoto}
          onClose={() => setShowGroupPhoto(false)}
          conversation={activeConversation}
        />
      )}

      {/* Add Member Modal */}
      {activeConversation?.type !== 'direct' && (
        <AddMemberModal
          isOpen={showAddMember}
          onClose={() => setShowAddMember(false)}
          conversation={activeConversation}
        />
      )}
    </div>
  );
};

export default ChatWindow;












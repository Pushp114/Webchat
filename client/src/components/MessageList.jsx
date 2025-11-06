import React, { useEffect, useRef, memo } from 'react';
import { format, isToday, isYesterday, isSameDay, differenceInDays } from 'date-fns';
import MessageBubble from './MessageBubble';
import { useAuth } from '../contexts/AuthContext';
import axios from '../utils/axiosConfig';

const MessageList = memo(({ messages = [], conversationId, conversationType, onEditMessage, onReplyMessage, onForwardMessage, conversation = null }) => {
  const { user } = useAuth();
  
  // Check for guest user (temporary chat)
  const tempUserId = localStorage.getItem('tempUserId');
  const effectiveUser = user || (tempUserId ? {
    _id: tempUserId,
    id: tempUserId,
    displayName: localStorage.getItem('tempUserName') || 'Guest',
    isGuest: true
  } : null);
  const messagesEndRef = useRef(null);
  const containerRef = useRef(null);
  const markedMessagesRef = useRef(new Set()); // Track which messages have been marked as read
  const deviceIdRef = useRef(localStorage.getItem('deviceId') || `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`);

  // Save device ID
  useEffect(() => {
    if (deviceIdRef.current && !localStorage.getItem('deviceId')) {
      localStorage.setItem('deviceId', deviceIdRef.current);
    }
  }, []);

  // Mark messages as read when they're viewed
  useEffect(() => {
    if (!conversationId || !messages.length || !effectiveUser?._id) return;

    const currentUserId = effectiveUser._id?.toString() || effectiveUser.id?.toString();
    if (!currentUserId) return;

    // Mark non-owned messages as read when they become visible
    const unreadMessages = messages.filter(m => {
      const senderId = m.senderId?._id?.toString() || m.senderId?.toString() || m.senderId;
      const isOwn = senderId === currentUserId;
      const messageId = m._id?.toString() || m.id?.toString();
      const alreadyMarked = markedMessagesRef.current.has(messageId);
      
      // Only mark messages from others as read, and only if not already marked
      return !isOwn && messageId && !alreadyMarked;
    });

    if (unreadMessages.length === 0) return;

    // Mark messages as read with a small delay to avoid spamming
    const markAsRead = async () => {
      for (const message of unreadMessages) {
        const messageId = message._id?.toString() || message.id?.toString();
        if (!messageId || markedMessagesRef.current.has(messageId)) continue;

        try {
          // Check if message is already marked as delivered
          const isDelivered = message.deliveryStatus?.delivered;
          
          // Mark as delivered first if not already delivered
          if (!isDelivered) {
            try {
              await axios.post(`/api/messages/${messageId}/delivery`, {
                status: 'delivered',
                deviceId: deviceIdRef.current,
                userId: currentUserId // Include userId for guest users
              });
              console.log('[MessageList] Marked message as delivered:', messageId);
            } catch (err) {
              console.error('Error marking as delivered:', err);
            }
          }

          // Small delay before marking as read
          setTimeout(async () => {
            try {
              const response = await axios.post(`/api/messages/${messageId}/delivery`, {
                status: 'read',
                deviceId: deviceIdRef.current,
                userId: currentUserId // Include userId for guest users
              });
              markedMessagesRef.current.add(messageId);
              console.log('[MessageList] Marked message as read:', messageId, 'Response:', response.data);
              console.log('[MessageList] Response deliveryStatus:', response.data?.deliveryStatus);
            } catch (error) {
              console.error('Error marking message as read:', error);
              console.error('Error details:', error.response?.data);
            }
          }, 500); // Reduced delay to 500ms for faster update
        } catch (error) {
          console.error('Error marking message as delivered:', error);
        }
      }
    };

    // Debounce: mark as read after user has been viewing for 1 second
    const timer = setTimeout(markAsRead, 1000);
    return () => clearTimeout(timer);
  }, [messages, conversationId, effectiveUser]);

  // Scroll to bottom when messages change
  useEffect(() => {
    // Use requestAnimationFrame to ensure DOM is updated
    const scrollToBottom = () => {
      if (messagesEndRef.current) {
        messagesEndRef.current.scrollIntoView({ behavior: 'auto', block: 'end' });
      } else if (containerRef.current) {
        // Fallback: scroll container directly
        containerRef.current.scrollTop = containerRef.current.scrollHeight;
      }
    };
    
    // Small delay to ensure messages are rendered
    const timer = setTimeout(() => {
      requestAnimationFrame(scrollToBottom);
    }, 100);
    
    return () => clearTimeout(timer);
  }, [messages]);

  // Also scroll when conversation changes
  useEffect(() => {
    const scrollToBottom = () => {
      if (messagesEndRef.current) {
        messagesEndRef.current.scrollIntoView({ behavior: 'auto', block: 'end' });
      } else if (containerRef.current) {
        containerRef.current.scrollTop = containerRef.current.scrollHeight;
      }
    };
    
    const timer = setTimeout(() => {
      requestAnimationFrame(scrollToBottom);
    }, 200);
    
    return () => clearTimeout(timer);
  }, [conversationId]);

  if (!messages || messages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center text-text-secondary">
          <p className="text-sm">No messages yet</p>
          <p className="text-xs mt-1">Start the conversation!</p>
        </div>
      </div>
    );
  }

  // Helper function to format date separator (WhatsApp style)
  const getDateSeparator = (date) => {
    if (isToday(date)) {
      return 'Today';
    } else if (isYesterday(date)) {
      return 'Yesterday';
    } else {
      const daysDiff = differenceInDays(new Date(), date);
      if (daysDiff < 7) {
        return format(date, 'EEEE'); // Day name (Monday, Tuesday, etc.)
      } else {
        return format(date, 'dd MMM yyyy'); // Full date
      }
    }
  };

  // Helper to check if we should show date separator
  const shouldShowDateSeparator = (currentMessage, prevMessage) => {
    if (!prevMessage) return true; // First message always shows date
    
    const currentDate = new Date(currentMessage.createdAt);
    const prevDate = new Date(prevMessage.createdAt);
    
    // Show separator if different day
    return !isSameDay(currentDate, prevDate);
  };

  return (
    <div 
      ref={containerRef}
      className="flex-1 overflow-y-auto px-2 sm:px-4 py-2 sm:py-4 space-y-1"
      style={{ scrollBehavior: 'smooth' }}
    >
      {messages.map((message, index) => {
        // Fix isOwn check - handle both object and string IDs
        const senderId = message.senderId?._id || message.senderId?.toString() || message.senderId;
        const currentUserId = effectiveUser?._id?.toString() || effectiveUser?._id || effectiveUser?.id;
        const isOwn = senderId && currentUserId && senderId.toString() === currentUserId.toString();
        
        const prevMessage = index > 0 ? messages[index - 1] : null;
        const prevSenderId = prevMessage?.senderId?._id || prevMessage?.senderId?.toString() || prevMessage?.senderId;
        const showAvatar = !prevMessage || prevSenderId?.toString() !== senderId?.toString();
        
        const showDateSeparator = shouldShowDateSeparator(message, prevMessage);
        const messageDate = new Date(message.createdAt);
        
        return (
          <React.Fragment key={message._id || message.id || index}>
            {showDateSeparator && (
              <div className="flex items-center justify-center my-3 sm:my-4">
                <div className="bg-[#f5e6b3]/40 dark:bg-[#f5e6b3]/20 px-3 py-1 rounded-full">
                  <span className="text-xs sm:text-sm font-medium text-[#6B6B5E] dark:text-gray-400">
                    {getDateSeparator(messageDate)}
                  </span>
                </div>
              </div>
            )}
            <MessageBubble
              message={message}
              isOwn={isOwn}
              showAvatar={showAvatar}
              conversationType={conversationType}
              onEdit={onEditMessage}
              onReply={onReplyMessage}
              onForward={onForwardMessage}
              conversation={conversation}
            />
          </React.Fragment>
        );
      })}
      <div ref={messagesEndRef} />
    </div>
  );
});

MessageList.displayName = 'MessageList';

export default MessageList;

import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from '../utils/axiosConfig';
import { useSocket } from './SocketContext';
import { useAuth } from './AuthContext';

const ChatContext = createContext();

export const useChat = () => {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChat must be used within ChatProvider');
  }
  return context;
};

export const ChatProvider = ({ children }) => {
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState({});
  
  // Track processing messages to prevent duplicates
  const processingMessagesRef = React.useRef(new Set());
  
  // Get socket and user - these hooks must be called unconditionally
  // They will throw errors if used outside provider, which is correct
  const socketContext = useSocket();
  const authContext = useAuth();
  const socket = socketContext?.socket || null;
  const user = authContext?.user || null;
  
  // Clear chat data when user logs out
  useEffect(() => {
    const tempUserId = localStorage.getItem('tempUserId');
    if (!user && !tempUserId) {
      // User logged out - clear all chat data
      setConversations([]);
      setActiveConversation(null);
      setMessages({});
      
      // Clear chat store
      import('../store/chatStore').then(({ useChatStore }) => {
        const chatStore = useChatStore.getState();
        chatStore.resetAll();
      });
    }
  }, [user]);

  const loadConversations = async () => {
    // Load for both authenticated users and guest users
    const tempUserId = localStorage.getItem('tempUserId');
    
    // Skip if no user and no guest
    if (!user && !tempUserId) return;

    try {
      // For guest users, include userId in query
      const userId = user?._id || user?.id || tempUserId;
      const url = userId && !user 
        ? `/api/conversations?userId=${userId}`
        : '/api/conversations';
      
      const response = await axios.get(url);
      setConversations(response.data.conversations || []);
    } catch (error) {
      // Silently fail if not authenticated - will redirect via interceptor
      if (error.response?.status === 401 && !tempUserId) {
        // Expected - user not logged in yet, interceptor will handle (unless guest)
        return;
      }
      console.error('Load conversations error:', error);
    }
  };

  const loadMessages = async (conversationId) => {
    try {
      // Check for guest user
      const tempUserId = localStorage.getItem('tempUserId');
      const user = authContext?.user || (typeof localStorage !== 'undefined' ? JSON.parse(localStorage.getItem('user') || '{}') : {});
      const userId = user._id || user.id || tempUserId;
      
      const url = userId 
        ? `/api/messages/${conversationId}?userId=${userId}`
        : `/api/messages/${conversationId}`;
      
      const response = await axios.get(url);
      setMessages(prev => ({
        ...prev,
        [conversationId]: response.data.messages
      }));
    } catch (error) {
      console.error('Load messages error:', error);
    }
  };

  // Join conversation room when active conversation changes
  useEffect(() => {
    if (socket && activeConversation && activeConversation._id) {
      // Join conversation room for real-time updates
      console.log('[ChatContext] Joining conversation room:', activeConversation._id);
      socket.emit('join_conversation', activeConversation._id);
      
      // Also load messages when joining room
      loadMessages(activeConversation._id);
      
      return () => {
        // Leave room when conversation changes
        console.log('[ChatContext] Leaving conversation room:', activeConversation._id);
        socket.emit('leave_conversation', activeConversation._id);
      };
    }
  }, [socket, activeConversation?._id]);

  useEffect(() => {
    if (socket) {
      console.log('[ChatContext] Setting up Socket.io listeners');
      
      // Ensure socket is connected
      if (!socket.connected) {
        console.log('[ChatContext] Socket not connected, attempting to connect...');
        socket.connect();
      }

      // Join conversation room when active conversation exists
      const joinConversationRoom = () => {
        if (activeConversation?._id && socket.connected) {
          socket.emit('join_conversation', activeConversation._id);
          console.log('[ChatContext] Joined conversation room:', activeConversation._id);
        }
      };

      // Join on initial mount if conversation exists
      if (activeConversation?._id) {
        joinConversationRoom();
      }

      // Listen for reconnection to rejoin rooms
      const handleReconnect = () => {
        console.log('[ChatContext] Socket reconnected, rejoining rooms...');
        if (activeConversation?._id) {
          joinConversationRoom();
        }
        // Re-authenticate
        const tempUserId = localStorage.getItem('tempUserId');
        const userId = authContext?.user?.id || authContext?.user?._id;
        if (userId || tempUserId) {
          socket.emit('user-connected', userId || tempUserId);
        }
      };

      socket.on('reconnect', handleReconnect);
      
      // Remove any existing listener to prevent duplicates
      socket.off('new_message');
      
      const handleNewMessage = (data) => {
        console.log('[ChatContext] Received new_message event:', data);
        const { message, conversation } = data;
        
        if (!message || !message._id) {
          console.warn('[ChatContext] Invalid message data received:', data);
          return;
        }
        
        // Prevent duplicate processing of the same message
        const messageId = message._id.toString();
        if (processingMessagesRef.current.has(messageId)) {
          console.log('[ChatContext] Message already being processed, skipping:', messageId);
          return;
        }
        processingMessagesRef.current.add(messageId);
        
        // Clean up after 5 seconds to prevent memory leak
        setTimeout(() => {
          processingMessagesRef.current.delete(messageId);
        }, 5000);
        
        // Update conversation and add message in a single atomic operation
        // This prevents race conditions that could cause duplicates
        const conversationId = message.conversationId || (message.conversationId?.toString()) || conversation?._id;
        if (!conversationId) {
          console.warn('[ChatContext] No conversation ID in message:', message);
          processingMessagesRef.current.delete(messageId);
          return;
        }
        
        // Update conversation IMMEDIATELY (for real-time UI updates)
        setConversations(prev => {
          const conversationIdStr = conversation._id?.toString() || conversation._id;
          const existing = prev.find(c => {
            const cId = c._id?.toString() || c._id;
            return cId === conversationIdStr;
          });
          
          if (existing) {
            // Update existing conversation
            return prev.map(c => {
              const cId = c._id?.toString() || c._id;
              return cId === conversationIdStr ? { ...c, ...conversation } : c;
            });
          } else {
            // Add new conversation (for guest users)
            return [...prev, conversation];
          }
        });

        // Add message IMMEDIATELY - zero delay real-time delivery
        // Use functional update to ensure we have latest state and prevent duplicates
        setMessages(prev => {
          const existingMessages = prev[conversationId] || [];
          
          // STRICT duplicate check - must match exactly by ID
          const exists = existingMessages.some(m => {
            const existingId = m._id?.toString() || m.id?.toString();
            return existingId && messageId && existingId === messageId;
          });
          
          if (exists) {
            console.log('[ChatContext] Message already exists in state, skipping:', messageId);
            processingMessagesRef.current.delete(messageId);
            return prev; // Don't add duplicate - return unchanged state
          }

          console.log('[ChatContext] ✅ Adding new message INSTANTLY:', messageId, 'in conversation:', conversationId);
          
          // Ensure message has deliveryStatus and attachment fields
          const messageWithStatus = {
            ...message,
            deliveryStatus: message.deliveryStatus || {},
            // Ensure attachment is included (CRITICAL for images!)
            attachment: message.attachment || null
          };
          
          // Add message to the END of the array (most recent messages)
          return {
            ...prev,
            [conversationId]: [...existingMessages, messageWithStatus]
          };
        });

        // Check if this message is from another user (not own message) - mark as delivered immediately
        const tempUserId = localStorage.getItem('tempUserId');
        const user = authContext?.user || (typeof localStorage !== 'undefined' ? JSON.parse(localStorage.getItem('user') || '{}') : {});
        const currentUserId = user?._id?.toString() || user?.id?.toString() || tempUserId;
        const senderId = message.senderId?._id?.toString() || message.senderId?.toString();
        const isOwnMessage = currentUserId && senderId && currentUserId === senderId;

        // If message is from another user, mark it as delivered immediately when received
        if (!isOwnMessage && message._id && currentUserId) {
          const deviceId = localStorage.getItem('deviceId') || `device_${Date.now()}`;
          // Mark as delivered immediately when received
          setTimeout(async () => {
            try {
              await axios.post(`/api/messages/${message._id}/delivery`, {
                status: 'delivered',
                deviceId: deviceId,
                userId: currentUserId // Include userId for guest users
              });
              console.log('[ChatContext] Marked received message as delivered:', message._id);
            } catch (error) {
              console.error('[ChatContext] Error marking message as delivered:', error);
              console.error('[ChatContext] Error response:', error.response?.data);
            }
          }, 100);
        }

        // Mark conversation as read
        if (conversation?._id) {
          socket.emit('mark_read', { conversationId: conversation._id });
        }
      };
      
      socket.on('new_message', handleNewMessage);

      socket.on('message_edited', (data) => {
        // Update message in real-time
        if (data.conversationId && messages[data.conversationId]) {
          setMessages(prev => ({
            ...prev,
            [data.conversationId]: prev[data.conversationId].map(m => 
              (m._id === data.messageId || m.id === data.messageId) 
                ? { ...m, ...data.message, editHistory: data.message.editHistory || m.editHistory }
                : m
            )
          }));
        } else {
          // Fallback: reload messages
          loadMessages(data.conversationId);
        }
      });

      socket.on('message_deleted', (data) => {
        // Only handle "delete for everyone" - "delete for me" is handled locally only
        if (data.forEveryone) {
          setMessages(prev => {
            const conversationMessages = prev[data.conversationId] || [];
            // Mark as deleted for everyone
            return {
              ...prev,
              [data.conversationId]: conversationMessages.map(m => 
                (m._id === data.messageId || m.id === data.messageId)
                  ? { ...m, deleted: { forEveryone: true } }
                  : m
              )
            };
          });
        }
        // Note: "delete for me" doesn't emit socket event, so no need to handle it here
      });

      socket.on('message_reacted', (data) => {
        setMessages(prev => {
          const conversationMessages = prev[data.conversationId] || [];
          return {
            ...prev,
            [data.conversationId]: conversationMessages.map(m => {
              if ((m._id === data.messageId || m.id === data.messageId)) {
                return { ...m, reactions: data.reactions || m.reactions };
              }
              return m;
            })
          };
        });
      });

      // Handle delivery status updates (read receipts)
      socket.on('delivery_status', (data) => {
        console.log('[ChatContext] Received delivery_status update:', data);
        setMessages(prev => {
          const conversationMessages = prev[data.conversationId] || [];
          return {
            ...prev,
            [data.conversationId]: conversationMessages.map(m => {
              const messageId = m._id?.toString() || m.id?.toString();
              const dataMessageId = data.messageId?.toString();
              if (messageId === dataMessageId) {
                // Use the deliveryStatus from server if provided (preferred), otherwise update manually
                let updatedStatus;
                if (data.deliveryStatus && typeof data.deliveryStatus === 'object') {
                  // Use server-provided deliveryStatus (most accurate)
                  updatedStatus = {
                    delivered: data.deliveryStatus.delivered === true || data.deliveryStatus.delivered === 'true',
                    read: data.deliveryStatus.read === true || data.deliveryStatus.read === 'true'
                  };
                  console.log('[ChatContext] Using server-provided deliveryStatus:', data.deliveryStatus, 'converted to:', updatedStatus);
                } else {
                  // Fallback: update manually
                  updatedStatus = { ...(m.deliveryStatus || {}) };
                  if (data.status === 'delivered') {
                    updatedStatus.delivered = true;
                  } else if (data.status === 'read') {
                    updatedStatus.delivered = true;
                    updatedStatus.read = true;
                  }
                  console.log('[ChatContext] Fallback: manually updated status:', updatedStatus);
                }
                
                console.log('[ChatContext] Updated message delivery status:', messageId, 'Old:', m.deliveryStatus, 'New:', updatedStatus, 'Socket data:', data);
                return { ...m, deliveryStatus: updatedStatus };
              }
              return m;
            })
          };
        });
      });

      socket.on('conversation_deleted', (data) => {
        setConversations(prev => prev.filter(c => c._id !== data.conversationId));
        setMessages(prev => {
          const updated = { ...prev };
          delete updated[data.conversationId];
          return updated;
        });
        if (activeConversation?._id === data.conversationId) {
          setActiveConversation(null);
        }
      });

      socket.on('conversation_left', (data) => {
        setConversations(prev => prev.filter(c => c._id !== data.conversationId));
        if (activeConversation?._id === data.conversationId) {
          setActiveConversation(null);
        }
      });
    }

    return () => {
      if (socket) {
        socket.off('new_message');
        socket.off('message_edited');
        socket.off('message_deleted');
        socket.off('message_reacted');
        socket.off('delivery_status');
        socket.off('reconnect');
      }
    };
  }, [socket, activeConversation?._id, authContext]);

  useEffect(() => {
    // Load messages for both authenticated users and guest users
    const tempUserId = localStorage.getItem('tempUserId');
    if (activeConversation && (user || tempUserId)) {
      loadMessages(activeConversation._id);
    }
  }, [activeConversation?._id, user, localStorage.getItem('tempUserId')]);

  useEffect(() => {
    // Load conversations for authenticated users or guest users
    const tempUserId = localStorage.getItem('tempUserId');
    if ((user && user.id) || tempUserId) {
      loadConversations();
    }
  }, [user?.id]); // Reload when user changes (guest users handled via localStorage)

  return (
    <ChatContext.Provider value={{
      conversations,
      setConversations,
      activeConversation,
      setActiveConversation,
      messages,
      setMessages,
      loadConversations,
      loadMessages
    }}>
      {children}
    </ChatContext.Provider>
  );
};





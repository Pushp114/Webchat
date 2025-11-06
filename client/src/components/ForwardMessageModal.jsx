import React, { useState, useEffect } from 'react';
import { FiX, FiSearch, FiUser, FiUsers } from 'react-icons/fi';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import axios from '../utils/axiosConfig';
import { decryptMessage, encryptAndSendMessage } from '../utils/messageEncryption';
import { useSocket } from '../contexts/SocketContext';

const ForwardMessageModal = ({ isOpen, onClose, message }) => {
  const { conversations, activeConversation, loadConversations, setActiveConversation } = useChat();
  const { user } = useAuth();
  const { socket } = useSocket();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [loading, setLoading] = useState(false);
  const [decryptedPreview, setDecryptedPreview] = useState('');

  // Check for guest user
  const tempUserId = localStorage.getItem('tempUserId');
  const effectiveUser = user || (tempUserId ? {
    _id: tempUserId,
    id: tempUserId,
    displayName: localStorage.getItem('tempUserName') || 'Guest',
    isGuest: true
  } : null);

  useEffect(() => {
    if (isOpen && message) {
      // Decrypt message to show preview
      const decrypt = async () => {
        try {
          const result = await decryptMessage(
            message.ciphertext,
            message.nonce,
            message.conversationId,
            message.senderId?._id || message.senderId,
            activeConversation?.type
          );
          setDecryptedPreview(result.success ? result.plaintext : 'Encrypted message');
        } catch (error) {
          console.error('Decrypt preview error:', error);
          setDecryptedPreview('Message');
        }
      };
      decrypt();
    }
  }, [isOpen, message, activeConversation]);

  useEffect(() => {
    if (isOpen) {
      loadConversations();
    }
  }, [isOpen]);

  const getConversationName = (conversation) => {
    if (conversation.name && conversation.name.trim()) return conversation.name;
    
    if (conversation.type === 'direct') {
      const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
      const other = conversation.participants?.find(p => {
        const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
        return participantUserId && participantUserId !== currentUserId;
      });
      
      if (other?.user) {
        return other.user.displayName || other.user.accountCode || 'Friend';
      }
      if (other?.guestName) {
        return other.guestName;
      }
    }
    
    return conversation.name || 'Group Chat';
  };

  const getConversationAvatar = (conversation) => {
    if (conversation.avatar) return conversation.avatar;
    if (conversation.type === 'direct') {
      const currentUserId = effectiveUser?._id?.toString() || effectiveUser?.id?.toString();
      const other = conversation.participants?.find(p => {
        const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
        return participantUserId && participantUserId !== currentUserId;
      });
      return other?.user?.avatar || '';
    }
    return '';
  };

  const filteredConversations = conversations.filter(conv => {
    // Don't show current conversation
    if (conv._id === activeConversation?._id) return false;
    
    // Filter by search term
    if (searchTerm) {
      const name = getConversationName(conv).toLowerCase();
      return name.includes(searchTerm.toLowerCase());
    }
    
    return true;
  });

  const handleForward = async () => {
    if (!selectedConversation || !message || loading) return;

    setLoading(true);
    try {
      // Decrypt the original message
      const decryptResult = await decryptMessage(
        message.ciphertext,
        message.nonce,
        message.conversationId,
        message.senderId?._id || message.senderId,
        activeConversation?.type
      );

      if (!decryptResult.success) {
        alert('Failed to decrypt message for forwarding');
        setLoading(false);
        return;
      }

      // Get participant IDs for the target conversation
      const participantIds = selectedConversation.participants.map(p => 
        p.user?._id || p.user?.id || p.user
      );

      // Encrypt and send to new conversation
      await encryptAndSendMessage(
        decryptResult.plaintext,
        selectedConversation._id,
        participantIds,
        socket,
        null // No reply reference for forwarded messages
      );

      // Switch to the conversation we forwarded to
      setActiveConversation(selectedConversation);
      
      onClose();
      setSelectedConversation(null);
      setSearchTerm('');
    } catch (error) {
      console.error('Forward message error:', error);
      alert('Failed to forward message');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !message) return null;

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-[200] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#202C33] rounded-lg shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#111B21] dark:text-[#E9EDEF]">Forward Message</h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#2A3942] rounded-lg transition-colors"
          >
            <FiX size={20} className="text-[#54656F] dark:text-[#8696A0]" />
          </button>
        </div>

        {/* Message Preview */}
        <div className="px-6 py-4 bg-gray-50 dark:bg-[#2A3942] border-b border-gray-200 dark:border-gray-700">
          <p className="text-xs text-[#54656F] dark:text-[#8696A0] mb-2">Message to forward:</p>
          <div className="bg-white dark:bg-[#202C33] rounded-lg px-4 py-3 border border-gray-200 dark:border-gray-700">
            <p className="text-sm text-[#111B21] dark:text-[#E9EDEF] break-words">
              {decryptedPreview || 'Loading...'}
            </p>
          </div>
        </div>

        {/* Search */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <div className="relative">
            <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-[#54656F] dark:text-[#8696A0]" size={16} />
            <input
              type="text"
              placeholder="Search conversations..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-gray-50 dark:bg-[#2A3942] border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-[#111B21] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
            />
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {filteredConversations.length === 0 ? (
            <div className="text-center py-8 text-[#54656F] dark:text-[#8696A0] text-sm">
              {searchTerm ? 'No conversations found' : 'No other conversations'}
            </div>
          ) : (
            filteredConversations.map((conversation) => {
              const isSelected = selectedConversation?._id === conversation._id;
              const conversationName = getConversationName(conversation);
              const conversationAvatar = getConversationAvatar(conversation);
              
              return (
                <button
                  key={conversation._id}
                  onClick={() => setSelectedConversation(conversation)}
                  className={`
                    w-full px-4 py-3 flex items-center gap-3 rounded-lg transition-colors mb-1
                    ${isSelected 
                      ? 'bg-[#f5e6b3] dark:bg-[#f5e6b3]/30' 
                      : 'hover:bg-gray-100 dark:hover:bg-[#2A3942]'
                    }
                  `}
                >
                  <div className="w-10 h-10 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-sm font-medium flex-shrink-0">
                    {conversationAvatar ? (
                      <img
                        src={conversationAvatar}
                        alt={conversationName}
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      conversationName[0]?.toUpperCase() || '?'
                    )}
                  </div>
                  <div className="flex-1 text-left">
                    <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                      {conversationName}
                    </p>
                    <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                      {conversation.type === 'direct' ? 'Direct chat' : 'Group chat'}
                    </p>
                  </div>
                  {conversation.type === 'direct' ? (
                    <FiUser size={16} className="text-[#54656F] dark:text-[#8696A0]" />
                  ) : (
                    <FiUsers size={16} className="text-[#54656F] dark:text-[#8696A0]" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-700 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#54656F] dark:text-[#8696A0] hover:bg-gray-100 dark:hover:bg-[#2A3942] rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleForward}
            disabled={!selectedConversation || loading}
            className={`
              px-4 py-2 text-sm font-medium rounded-lg transition-colors
              ${selectedConversation && !loading
                ? 'bg-[#f5e6b3] text-[#2C2416] hover:bg-[#f4dcb0]'
                : 'bg-gray-200 dark:bg-[#2A3942] text-gray-400 dark:text-gray-600 cursor-not-allowed'
              }
            `}
          >
            {loading ? 'Forwarding...' : 'Forward'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ForwardMessageModal;





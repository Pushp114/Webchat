import React, { useState, useEffect } from 'react';
import { FiX, FiStar } from 'react-icons/fi';
import { useChat } from '../contexts/ChatContext';
import { decryptMessage, base64Decode } from '../utils/messageEncryption';
import axios from '../utils/axiosConfig';

const StarredMessagesModal = ({ isOpen, onClose, conversationId }) => {
  const { messages, activeConversation } = useChat();
  const [starredMessages, setStarredMessages] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !activeConversation) return;

    const loadStarredMessages = async () => {
      setLoading(true);
      const convMessages = messages[activeConversation._id] || [];
      const starred = [];

      for (const message of convMessages) {
        if (message.starred === true) {
          try {
            let textToShow = '';
            
            if (message.messageType === 'text' && message.ciphertext) {
              try {
                const result = await decryptMessage(
                  message.ciphertext,
                  message.nonce,
                  message.conversationId,
                  message.senderId?._id || message.senderId,
                  activeConversation.type
                );
                textToShow = result.success ? result.plaintext : '';
              } catch {
                try {
                  textToShow = base64Decode(message.ciphertext);
                } catch {}
              }
            } else if (message.attachment?.filename) {
              textToShow = `📎 ${message.attachment.filename}`;
            } else if (message.messageType === 'image') {
              textToShow = '🖼️ Image';
            } else if (message.messageType === 'video') {
              textToShow = '📹 Video';
            } else if (message.messageType === 'file') {
              textToShow = `📎 ${message.attachment?.filename || 'File'}`;
            }

            starred.push({
              ...message,
              displayText: textToShow
            });
          } catch (error) {
            console.error('Error loading starred message:', error);
          }
        }
      }

      setStarredMessages(starred.reverse());
      setLoading(false);
    };

    loadStarredMessages();
  }, [isOpen, activeConversation, messages]);

  const scrollToMessage = (messageId) => {
    const messageElement = document.querySelector(`[data-message-id="${messageId}"]`);
    if (messageElement) {
      messageElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      messageElement.classList.add('ring-2', 'ring-yellow-400', 'animate-pulse');
      setTimeout(() => {
        messageElement.classList.remove('ring-2', 'ring-yellow-400', 'animate-pulse');
      }, 2000);
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#2A2A1F] rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <FiStar className="text-yellow-500" size={20} />
            <h2 className="text-lg font-semibold text-[#2C2416] dark:text-[#F9F8F4]">Starred Messages</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <FiX size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="text-center py-8 text-gray-500">Loading...</div>
          ) : starredMessages.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <FiStar className="mx-auto mb-2 text-gray-400" size={32} />
              <p>No starred messages yet</p>
              <p className="text-sm mt-1">Star messages by clicking the star icon in the message menu</p>
            </div>
          ) : (
            <div className="space-y-2">
              {starredMessages.map((message) => (
                <button
                  key={message._id || message.id}
                  onClick={() => scrollToMessage(message._id || message.id)}
                  className="w-full text-left p-3 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors border border-gray-200 dark:border-gray-700"
                >
                  <div className="flex items-start gap-3">
                    <FiStar className="text-yellow-500 flex-shrink-0 mt-1" size={16} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                        {message.senderId?.displayName || 'User'} • {new Date(message.createdAt).toLocaleString()}
                      </p>
                      <p className="text-[#2C2416] dark:text-[#F9F8F4] break-words">
                        {message.displayText || message.messageType || 'Message'}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StarredMessagesModal;

import React, { useState, useEffect } from 'react';
import { FiX, FiSearch } from 'react-icons/fi';
import { useChat } from '../contexts/ChatContext';
import { decryptMessage, base64Decode } from '../utils/messageEncryption';

const SearchModal = ({ isOpen, onClose, conversationId }) => {
  const { messages, activeConversation } = useChat();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setSearchResults([]);
    }
  }, [isOpen]);

  const searchMessages = async () => {
    if (!searchQuery.trim() || !activeConversation) return;

    setLoading(true);
    const convMessages = messages[activeConversation._id] || [];
    const results = [];

    for (const message of convMessages) {
      try {
        let textToSearch = '';
        
        if (message.messageType === 'text' && message.ciphertext) {
          try {
            const result = await decryptMessage(
              message.ciphertext,
              message.nonce,
              message.conversationId,
              message.senderId?._id || message.senderId,
              activeConversation.type
            );
            textToSearch = result.success ? result.plaintext : '';
          } catch {
            try {
              textToSearch = base64Decode(message.ciphertext);
            } catch {}
          }
        } else if (message.attachment?.filename) {
          textToSearch = message.attachment.filename;
        }

        if (textToSearch.toLowerCase().includes(searchQuery.toLowerCase())) {
          results.push({
            ...message,
            searchText: textToSearch
          });
        }
      } catch (error) {
        console.error('Search error:', error);
      }
    }

    setSearchResults(results);
    setLoading(false);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery.trim()) {
        searchMessages();
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const scrollToMessage = (messageId) => {
    const messageElement = document.querySelector(`[data-message-id="${messageId}"]`);
    if (messageElement) {
      messageElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      messageElement.classList.add('ring-2', 'ring-blue-400', 'animate-pulse');
      setTimeout(() => {
        messageElement.classList.remove('ring-2', 'ring-blue-400', 'animate-pulse');
      }, 2000);
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#2A2A1F] rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-[#2C2416] dark:text-[#F9F8F4]">Search Messages</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <FiX size={20} />
          </button>
        </div>

        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <div className="relative">
            <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search in this conversation..."
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-[#1F1F1A] text-[#2C2416] dark:text-[#F9F8F4] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
              autoFocus
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="text-center py-8 text-gray-500">Searching...</div>
          ) : searchResults.length === 0 && searchQuery ? (
            <div className="text-center py-8 text-gray-500">No messages found</div>
          ) : searchResults.length === 0 ? (
            <div className="text-center py-8 text-gray-500">Start typing to search...</div>
          ) : (
            <div className="space-y-2">
              {searchResults.map((message) => (
                <button
                  key={message._id || message.id}
                  onClick={() => scrollToMessage(message._id || message.id)}
                  className="w-full text-left p-3 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors border border-gray-200 dark:border-gray-700"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">
                        {message.senderId?.displayName || 'User'} • {new Date(message.createdAt).toLocaleString()}
                      </p>
                      <p className="text-[#2C2416] dark:text-[#F9F8F4] break-words">
                        {message.searchText || message.messageType || 'Message'}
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

export default SearchModal;




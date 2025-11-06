import React, { useState } from 'react';
import { FiPlus, FiX } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';

const NewChatButton = () => {
  const [showModal, setShowModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const { loadConversations, setActiveConversation } = useChat();
  const { user } = useAuth();

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setLoading(true);
    try {
      const response = await axios.get(`/api/users/search?q=${encodeURIComponent(searchQuery)}`);
      setSearchResults(response.data.users || []);
    } catch (error) {
      console.error('Search error:', error);
      setSearchResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleStartChat = async (userId) => {
    try {
      const response = await axios.post('/api/conversations', {
        type: 'direct',
        participants: [userId]
      });

      setShowModal(false);
      setSearchQuery('');
      setSearchResults([]);
      await loadConversations();
      
      // Ensure conversation has populated participants before setting as active
      if (response.data.conversation) {
        // Reload conversation to ensure participants are fully populated
        try {
          const convResponse = await axios.get(`/api/conversations/${response.data.conversation._id}`);
          setActiveConversation(convResponse.data.conversation);
        } catch (err) {
          // Fallback to original if reload fails
          console.warn('Could not reload conversation, using original:', err);
          setActiveConversation(response.data.conversation);
        }
      } else {
        setActiveConversation(response.data.conversation);
      }
    } catch (error) {
      console.error('Start chat error:', error);
      alert('Failed to start chat. Please try again.');
    }
  };

  return (
    <>
      <button
        onClick={() => setShowModal(true)}
        className="w-full px-3 py-2 bg-[#f5e6b3] hover:bg-[#f4dcb0] text-[#2C2416] rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-1.5 shadow-subtle hover:shadow-premium"
        title="New chat"
      >
        <FiPlus size={12} />
        <span>New Chat</span>
      </button>

      {showModal && (
        <div
          className="fixed inset-0 bg-black/30 flex items-center justify-center z-50"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-accent-light dark:bg-accent-dark rounded-lg shadow-lg max-w-md w-full mx-4 max-h-[80vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border-light dark:border-border-dark flex items-center justify-between">
              <h2 className="text-sm font-medium text-text-light dark:text-text-dark">
                New Chat
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 hover:bg-secondary/20 dark:hover:bg-secondary/10 rounded transition-colors"
              >
                <FiX size={14} />
              </button>
            </div>

            <form onSubmit={handleSearch} className="px-4 py-3 border-b border-border-light dark:border-border-dark">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by account code or email..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-border-light dark:border-border-dark bg-accent-light dark:bg-accent-dark/50 text-text-light dark:text-text-dark focus:outline-none focus:ring-1 focus:ring-secondary/50"
              />
            </form>

            <div className="flex-1 overflow-y-auto p-4">
              {loading ? (
                <p className="text-[#6B6B5E] text-sm text-center py-4">Searching...</p>
              ) : searchResults.length > 0 ? (
                <div className="space-y-2">
                  {searchResults.map((result) => (
                    <button
                      key={result._id}
                      onClick={() => handleStartChat(result._id)}
                      className="w-full p-3 rounded-lg hover:bg-[#f5e6b3]/20 dark:hover:bg-[#3A3A2F]/50 transition-colors text-left"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-sm font-medium shadow-subtle">
                          {result.avatar ? (
                            <img
                              src={result.avatar}
                              alt={result.displayName}
                              className="w-full h-full rounded-full object-cover"
                            />
                          ) : (
                            <span>{result.displayName?.[0]?.toUpperCase() || 'U'}</span>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-[#2C2416] dark:text-[#F9F8F4]">
                            {result.displayName}
                          </p>
                          <p className="text-xs text-[#6B6B5E]">@{result.accountCode}</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : searchQuery && !loading ? (
                <div className="text-center py-8">
                  <p className="text-[#6B6B5E] text-sm">No users found with "{searchQuery}"</p>
                  <p className="text-xs text-[#6B6B5E] mt-2">Try searching by account code (e.g., ABC123) or email</p>
                </div>
              ) : (
                <div className="text-center py-8">
                  <p className="text-[#6B6B5E] text-sm">Search for users to start a chat</p>
                  <p className="text-xs text-[#6B6B5E] mt-2">Enter account code or email address</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default NewChatButton;




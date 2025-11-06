import React, { useState, useEffect } from 'react';
import { FiX, FiSearch, FiUserPlus } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';

const AddMemberModal = ({ isOpen, onClose, conversation }) => {
  const { loadConversations } = useChat();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setSearchResults([]);
    }
  }, [isOpen]);

  const searchUsers = async () => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    setLoading(true);
    try {
      const response = await axios.get(`/api/users/search?q=${encodeURIComponent(searchQuery)}`);
      // Filter out users already in conversation
      const existingUserIds = (conversation?.participants || []).map(p => 
        p.user?._id?.toString() || p.user?.toString()
      );
      const filtered = (response.data.users || []).filter(user => 
        !existingUserIds.includes(user._id?.toString() || user.id?.toString())
      );
      setSearchResults(filtered);
    } catch (error) {
      console.error('Search users error:', error);
      setSearchResults([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery.trim()) {
        searchUsers();
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleAddMember = async (userId) => {
    if (!conversation?._id) return;

    setAdding(userId);
    try {
      await axios.post(`/api/conversations/${conversation._id}/participants`, {
        userId
      });
      
      await loadConversations();
      alert('Member added successfully!');
      setSearchQuery('');
      setSearchResults([]);
      onClose();
    } catch (error) {
      console.error('Add member error:', error);
      alert(error.response?.data?.error || 'Failed to add member');
    } finally {
      setAdding(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#2A2A1F] rounded-xl shadow-2xl w-full max-w-md flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-[#2C2416] dark:text-[#F9F8F4]">Add Member</h2>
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
              placeholder="Search users by name or account code..."
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-[#1F1F1A] text-[#2C2416] dark:text-[#F9F8F4] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
              autoFocus
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="text-center py-8 text-gray-500">Searching...</div>
          ) : searchResults.length === 0 && searchQuery ? (
            <div className="text-center py-8 text-gray-500">No users found</div>
          ) : searchResults.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <FiUserPlus className="mx-auto mb-2 text-gray-400" size={32} />
              <p>Search for users to add</p>
            </div>
          ) : (
            <div className="space-y-2">
              {searchResults.map((user) => (
                <div
                  key={user._id || user.id}
                  className="flex items-center justify-between p-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-sm font-medium">
                      {user.avatar ? (
                        <img
                          src={`${window.location.origin}${user.avatar}`}
                          alt={user.displayName}
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        user.displayName?.[0]?.toUpperCase() || 'U'
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-[#2C2416] dark:text-[#F9F8F4]">
                        {user.displayName || 'User'}
                      </p>
                      <p className="text-xs text-gray-500">@{user.accountCode}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleAddMember(user._id || user.id)}
                    disabled={adding === (user._id || user.id)}
                    className="px-4 py-2 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {adding === (user._id || user.id) ? (
                      <div className="w-4 h-4 border-2 border-[#2C2416] border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <FiUserPlus size={16} />
                        Add
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AddMemberModal;




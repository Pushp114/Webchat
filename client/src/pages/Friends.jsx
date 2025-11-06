import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiArrowLeft, FiMessageCircle, FiSearch, FiUserPlus } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import { useSocket } from '../contexts/SocketContext';

const Friends = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();
  const { setActiveConversation, loadConversations } = useChat();
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadFriends();
  }, []);

  // Listen for friends updates via Socket.io
  useEffect(() => {
    if (!socket) return;

    const handleFriendAdded = () => {
      console.log('[Friends Page] Friend added via Socket.io');
      loadFriends();
    };

    const handleFriendsUpdated = () => {
      console.log('[Friends Page] Friends updated event received');
      loadFriends();
    };

    socket.on('friend_added', handleFriendAdded);
    socket.on('friends_updated', handleFriendsUpdated);

    return () => {
      socket.off('friend_added', handleFriendAdded);
      socket.off('friends_updated', handleFriendsUpdated);
    };
  }, [socket]);

  const loadFriends = async (retryCount = 0) => {
    setLoading(true);
    try {
      console.log('[Friends Page] Loading friends...');
      const response = await axios.get('/api/users/friends');
      console.log('[Friends Page] Full response:', response.data);
      
      const friendsList = response.data.friends || [];
      console.log('[Friends Page] Raw friends list:', friendsList);
      console.log('[Friends Page] Loaded friends:', friendsList.length);
      
      // Validate friends data structure
      const validFriends = friendsList.filter(f => {
        if (!f) {
          console.warn('[Friends Page] Null friend entry');
          return false;
        }
        if (!f.user) {
          console.warn('[Friends Page] Friend missing user object:', f);
          return false;
        }
        if (!f.user._id && !f.user.id) {
          console.warn('[Friends Page] Friend user missing ID:', f.user);
          return false;
        }
        return true;
      });
      
      console.log('[Friends Page] Valid friends after filtering:', validFriends.length);
      console.log('[Friends Page] Sample valid friend:', validFriends[0]);
      
      setFriends(validFriends);
    } catch (error) {
      console.error('[Friends Page] Load friends error:', error);
      console.error('[Friends Page] Error response:', error.response?.data);
      console.error('[Friends Page] Error status:', error.response?.status);
      console.error('[Friends Page] Request URL:', error.config?.url);
      
      if (retryCount < 2) {
        console.log('[Friends Page] Retrying... (attempt', retryCount + 1, ')');
        setTimeout(() => loadFriends(retryCount + 1), 1500);
      } else {
        setFriends([]);
        // Show helpful error message for 404
        if (error.response?.status === 404) {
          console.error('[Friends Page] 404 Error - Endpoint not found. Check server routes.');
          console.error('[Friends Page] Expected endpoint: /api/users/friends');
        } else if (error.response?.status === 401) {
          console.error('[Friends Page] 401 Error - Authentication failed. Check token.');
        } else {
          console.error('[Friends Page] Failed to load friends after retries');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStartChat = async (friendId) => {
    try {
      console.log('[Friends Page] Starting chat with:', friendId);
      
      if (!friendId) {
        alert('Invalid friend ID');
        return;
      }

      const response = await axios.post('/api/conversations', {
        type: 'direct',
        participants: [friendId]
      });
      
      console.log('[Friends Page] Conversation response:', response.data);
      
      if (!response.data?.conversation) {
        throw new Error('No conversation returned');
      }

      // Reload conversation with populated participants
      try {
        const convResponse = await axios.get(`/api/conversations/${response.data.conversation._id}`);
        console.log('[Friends Page] Reloaded conversation:', convResponse.data);
        setActiveConversation(convResponse.data.conversation);
      } catch (reloadError) {
        console.warn('[Friends Page] Using original conversation:', reloadError);
        setActiveConversation(response.data.conversation);
      }
      
      await loadConversations();
      navigate('/chat');
    } catch (error) {
      console.error('[Friends Page] Start chat error:', error);
      const errorMsg = error.response?.data?.error || error.response?.data?.message || error.message || 'Failed to start chat';
      alert(errorMsg);
    }
  };

  const filteredFriends = friends.filter(friend => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    const name = (friend.user.displayName || '').toLowerCase();
    const code = (friend.user.accountCode || '').toLowerCase();
    return name.includes(query) || code.includes(query);
  });

  return (
    <div className="flex flex-col h-screen bg-[#f8f5f0] overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-[#E8E4D8] bg-[#fdfaf5] shadow-subtle">
        <div className="flex items-center justify-between mb-3 sm:mb-4 flex-wrap gap-2">
          <div className="flex items-center gap-2 sm:gap-4 flex-1 min-w-0">
            <button
              onClick={() => navigate('/chat')}
              className="p-2 hover:bg-[#f5e6b3]/30 rounded-lg transition-colors flex-shrink-0"
              title="Back to Chat"
            >
              <FiArrowLeft size={18} className="sm:w-5 sm:h-5 text-[#6B6B5E]" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg sm:text-2xl font-semibold text-[#2C2416] dark:text-[#F9F8F4] truncate">
                All Friends
              </h1>
              <p className="text-xs sm:text-sm text-[#6B6B5E] mt-0.5 truncate">
                {friends.length > 0 ? `${friends.length} friend${friends.length === 1 ? '' : 's'}` : 'No friends yet'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={loadFriends}
              className="px-2.5 py-2 sm:px-3 sm:py-2 bg-[#f5e6b3]/50 text-[#2C2416] rounded-xl hover:bg-[#f5e6b3] transition-all shadow-subtle font-medium text-xs sm:text-sm"
              title="Refresh friends list"
            >
              ↻
            </button>
            <button
              onClick={() => navigate('/chat')}
              className="px-3 py-2 sm:px-4 sm:py-2 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle font-medium text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2"
            >
              <FiUserPlus size={14} className="sm:w-4 sm:h-4" />
              <span className="hidden sm:inline">Add Friends</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-[#6B6B5E]" size={16} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search friends..."
            className="w-full pl-9 pr-4 py-2 sm:py-2.5 rounded-xl border border-[#E8E4D8] bg-white dark:bg-[#2A2A1F] text-[#2C2416] dark:text-[#F9F8F4] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3] text-sm sm:text-base"
          />
        </div>
      </div>

      {/* Friends List */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-6">
        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-[#f5e6b3]"></div>
            <p className="text-[#6B6B5E] mt-4">Loading friends...</p>
          </div>
        ) : friends.length === 0 ? (
          <div className="text-center py-12">
            <div className="w-20 h-20 rounded-full bg-[#f5e6b3]/30 flex items-center justify-center mx-auto mb-4">
              <FiUserPlus size={32} className="text-[#6B6B5E]" />
            </div>
            <h3 className="text-lg font-medium text-[#2C2416] dark:text-[#F9F8F4] mb-2">
              No friends yet
            </h3>
            <p className="text-sm text-[#6B6B5E] mb-4">
              Start adding friends to see them here
            </p>
            <button
              onClick={() => navigate('/chat')}
              className="px-6 py-2.5 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle font-medium text-sm"
            >
              Add Friends
            </button>
          </div>
        ) : filteredFriends.length === 0 ? (
          <div className="text-center py-8 sm:py-12">
            <p className="text-sm sm:text-base text-[#6B6B5E]">No friends found matching "{searchQuery}"</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {filteredFriends.map((friend) => {
              const friendId = friend.user._id || friend.user.id;
              const friendName = friend.user.displayName || friend.user.accountCode || friend.user.email || 'Friend';
              const friendCode = friend.user.accountCode || '';
              const friendAvatar = friend.user.avatar || '';
              const isOnline = friend.user.isOnline;
              
              return (
                <div
                  key={friendId}
                  className="bg-[#fdfaf5] dark:bg-[#2A2A1F] rounded-xl border border-[#E8E4D8] dark:border-[#3A3A2F] p-4 hover:shadow-premium transition-all"
                >
                  <div className="flex items-start gap-3 sm:gap-4 mb-3 sm:mb-4">
                    <div className="relative flex-shrink-0">
                      <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-sm sm:text-lg font-medium shadow-subtle">
                        {friendAvatar ? (
                          <img
                            src={friendAvatar}
                            alt={friendName}
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <span>{friendName[0]?.toUpperCase() || 'U'}</span>
                        )}
                      </div>
                      {isOnline && (
                        <div className="absolute bottom-0 right-0 w-4 h-4 bg-green-500 rounded-full border-2 border-[#fdfaf5]"></div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-[#2C2416] dark:text-[#F9F8F4] truncate text-sm sm:text-base">
                        {friendName}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#6B6B5E] truncate">@{friendCode}</p>
                      {isOnline ? (
                        <span className="text-xs text-green-600 dark:text-green-400 mt-0.5 sm:mt-1 inline-block">
                          Online
                        </span>
                      ) : (
                        <span className="text-xs text-[#6B6B5E] mt-0.5 sm:mt-1 inline-block">
                          Offline
                        </span>
                      )}
                    </div>
                  </div>
                  
                  <button
                    onClick={() => handleStartChat(friendId)}
                    className="w-full px-3 py-2 sm:px-4 sm:py-2.5 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle hover:shadow-premium font-medium text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2"
                  >
                    <FiMessageCircle size={14} className="sm:w-4 sm:h-4" />
                    <span className="hidden sm:inline">Send Message</span>
                    <span className="sm:hidden">Message</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Friends;


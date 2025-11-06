import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiX, FiUsers, FiExternalLink } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import { useSocket } from '../contexts/SocketContext';

const AllFriendsModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();
  const { setActiveConversation, loadConversations } = useChat();
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isOpen) {
      loadFriends();
    }
  }, [isOpen]);

  // Listen for friends updates via window events and Socket.io
  useEffect(() => {
    const handleFriendsUpdate = () => {
      loadFriends();
    };
    window.addEventListener('friendsUpdated', handleFriendsUpdate);
    return () => window.removeEventListener('friendsUpdated', handleFriendsUpdate);
  }, []);

  // Listen for real-time friend updates via Socket.io
  useEffect(() => {
    if (!socket) return;

    const handleFriendAdded = (data) => {
      console.log('[AllFriendsModal] Friend added via Socket.io:', data);
      // Always reload from server to ensure consistency
      loadFriends();
    };

    const handleFriendsUpdated = () => {
      console.log('[AllFriendsModal] Friends updated event received');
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
      console.log('[AllFriendsModal] Loading friends...');
      const response = await axios.get('/api/users/friends');
      const friendsList = response.data.friends || [];
      console.log('[AllFriendsModal] Loaded friends:', friendsList.length, friendsList);
      
      // Validate friends data structure
      const validFriends = friendsList.filter(f => f && f.user && (f.user._id || f.user.id));
      console.log('[AllFriendsModal] Valid friends after filtering:', validFriends.length);
      
      setFriends(validFriends);
    } catch (error) {
      console.error('[AllFriendsModal] Load friends error:', error);
      console.error('[AllFriendsModal] Error response:', error.response?.data);
      console.error('[AllFriendsModal] Error status:', error.response?.status);
      console.error('[AllFriendsModal] Request URL:', error.config?.url);
      
      // Retry on any error
      if (retryCount < 2) {
        console.log('[AllFriendsModal] Retrying load friends... (attempt', retryCount + 1, ')');
        setTimeout(() => loadFriends(retryCount + 1), 1500);
      } else {
        setFriends([]);
        if (error.response?.status === 404) {
          console.error('[AllFriendsModal] 404 Error - Endpoint not found');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStartChat = async (friendId) => {
    try {
      console.log('[AllFriendsModal] Starting chat with friend:', friendId);
      
      // Validate friendId
      if (!friendId) {
        alert('Invalid friend ID');
        return;
      }

      const response = await axios.post('/api/conversations', {
        type: 'direct',
        participants: [friendId]
      });
      
      console.log('[AllFriendsModal] Conversation created:', response.data);
      
      if (!response.data || !response.data.conversation) {
        throw new Error('No conversation returned from server');
      }
      
      // Ensure conversation has populated participants before setting as active
      try {
        const convResponse = await axios.get(`/api/conversations/${response.data.conversation._id}`);
        console.log('[AllFriendsModal] Reloaded conversation:', convResponse.data);
        setActiveConversation(convResponse.data.conversation);
      } catch (reloadError) {
        console.warn('[AllFriendsModal] Could not reload conversation, using original:', reloadError);
        setActiveConversation(response.data.conversation);
      }
      
      await loadConversations();
      onClose();
    } catch (error) {
      console.error('[AllFriendsModal] Start chat error:', error);
      console.error('[AllFriendsModal] Error response:', error.response?.data);
      const errorMessage = error.response?.data?.error || error.response?.data?.message || error.message || 'Failed to start chat. Please try again.';
      alert(errorMessage);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-[#fdfaf5] dark:bg-[#2A2A1F] rounded-2xl shadow-xl max-w-2xl w-full mx-4 max-h-[80vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E8E4D8] dark:border-[#3A3A2F] flex items-center justify-between">
          <h2 className="text-xl font-semibold text-[#2C2416] dark:text-[#F9F8F4] flex items-center gap-2">
            <FiUsers size={20} />
            All Friends {friends.length > 0 && `(${friends.length})`}
          </h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onClose();
                navigate('/friends');
              }}
              className="p-2 hover:bg-[#f5e6b3]/20 rounded-lg transition-colors"
              title="Open full friends page"
            >
              <FiExternalLink size={18} className="text-[#6B6B5E]" />
            </button>
            <button
              onClick={onClose}
              className="p-2 hover:bg-[#f5e6b3]/20 rounded-lg transition-colors"
            >
              <FiX size={20} className="text-[#6B6B5E]" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="text-center py-8 text-[#6B6B5E]">Loading...</div>
          ) : friends.length === 0 ? (
            <div className="text-center py-8 text-[#6B6B5E]">No friends yet</div>
          ) : (
            <div className="space-y-2">
              {friends.map((friend) => {
                const friendId = friend.user._id || friend.user.id;
                // Priority: name (registered) > displayName > accountCode > email
                const friendName = friend.user.name || friend.user.displayName || friend.user.accountCode || friend.user.email || 'Friend';
                const friendCode = friend.user.accountCode || '';
                const friendAvatar = friend.user.avatar || '';
                
                return (
                  <div
                    key={friendId}
                    className="flex items-center justify-between p-4 rounded-xl bg-[#fdfaf5] dark:bg-[#2A2A1F] border border-[#E8E4D8] dark:border-[#3A3A2F] hover:bg-[#f5e6b3]/10 hover:shadow-subtle transition-all"
                  >
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      <div className="w-14 h-14 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-base font-medium shadow-subtle flex-shrink-0 overflow-hidden">
                        {friendAvatar ? (
                          <img
                            src={friendAvatar.startsWith('http') ? friendAvatar : `${window.location.origin}${friendAvatar}`}
                            alt={friendName}
                            className="w-full h-full rounded-full object-cover"
                            crossOrigin="anonymous"
                            onError={(e) => {
                              e.target.style.display = 'none';
                              const parent = e.target.parentElement;
                              if (parent && !parent.querySelector('.friend-avatar-fallback')) {
                                const fallback = document.createElement('span');
                                fallback.className = 'friend-avatar-fallback text-base font-medium';
                                fallback.textContent = friendName[0]?.toUpperCase() || 'U';
                                parent.appendChild(fallback);
                              }
                            }}
                          />
                        ) : (
                          <span>{friendName[0]?.toUpperCase() || 'U'}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-[#2C2416] dark:text-[#F9F8F4] truncate text-base">
                          {friendName}
                        </p>
                        <p className="text-sm text-[#6B6B5E] truncate">@{friendCode}</p>
                        {friend.user.isOnline && (
                          <span className="text-xs text-green-600 dark:text-green-400 mt-1 inline-block">
                            Online
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => handleStartChat(friendId)}
                        className="px-5 py-2.5 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle hover:shadow-premium font-medium text-sm flex items-center gap-2"
                        title="Start Chat"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                        </svg>
                        Message
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AllFriendsModal;


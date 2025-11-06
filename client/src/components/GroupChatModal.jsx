import React, { useState, useEffect } from 'react';
import { FiX, FiUsers } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';

const GroupChatModal = ({ isOpen, onClose }) => {
  const [groupName, setGroupName] = useState('');
  const [friends, setFriends] = useState([]);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { loadConversations, setActiveConversation } = useChat();
  const { user } = useAuth();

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
  const { socket } = useSocket();
  useEffect(() => {
    if (!socket) return;

    const handleFriendAdded = (data) => {
      console.log('[GroupChatModal] Friend added via Socket.io');
      // Always reload from server to ensure consistency
      loadFriends();
    };

    const handleFriendsUpdated = () => {
      console.log('[GroupChatModal] Friends updated event received');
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
    try {
      console.log('[GroupChatModal] Loading friends...');
      const response = await axios.get('/api/users/friends');
      console.log('[GroupChatModal] Full API response:', response.data);
      
      const friendsList = response.data.friends || [];
      console.log('[GroupChatModal] Raw friends list:', friendsList);
      console.log('[GroupChatModal] Loaded friends count:', friendsList.length);
      
      // Validate friends data structure
      const validFriends = friendsList.filter(f => {
        if (!f) {
          console.warn('[GroupChatModal] Null friend entry');
          return false;
        }
        if (!f.user) {
          console.warn('[GroupChatModal] Friend missing user object:', f);
          return false;
        }
        if (!f.user._id && !f.user.id) {
          console.warn('[GroupChatModal] Friend user missing ID:', f.user);
          return false;
        }
        return true;
      });
      
      console.log('[GroupChatModal] Valid friends after filtering:', validFriends.length);
      console.log('[GroupChatModal] Sample valid friend:', validFriends[0]);
      
      setFriends(validFriends);
    } catch (error) {
      console.error('[GroupChatModal] Load friends error:', error);
      console.error('[GroupChatModal] Error response:', error.response?.data);
      console.error('[GroupChatModal] Error status:', error.response?.status);
      console.error('[GroupChatModal] Request URL:', error.config?.url);
      
      // Retry on any error (network or server)
      if (retryCount < 2) {
        console.log('[GroupChatModal] Retrying load friends... (attempt', retryCount + 1, ')');
        setTimeout(() => loadFriends(retryCount + 1), 1500);
      } else {
        setFriends([]);
        // Show helpful error message
        if (error.response?.status === 404) {
          console.error('[GroupChatModal] 404 Error - Endpoint not found');
        } else if (error.response?.status === 401) {
          console.error('[GroupChatModal] 401 Error - Authentication failed');
        } else {
          console.error('[GroupChatModal] Failed to load friends after retries');
        }
      }
    }
  };

  const handleToggleUser = (friend) => {
    const friendId = friend.user._id || friend.user.id;
    const isSelected = selectedUsers.find(u => {
      const userId = u._id || u.id;
      return userId && friendId && userId.toString() === friendId.toString();
    });
    
    if (isSelected) {
      setSelectedUsers(selectedUsers.filter(u => {
        const userId = u._id || u.id;
        return userId && friendId && userId.toString() !== friendId.toString();
      }));
    } else {
      setSelectedUsers([...selectedUsers, friend.user]);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      setError('Group name is required');
      return;
    }

    if (selectedUsers.length === 0) {
      setError('Select at least one friend');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const response = await axios.post('/api/conversations', {
        type: 'group',
        name: groupName.trim(),
        participants: selectedUsers.map(u => u._id)
      });

      await loadConversations();
      setActiveConversation(response.data.conversation);
      
      // Reset form
      setGroupName('');
      setSelectedUsers([]);
      onClose();
    } catch (error) {
      console.error('Create group error:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to create group';
      setError(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-50 flex items-center justify-center p-4">
      <div className="bg-[#fdfaf5] dark:bg-[#2A2A1F] rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E8E4D8] dark:border-[#3A3A2F] flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#2C2416] dark:text-[#F9F8F4] flex items-center gap-2">
            <FiUsers size={18} />
            Create Group Chat
          </h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-[#f5e6b3]/20 rounded transition-colors"
          >
            <FiX size={18} className="text-[#6B6B5E]" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Group Name */}
          <div>
            <label className="block text-sm font-medium mb-2 text-[#2C2416] dark:text-[#F9F8F4]">
              Group Name
            </label>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Enter group name"
              className="w-full px-4 py-2 rounded-xl border border-[#E8E4D8] bg-[#f8f5f0] text-[#2C2416] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
            />
          </div>

          {/* Friends List - Only Friends, No Search */}
          <div>
            <label className="block text-sm font-medium mb-2 text-[#2C2416] dark:text-[#F9F8F4]">
              Select Friends {selectedUsers.length > 0 ? `(${selectedUsers.length} selected)` : `(${friends.length} available)`}
            </label>
            {friends.length === 0 ? (
              <div className="bg-[#f5e6b3]/20 rounded-lg p-4 text-center">
                <p className="text-sm text-[#6B6B5E]">No friends yet. Add friends first to create a group.</p>
                <button
                  onClick={() => {
                    onClose();
                    window.location.href = '/chat';
                  }}
                  className="mt-3 px-4 py-2 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-all text-sm font-medium"
                >
                  Go Add Friends
                </button>
              </div>
            ) : (
              <div className="border border-[#E8E4D8] rounded-xl max-h-64 overflow-y-auto">
                {friends.map((friend) => {
                  const friendId = friend.user._id || friend.user.id;
                  const isSelected = selectedUsers.find(u => {
                    const userId = u._id || u.id;
                    return userId && friendId && userId.toString() === friendId.toString();
                  });
                  return (
                    <button
                      key={friend.user._id}
                      onClick={() => handleToggleUser(friend)}
                      className={`w-full px-4 py-3 text-left hover:bg-[#f5e6b3]/20 transition-colors flex items-center gap-3 ${
                        isSelected ? 'bg-[#f5e6b3]/30' : ''
                      }`}
                    >
                      <div className="w-10 h-10 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-xs font-medium flex-shrink-0 shadow-subtle">
                        {friend.user.avatar ? (
                          <img
                            src={friend.user.avatar}
                            alt={friend.user.displayName}
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <span>{friend.user.displayName?.[0]?.toUpperCase() || 'U'}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-[#2C2416] dark:text-[#F9F8F4] truncate">
                          {friend.user.displayName || friend.user.accountCode}
                        </div>
                        <div className="text-xs text-[#6B6B5E] truncate">
                          @{friend.user.accountCode}
                        </div>
                      </div>
                      {isSelected && (
                        <div className="w-5 h-5 rounded-full bg-[#f5e6b3] border-2 border-[#2C2416] flex items-center justify-center flex-shrink-0">
                          <span className="text-xs text-[#2C2416]">✓</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#E8E4D8] dark:border-[#3A3A2F] flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-[#6B6B5E] hover:text-[#2C2416] transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleCreateGroup}
            disabled={loading || !groupName.trim() || selectedUsers.length === 0 || friends.length === 0}
            className="px-6 py-2 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle hover:shadow-premium disabled:opacity-50 disabled:cursor-not-allowed font-medium"
          >
            {loading ? 'Creating...' : 'Create Group'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default GroupChatModal;

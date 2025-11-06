import React, { useState } from 'react';
import { FiUserPlus, FiUserMinus, FiUserX, FiSearch, FiCopy, FiCheck, FiX, FiCheckCircle } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import { useSocket } from '../contexts/SocketContext';

const FriendManagement = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { loadConversations, setActiveConversation } = useChat();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [friends, setFriends] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState('search'); // 'search', 'requests', 'friends'

  React.useEffect(() => {
    if (isOpen) {
      loadFriends();
      loadPendingRequests();
    }
  }, [isOpen]);

  // Listen for real-time friend updates via Socket.io
  React.useEffect(() => {
    if (!socket) return;

    const handleFriendRequestReceived = (data) => {
      console.log('[FriendManagement] Friend request received via Socket.io:', data);
      loadPendingRequests();
    };

    const handleFriendAdded = (data) => {
      console.log('[FriendManagement] Friend added via Socket.io:', data);
      // Always reload from server to ensure consistency
      loadFriends();
      loadPendingRequests();
    };

    const handleFriendsUpdated = () => {
      console.log('[FriendManagement] Friends updated event received');
      loadFriends();
      loadPendingRequests();
    };

    socket.on('friend_request_received', handleFriendRequestReceived);
    socket.on('friend_added', handleFriendAdded);
    socket.on('friends_updated', handleFriendsUpdated);

    return () => {
      socket.off('friend_request_received', handleFriendRequestReceived);
      socket.off('friend_added', handleFriendAdded);
      socket.off('friends_updated', handleFriendsUpdated);
    };
  }, [socket]);

  // Listen for notification click to open requests tab
  React.useEffect(() => {
    const handleOpenRequests = () => {
      setActiveTab('requests');
    };
    window.addEventListener('openFriendRequestsTab', handleOpenRequests);
    return () => window.removeEventListener('openFriendRequestsTab', handleOpenRequests);
  }, []);

  const loadFriends = async (retryCount = 0) => {
    try {
      console.log('[FriendManagement] Loading friends...');
      const response = await axios.get('/api/users/friends');
      const friendsList = response.data.friends || [];
      console.log('[FriendManagement] Loaded friends:', friendsList.length, friendsList);
      
      // Validate friends data structure
      const validFriends = friendsList.filter(f => f && f.user && (f.user._id || f.user.id));
      console.log('[FriendManagement] Valid friends after filtering:', validFriends.length);
      
      setFriends(validFriends);
    } catch (error) {
      console.error('[FriendManagement] Load friends error:', error);
      console.error('[FriendManagement] Error response:', error.response?.data);
      console.error('[FriendManagement] Error status:', error.response?.status);
      console.error('[FriendManagement] Request URL:', error.config?.url);
      
      // Retry on any error
      if (retryCount < 2) {
        console.log('[FriendManagement] Retrying load friends... (attempt', retryCount + 1, ')');
        setTimeout(() => loadFriends(retryCount + 1), 1500);
      } else {
        // Set empty array on error to prevent stale data
        setFriends([]);
        if (error.response?.status === 404) {
          console.error('[FriendManagement] 404 Error - Endpoint not found');
        }
      }
    }
  };

  const loadPendingRequests = async () => {
    try {
      const response = await axios.get('/api/users/friends/requests');
      setPendingRequests(response.data.requests || []);
    } catch (error) {
      console.error('Load pending requests error:', error);
    }
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    setLoading(true);
    try {
      const query = searchQuery.replace(/^@/, '').trim();
      
      if (!query) {
        setSearchResults([]);
        setLoading(false);
        return;
      }
      
      const response = await axios.get(`/api/users/search?q=${encodeURIComponent(query)}`);
      const users = response.data.users || [];
      setSearchResults(users);
    } catch (error) {
      console.error('Search error:', error);
      setSearchResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleAddFriend = async (userId) => {
    try {
      await axios.post('/api/users/friends/request', { userId });
      alert('Friend request sent!');
      setSearchQuery('');
      setSearchResults([]);
      loadPendingRequests();
    } catch (error) {
      alert(error.response?.data?.error || 'Failed to send friend request');
    }
  };

  const handleAcceptRequest = async (userId) => {
    try {
      console.log('[FriendManagement] Accepting friend request for:', userId);
      const response = await axios.post('/api/users/friends/accept', { userId });
      console.log('[FriendManagement] Accept response:', response.data);
      
      // Update friends list from response if available
      if (response.data?.friends) {
        console.log('[FriendManagement] Setting friends from response:', response.data.friends.length);
        setFriends(response.data.friends);
      } else {
        // Otherwise reload from server
        await loadFriends();
      }
      
      await loadPendingRequests();
      
      // Broadcast friends update event to refresh all components
      window.dispatchEvent(new CustomEvent('friendsUpdated'));
      
      // Show success message and switch tab
      if (response.data?.message) {
        setTimeout(() => {
          setActiveTab('friends');
        }, 100);
      }
    } catch (error) {
      console.error('Accept friend error:', error);
      console.error('Error response:', error.response?.data);
      alert(error.response?.data?.error || error.response?.data?.details || 'Failed to accept friend request');
      // Reload friends anyway in case it partially worked
      await loadFriends();
    }
  };

  const handleDeclineRequest = async (userId) => {
    try {
      if (confirm('Decline this friend request?')) {
        await axios.delete(`/api/users/friends/${userId}`);
        await loadPendingRequests();
      }
    } catch (error) {
      console.error('Decline request error:', error);
    }
  };

  const handleRemoveFriend = async (userId) => {
    try {
      if (confirm('Remove this friend from your list?')) {
        await axios.delete(`/api/users/friends/${userId}`);
        loadFriends();
      }
    } catch (error) {
      console.error('Remove friend error:', error);
    }
  };

  const handleBlockUser = async (userId) => {
    try {
      if (confirm('Block this user? You will not receive messages from them.')) {
        await axios.post('/api/users/friends/block', { userId });
        loadFriends();
        loadPendingRequests();
      }
    } catch (error) {
      alert(error.response?.data?.error || 'Failed to block user');
    }
  };

  const copyAccountCode = () => {
    navigator.clipboard.writeText(user?.accountCode || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleStartChat = async (friendId) => {
    try {
      const response = await axios.post('/api/conversations', {
        type: 'direct',
        participants: [friendId]
      });
      
      // Ensure conversation has populated participants before setting as active
      if (response.data.conversation) {
        // Reload conversation to ensure participants are fully populated
        const convResponse = await axios.get(`/api/conversations/${response.data.conversation._id}`);
        setActiveConversation(convResponse.data.conversation);
      } else {
        setActiveConversation(response.data.conversation);
      }
      
      await loadConversations();
      onClose();
    } catch (error) {
      console.error('Start chat error:', error);
      alert('Failed to start chat. Please try again.');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9998]"
      onClick={onClose}
    >
      <div
        className="bg-[#fdfaf5] dark:bg-[#2A2A1F] rounded-2xl shadow-xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 border-b border-[#E8E4D8] dark:border-[#3A3A2F]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-[#2C2416] dark:text-[#F9F8F4]">
              Friends & Contacts
            </h2>
            <button
              onClick={onClose}
              className="p-2 hover:bg-[#f5e6b3]/20 rounded-lg transition-colors"
            >
              <FiUserX size={20} className="text-[#6B6B5E]" />
            </button>
          </div>

          {/* Tabs */}
          <div className="flex gap-2 mb-4">
            <button
              onClick={() => setActiveTab('requests')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'requests'
                  ? 'bg-[#f5e6b3] text-[#2C2416] shadow-subtle'
                  : 'bg-[#f5e6b3]/20 text-[#6B6B5E] hover:bg-[#f5e6b3]/30'
              }`}
            >
              Requests {pendingRequests.length > 0 && (
                <span className="ml-1 bg-red-500 text-white text-xs px-1.5 py-0.5 rounded-full">
                  {pendingRequests.length}
                </span>
              )}
            </button>
            <button
              onClick={() => {
                setActiveTab('friends');
                loadFriends(); // Reload when switching to friends tab
              }}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'friends'
                  ? 'bg-[#f5e6b3] text-[#2C2416] shadow-subtle'
                  : 'bg-[#f5e6b3]/20 text-[#6B6B5E] hover:bg-[#f5e6b3]/30'
              }`}
            >
              Friends {friends.length > 0 && `(${friends.length})`}
            </button>
            <button
              onClick={() => setActiveTab('search')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === 'search'
                  ? 'bg-[#f5e6b3] text-[#2C2416] shadow-subtle'
                  : 'bg-[#f5e6b3]/20 text-[#6B6B5E] hover:bg-[#f5e6b3]/30'
              }`}
            >
              Search
            </button>
          </div>

          {/* Your Account Code */}
          <div className="bg-[#f5e6b3]/10 rounded-lg p-4 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[#6B6B5E] mb-1">Your Account Code</p>
                <p className="text-lg font-mono font-semibold text-[#2C2416] dark:text-[#F9F8F4]">
                  @{user?.accountCode}
                </p>
              </div>
              <button
                onClick={copyAccountCode}
                className="p-2 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors shadow-subtle"
                title="Copy account code"
              >
                {copied ? <FiCheck size={20} /> : <FiCopy size={20} />}
              </button>
            </div>
            <p className="text-xs text-[#6B6B5E] mt-2">
              Share this code with others to let them find and add you
            </p>
          </div>

          {/* Search Tab */}
          {activeTab === 'search' && (
            <form onSubmit={handleSearch} className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Enter account code (e.g., ABC123) or email..."
                className="flex-1 px-4 py-2 rounded-xl border border-[#E8E4D8] bg-[#f8f5f0] text-[#2C2416] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
              />
              <button
                type="submit"
                disabled={loading || !searchQuery.trim()}
                className="px-4 py-2 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle hover:shadow-premium disabled:opacity-50 font-medium"
              >
                <FiSearch size={20} />
              </button>
            </form>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Pending Requests Tab */}
          {activeTab === 'requests' && (
            <div>
              <h3 className="text-sm font-medium text-[#6B6B5E] mb-2">
                Friend Requests ({pendingRequests.length})
              </h3>
              {pendingRequests.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-[#6B6B5E]">No pending friend requests</p>
                </div>
              ) : (
                pendingRequests.map((request) => (
                  <div
                    key={request.userId}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-[#f5e6b3]/10 mb-2"
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <div className="w-10 h-10 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center shadow-subtle">
                        {request.user?.avatar ? (
                          <img src={request.user.avatar} alt={request.user.displayName} className="w-full h-full rounded-full" />
                        ) : (
                          <span>{(request.user?.name || request.user?.displayName || request.user?.accountCode || 'U')?.[0]?.toUpperCase()}</span>
                        )}
                      </div>
                      <div>
                        <p className="font-medium text-[#2C2416] dark:text-[#F9F8F4]">
                          {request.user?.name || request.user?.displayName || request.user?.accountCode || 'User'}
                        </p>
                        <p className="text-sm text-[#6B6B5E]">@{request.user?.accountCode}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleAcceptRequest(request.userId)}
                        className="px-4 py-2 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle font-medium text-sm flex items-center gap-1"
                      >
                        <FiCheckCircle size={16} />
                        Accept
                      </button>
                      <button
                        onClick={() => handleDeclineRequest(request.userId)}
                        className="px-4 py-2 bg-red-100 text-red-600 rounded-xl hover:bg-red-200 transition-all font-medium text-sm flex items-center gap-1"
                      >
                        <FiX size={16} />
                        Decline
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Search Results */}
          {activeTab === 'search' && searchQuery && (
            <div>
              <h3 className="text-sm font-medium text-[#6B6B5E] mb-2">
                Search Results {loading && '(Searching...)'}
              </h3>
              {loading && searchResults.length === 0 && (
                <p className="text-[#6B6B5E] text-center py-4">Searching...</p>
              )}
              {!loading && searchResults.length === 0 && searchQuery.trim() && (
                <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4 mb-4">
                  <p className="text-sm text-yellow-800 dark:text-yellow-200">
                    No users found with "{searchQuery}". 
                  </p>
                  <p className="text-xs text-yellow-600 dark:text-yellow-300 mt-1">
                    Make sure the account code is correct (e.g., ABC123) or try searching by email address.
                  </p>
                </div>
              )}
              {searchResults.length > 0 && searchResults.map((result) => (
                <div
                  key={result._id}
                  className="flex items-center justify-between p-3 rounded-lg hover:bg-[#f5e6b3]/10 mb-2"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center shadow-subtle">
                      {result.avatar ? (
                        <img src={result.avatar} alt={result.displayName} className="w-full h-full rounded-full" />
                      ) : (
                        <span>{(result.name || result.displayName || result.accountCode || 'U')?.[0]?.toUpperCase()}</span>
                      )}
                    </div>
                    <div>
                      <p className="font-medium text-[#2C2416] dark:text-[#F9F8F4]">
                        {result.name || result.displayName || result.accountCode || 'User'}
                      </p>
                      <p className="text-sm text-[#6B6B5E]">@{result.accountCode}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleAddFriend(result._id)}
                    className="px-4 py-2 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle text-sm flex items-center gap-2 font-medium"
                  >
                    <FiUserPlus size={16} />
                    Add
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Friends List */}
          {activeTab === 'friends' && (
            <div>
              <h3 className="text-sm font-medium text-[#6B6B5E] mb-2">
                Friends {friends.length > 0 && `(${friends.length})`}
              </h3>
              {friends.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-[#6B6B5E]">No friends yet</p>
                  <p className="text-xs text-[#6B6B5E] mt-2">Accept friend requests or search for users to add friends</p>
                </div>
              ) : (
                friends.map((friend) => (
                  <div
                    key={friend.user._id}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-[#f5e6b3]/10 mb-2"
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <div className="w-10 h-10 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center shadow-subtle">
                        {friend.user.avatar ? (
                          <img src={friend.user.avatar} alt={friend.user.displayName} className="w-full h-full rounded-full" />
                        ) : (
                          <span>{(friend.user.name || friend.user.displayName || friend.user.accountCode || 'U')?.[0]?.toUpperCase()}</span>
                        )}
                      </div>
                      <div className="flex-1">
                        <p className="font-medium text-[#2C2416] dark:text-[#F9F8F4]">
                          {friend.user.name || friend.user.displayName || friend.user.accountCode || 'Friend'}
                        </p>
                        <p className="text-sm text-[#6B6B5E]">@{friend.user.accountCode}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleStartChat(friend.user._id)}
                        className="px-3 py-1 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle text-sm font-medium"
                      >
                        Chat
                      </button>
                      <button
                        onClick={() => handleRemoveFriend(friend.user._id)}
                        className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                        title="Remove friend"
                      >
                        <FiUserMinus size={18} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default FriendManagement;







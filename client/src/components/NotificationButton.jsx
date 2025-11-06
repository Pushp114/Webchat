import React, { useState, useEffect } from 'react';
import { FiBell } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useAuth } from '../contexts/AuthContext';
import { useSocket } from '../contexts/SocketContext';

const NotificationButton = ({ onNotificationClick }) => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [pendingCount, setPendingCount] = useState(0);

  const loadPendingRequests = async () => {
    try {
      const response = await axios.get('/api/users/friends/requests');
      const requests = response.data.requests || [];
      setPendingCount(requests.length);
    } catch (error) {
      console.error('Load pending requests error:', error);
    }
  };

  useEffect(() => {
    if (user) {
      loadPendingRequests();
      // Keep polling as backup (reduced frequency)
      const interval = setInterval(loadPendingRequests, 60000); // 1 minute
      return () => clearInterval(interval);
    }
  }, [user]);

  // Listen for real-time friend request notifications via Socket.io
  useEffect(() => {
    if (!socket) return;

    const handleFriendRequestReceived = (data) => {
      console.log('[NotificationButton] Friend request received:', data);
      // Increment count immediately for real-time update
      setPendingCount(prev => prev + 1);
      // Also reload to ensure accuracy
      loadPendingRequests();
    };

    const handleFriendRequestAccepted = () => {
      // When someone accepts our request, reload to refresh count
      loadPendingRequests();
    };

    socket.on('friend_request_received', handleFriendRequestReceived);
    socket.on('friend_request_accepted', handleFriendRequestAccepted);

    return () => {
      socket.off('friend_request_received', handleFriendRequestReceived);
      socket.off('friend_request_accepted', handleFriendRequestAccepted);
    };
  }, [socket]);

  if (!user) return null;

  return (
    <button
      onClick={onNotificationClick}
      className="relative p-1.5 hover:bg-[#f5e6b3]/30 rounded-lg transition-colors flex-shrink-0"
      title="Friend Requests"
    >
      <FiBell size={16} className="text-[#6B6B5E]" />
      {pendingCount > 0 && (
        <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center shadow-lg">
          {pendingCount > 9 ? '9+' : pendingCount}
        </span>
      )}
    </button>
  );
};

export default NotificationButton;


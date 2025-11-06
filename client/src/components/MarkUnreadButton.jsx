import React from 'react';
import { FiCircle } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';

const MarkUnreadButton = ({ conversation }) => {
  const { loadConversations } = useChat();
  const { user } = useAuth();

  const handleMarkUnread = async (e) => {
    e.stopPropagation();
    if (!conversation?._id) return;

    try {
      await axios.put(`/api/conversations/${conversation._id}`, {
        lastRead: null
      });
      await loadConversations();
    } catch (error) {
      console.error('Mark unread error:', error);
    }
  };

  return (
    <button
      onClick={handleMarkUnread}
      className="p-1 hover:bg-secondary/20 dark:hover:bg-secondary/10 rounded transition-colors opacity-0 group-hover:opacity-100"
      title="Mark as unread"
    >
      <FiCircle size={11} className="text-text-secondary" />
    </button>
  );
};

export default MarkUnreadButton;







import React, { useState, useEffect } from 'react';
import { FiX, FiUsers, FiMessageCircle, FiUser } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';

const GroupInfoModal = ({ isOpen, onClose, conversation }) => {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(false);
  const { setActiveConversation, loadConversations } = useChat();
  const { user } = useAuth();

  useEffect(() => {
    if (isOpen && conversation) {
      loadMembers();
    }
  }, [isOpen, conversation]);

  const loadMembers = async () => {
    if (!conversation?.participants) return;
    
    try {
      // Get all participant users with full details
      const participants = conversation.participants || [];
      const memberData = participants.map(p => ({
        ...p,
        user: p.user?._id ? p.user : { _id: p.user } // Handle both populated and unpopulated
      }));
      
      setMembers(memberData);
    } catch (error) {
      console.error('Load members error:', error);
      setMembers(conversation?.participants || []);
    }
  };

  const handleMessageMember = async (member) => {
    try {
      const memberId = member.user?._id || member.user;
      if (!memberId) return;

      // Create or get direct conversation with this member
      const response = await axios.post('/api/conversations', {
        type: 'direct',
        participants: [memberId]
      });

      await loadConversations();
      setActiveConversation(response.data.conversation);
      onClose();
    } catch (error) {
      console.error('Message member error:', error);
      alert('Failed to start conversation');
    }
  };

  if (!isOpen || !conversation) return null;

  const currentUserId = user?._id?.toString() || user?.id?.toString();

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/70 z-[200] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#202C33] rounded-lg shadow-2xl w-full max-w-md max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between bg-[#008069] dark:bg-[#111B21]">
          <div className="flex items-center gap-3">
            <FiUsers size={20} className="text-white" />
            <h2 className="text-lg font-semibold text-white">
              {conversation.name || 'Group Info'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-white/10 rounded transition-colors"
          >
            <FiX size={18} className="text-white" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* Group Description */}
          {conversation.description && (
            <div className="mb-4 p-3 bg-gray-50 dark:bg-[#2A3942] rounded-lg">
              <p className="text-sm text-[#54656F] dark:text-[#8696A0]">{conversation.description}</p>
            </div>
          )}

          {/* Members List */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                Members ({members.length})
              </h3>
            </div>
            
            <div className="space-y-1">
              {members.map((member, idx) => {
                const memberId = member.user?._id?.toString() || member.user?.toString();
                const memberUser = typeof member.user === 'object' ? member.user : null;
                const isMe = memberId === currentUserId;
                
                return (
                  <div
                    key={memberId || idx}
                    className="flex items-center justify-between p-3 hover:bg-gray-50 dark:hover:bg-[#2A3942] rounded-lg transition-colors"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#25D366] text-white flex items-center justify-center text-sm font-medium flex-shrink-0">
                        {memberUser?.avatar ? (
                          <img
                            src={memberUser.avatar}
                            alt={memberUser.displayName}
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <span>{memberUser?.displayName?.[0]?.toUpperCase() || memberUser?.accountCode?.[0]?.toUpperCase() || '?'}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                          {memberUser?.displayName || memberUser?.accountCode || 'Unknown User'}
                          {isMe && ' (You)'}
                        </div>
                        {memberUser?.accountCode && (
                          <div className="text-xs text-[#54656F] dark:text-[#8696A0] truncate">
                            @{memberUser.accountCode}
                          </div>
                        )}
                        {member.role && member.role !== 'member' && (
                          <div className="text-xs text-[#25D366] font-medium">
                            {member.role === 'owner' ? '👑 Owner' : member.role === 'admin' ? '⭐ Admin' : ''}
                          </div>
                        )}
                      </div>
                    </div>
                    {!isMe && (
                      <button
                        onClick={() => handleMessageMember(member)}
                        className="p-2 hover:bg-gray-200 dark:hover:bg-[#3A4A52] rounded-lg transition-colors ml-2 flex-shrink-0"
                        title="Message"
                      >
                        <FiMessageCircle size={18} className="text-[#54656F] dark:text-[#8696A0]" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GroupInfoModal;






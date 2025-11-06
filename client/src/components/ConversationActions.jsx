import React, { useState, useRef, useEffect } from 'react';
import { FiMoreVertical, FiBookmark, FiVolume2, FiVolumeX, FiTrash2, FiArchive, FiUsers, FiStar, FiImage, FiSearch, FiUser, FiUserPlus, FiCamera } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { updateMenuPosition } from '../utils/menuPositioning';

const ConversationActions = ({ conversation, onShowGroupInfo, onShowSearch, onShowMediaGallery, onShowStarredMessages, onShowProfilePicture, onShowGroupPhoto, onShowAddMember }) => {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef(null);
  const buttonRef = useRef(null);
  const { loadConversations } = useChat();
  const { user } = useAuth();

  // Safety checks - prevent crashes
  if (!conversation || !conversation._id) {
    return null;
  }

  // Error boundary for menu - prevent breaking page
  const handleMenuToggle = (e) => {
    try {
      e.preventDefault();
      e.stopPropagation();
      setShowMenu(!showMenu);
    } catch (error) {
      console.error('Menu toggle error:', error);
      // Don't break page - just log error
    }
  };

  const participant = conversation.participants?.find(p => {
    const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
    const currentUserId = user?._id?.toString() || user?.id?.toString();
    return participantUserId === currentUserId;
  });
  const isPinned = participant?.pinned || false;
  const isMuted = participant?.mutedUntil && new Date(participant.mutedUntil) > new Date();
  const isArchived = participant?.archived || false;

  const handlePin = async () => {
    try {
      await axios.post(`/api/conversations/${conversation._id}/pin`);
      await loadConversations();
      setShowMenu(false);
    } catch (error) {
      console.error('Pin error:', error);
    }
  };

  const handleMute = async (mute = true) => {
    try {
      const muteUntil = mute ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000) : null;
      await axios.put(`/api/conversations/${conversation._id}`, {
        muteUntil
      });
      await loadConversations();
      setShowMenu(false);
    } catch (error) {
      console.error('Mute error:', error);
    }
  };

  const handleClearChat = async (forEveryone = false) => {
    if (!confirm(forEveryone 
      ? 'Clear all messages for everyone in this chat? This cannot be undone.' 
      : 'Clear all messages for yourself? This cannot be undone.'
    )) {
      return;
    }

    try {
      await axios.delete(`/api/conversations/${conversation._id}/messages`, {
        data: { forEveryone }
      });
      await loadConversations();
      setShowMenu(false);
    } catch (error) {
      console.error('Clear chat error:', error);
      alert(error.response?.data?.error || 'Failed to clear chat');
    }
  };

  const handleArchive = async () => {
    try {
      await axios.put(`/api/conversations/${conversation._id}`, {
        archived: !isArchived
      });
      await loadConversations();
      setShowMenu(false);
    } catch (error) {
      console.error('Archive error:', error);
    }
  };

  const handleDeleteChat = async () => {
    if (!conversation || !conversation._id) {
      console.error('ConversationActions: No conversation provided');
      return;
    }

    const isDirect = conversation.type === 'direct';
    const isGroupOwner = conversation.type === 'group' && participant?.role === 'owner';
    
    const confirmMessage = isDirect
      ? 'Delete this chat? You will be removed from this conversation. This cannot be undone.'
      : isGroupOwner
      ? 'Delete this group chat? This will delete the group and all messages for everyone. This cannot be undone.'
      : 'Leave this chat? You will be removed from this conversation.';

    if (!confirm(confirmMessage)) {
      return;
    }

    try {
      await axios.delete(`/api/conversations/${conversation._id}`);
      await loadConversations();
      setShowMenu(false);
      // Navigate away if this was the active conversation
      window.location.href = '/chat';
    } catch (error) {
      console.error('Delete chat error:', error);
      alert(error.response?.data?.error || 'Failed to delete chat');
    }
  };

  // Smart menu positioning - ensures menu is always fully visible and locked to viewport
  useEffect(() => {
    if (showMenu && menuRef.current && buttonRef.current) {
      // Small delay to ensure menu is rendered and we can measure it
      const timer = setTimeout(() => {
        if (menuRef.current && buttonRef.current) {
          // Get button position
          const buttonRect = buttonRef.current.getBoundingClientRect();
          
          // Calculate menu position relative to viewport (locked)
          const menuRect = menuRef.current.getBoundingClientRect();
          const viewportWidth = window.innerWidth;
          const viewportHeight = window.innerHeight;
          
          // Position menu - prefer bottom-right, but adjust if needed
          let top = buttonRect.bottom + 4;
          let right = viewportWidth - buttonRect.right;
          
          // If menu goes below viewport, show above
          if (top + menuRect.height > viewportHeight - 8) {
            top = buttonRect.top - menuRect.height - 4;
          }
          
          // If menu goes right of viewport, align right edge
          if (buttonRect.right - menuRect.width < 8) {
            right = 8;
          }
          
          // Ensure menu stays within viewport
          top = Math.max(8, Math.min(top, viewportHeight - menuRect.height - 8));
          
          menuRef.current.style.position = 'fixed';
          menuRef.current.style.top = `${top}px`;
          menuRef.current.style.right = `${right}px`;
          menuRef.current.style.left = 'auto';
          menuRef.current.style.bottom = 'auto';
        }
      }, 10);

      return () => clearTimeout(timer);
    }
  }, [showMenu]);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        onClick={(e) => {
          try {
            e.preventDefault();
            e.stopPropagation();
            handleMenuToggle(e);
          } catch (error) {
            console.error('Error toggling menu:', error);
            setShowMenu(false); // Reset on error
          }
        }}
        className="p-1.5 sm:p-2 hover:bg-gray-200/50 dark:hover:bg-gray-700/50 rounded-lg transition-colors flex items-center justify-center opacity-100 touch-manipulation cursor-pointer z-10"
        title="More options"
        type="button"
      >
        <FiMoreVertical size={14} className="sm:w-4.5 sm:h-4.5 text-[#54656F] dark:text-[#8696A0]" />
      </button>

      {showMenu && (
        <>
          <div
            className="fixed inset-0 z-[9997] bg-black/5"
            onClick={(e) => {
              // Only close if clicking directly on overlay, not on menu
              if (e.target === e.currentTarget) {
                setShowMenu(false);
              }
            }}
            onMouseDown={(e) => {
              // Prevent clicks from reaching menu
              if (e.target === e.currentTarget) {
                e.stopPropagation();
              }
            }}
          />
          <div 
            ref={menuRef}
            className="fixed bg-white dark:bg-[#202C33] rounded-lg shadow-2xl py-1 min-w-[220px] max-w-[280px] z-[10000] border border-gray-200 dark:border-gray-700 overflow-hidden"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            style={{ 
              // Will be positioned by updateMenuPosition utility
              top: 'auto',
              right: 'auto',
              maxHeight: 'calc(100vh - 40px)',
              overflowY: 'auto'
            }}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                handlePin();
                setShowMenu(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-3 text-[#111B21] dark:text-[#E9EDEF] text-sm font-normal transition-colors cursor-pointer"
            >
              <FiBookmark size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
              {isPinned ? 'Unpin' : 'Pin'} Conversation
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                handleArchive();
                setShowMenu(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-3 text-[#111B21] dark:text-[#E9EDEF] text-sm font-normal transition-colors cursor-pointer"
            >
              <FiArchive size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
              {isArchived ? 'Unarchive' : 'Archive'} Chat
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                handleMute(!isMuted);
                setShowMenu(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-3 text-[#111B21] dark:text-[#E9EDEF] text-sm font-normal transition-colors cursor-pointer"
            >
              {isMuted ? <FiVolume2 size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" /> : <FiVolumeX size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />}
              {isMuted ? 'Unmute' : 'Mute'} Notifications
            </button>
            {conversation.type !== 'direct' && (
              <>
                {onShowGroupInfo && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      try {
                        onShowGroupInfo();
                        setShowMenu(false);
                      } catch (error) {
                        console.error('Error showing group info:', error);
                        setShowMenu(false);
                      }
                    }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-3 text-[#111B21] dark:text-[#E9EDEF] text-sm font-normal transition-colors cursor-pointer"
                  >
                    <FiUsers size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                    Group Info
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (onShowAddMember) onShowAddMember();
                    setShowMenu(false);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
                >
                  <FiUserPlus size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                  Add Member
                </button>
              </>
            )}
            <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
            {conversation?.type === 'direct' && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (onShowProfilePicture) onShowProfilePicture();
                  setShowMenu(false);
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
              >
                <FiUser size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                Add Profile Picture
              </button>
            )}
            {conversation?.type !== 'direct' && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (onShowGroupPhoto) onShowGroupPhoto();
                  setShowMenu(false);
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
              >
                <FiCamera size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                Change Group Photo
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (onShowSearch) onShowSearch();
                setShowMenu(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
            >
              <FiSearch size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
              Search
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (onShowMediaGallery) onShowMediaGallery();
                setShowMenu(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
            >
              <FiImage size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
              Media, Links & Docs
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (onShowStarredMessages) onShowStarredMessages();
                setShowMenu(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
            >
              <FiStar size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
              Starred Messages
            </button>
            <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
            <button
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                handleDeleteChat();
                setShowMenu(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              className="w-full px-4 py-3 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-red-600 dark:text-red-400 text-sm font-normal transition-colors cursor-pointer"
            >
              <FiTrash2 size={14} className="sm:w-4 sm:h-4" />
              Delete Chat
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default ConversationActions;















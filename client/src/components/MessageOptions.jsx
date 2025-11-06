import React, { useState, useRef, useEffect } from 'react';
import { FiMoreVertical, FiTrash2, FiEdit, FiCopy, FiStar, FiCornerUpRight, FiArrowLeft, FiDownload } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { updateMenuPosition } from '../utils/menuPositioning';

const MessageOptions = ({ message, onEdit, onReply, onForward, position = 'bottom', imageUrl = null }) => {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef(null);
  const buttonRef = useRef(null);
  const { loadMessages, activeConversation, messages, setMessages } = useChat();
  const { user } = useAuth();

  // Safety checks - prevent crashes
  if (!message || !message._id) {
    return null;
  }

  const senderId = message.senderId?._id?.toString() || message.senderId?.toString() || message.senderId;
  const currentUserId = user?._id?.toString() || user?._id || user?.id;
  const isOwnMessage = senderId && currentUserId && senderId.toString() === currentUserId.toString();
  const isStarred = message.starred || false;

  // Smart menu positioning - ensures menu is always fully visible
  useEffect(() => {
    if (showMenu && menuRef.current && buttonRef.current) {
      // Small delay to ensure menu is rendered and we can measure it
      const timer = setTimeout(() => {
        if (menuRef.current && buttonRef.current) {
          updateMenuPosition(buttonRef.current, menuRef.current, {
            preferredPosition: position === 'top' ? 'top' : 'bottom',
            preferredAlign: 'right',
            margin: 4,
            viewportPadding: 8
          });
        }
      }, 10);

      return () => clearTimeout(timer);
    }
  }, [showMenu, position]);

  const handleDelete = async (forEveryone = false) => {
    try {
      await axios.delete(`/api/messages/${message._id}`, {
        data: { forEveryone }
      });
      
      // Update local state immediately for instant UI update
      if (activeConversation?._id && messages[activeConversation._id]) {
        if (forEveryone) {
          // Mark as deleted for everyone
          setMessages(prev => ({
            ...prev,
            [activeConversation._id]: prev[activeConversation._id].map(m => 
              (m._id === message._id || m.id === message._id) 
                ? { ...m, deleted: { forEveryone: true } }
                : m
            )
          }));
        } else {
          // Remove from local list (deleted for me) - only affects the current user
          // The server stores this per-user, so it won't affect the receiver
          setMessages(prev => ({
            ...prev,
            [activeConversation._id]: prev[activeConversation._id].filter(m => 
              m._id !== message._id && m.id !== message._id
            )
          }));
        }
      }
      
      setShowMenu(false);
    } catch (error) {
      console.error('Delete message error:', error);
      alert('Failed to delete message');
    }
  };

  const handleCopy = async () => {
    try {
      // Decrypt message before copying
      const { decryptMessage } = await import('../utils/messageEncryption');
      const result = await decryptMessage(
        message.ciphertext,
        message.nonce,
        message.conversationId,
        message.senderId?._id || message.senderId,
        activeConversation?.type
      );
      if (result.success) {
        navigator.clipboard.writeText(result.plaintext);
      } else {
        navigator.clipboard.writeText(message.ciphertext || '');
      }
      setShowMenu(false);
    } catch (error) {
      navigator.clipboard.writeText(message.ciphertext || '');
      setShowMenu(false);
    }
  };

  const handleStar = async () => {
    try {
      await axios.post(`/api/messages/${message._id}/star`, { starred: !isStarred });
      if (activeConversation?._id && messages[activeConversation._id]) {
        setMessages(prev => ({
          ...prev,
          [activeConversation._id]: prev[activeConversation._id].map(m => 
            (m._id === message._id || m.id === message._id) 
              ? { ...m, starred: !isStarred }
              : m
          )
        }));
      }
      setShowMenu(false);
    } catch (error) {
      console.error('Star message error:', error);
    }
  };

  const handleForward = () => {
    if (onForward) {
      onForward(message);
    }
  };

  const handleReply = () => {
    if (onReply) {
      onReply(message);
    }
  };

  const handleEdit = () => {
    if (onEdit) {
      onEdit(message);
    }
  };

  // Image-specific actions
  const handleCopyImage = async () => {
    if (!imageUrl) return;
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type]: blob })
      ]);
      setShowMenu(false);
    } catch (error) {
      console.error('Copy image error:', error);
      alert('Failed to copy image. Please try downloading instead.');
    }
  };

  const handleDownloadImage = () => {
    if (!imageUrl) return;
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = message.attachment?.filename || 'image.jpg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowMenu(false);
  };

  const isImageMessage = message.messageType === 'image' && message.attachment?.url;

  return (
    <div className="relative" style={{ pointerEvents: 'auto', zIndex: 10 }}>
      <button
        ref={buttonRef}
        onClick={(e) => {
          try {
            e.preventDefault();
            e.stopPropagation();
            setShowMenu(!showMenu);
          } catch (error) {
            console.error('Error toggling message menu:', error);
          }
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
        className="p-1 sm:p-1.5 hover:bg-gray-200/50 dark:hover:bg-gray-700/50 rounded transition-colors opacity-100 flex items-center justify-center touch-manipulation cursor-pointer"
        type="button"
        style={{ pointerEvents: 'auto' }}
      >
        <FiMoreVertical size={12} className="sm:w-3.5 sm:h-3.5 text-gray-600 dark:text-gray-400" />
      </button>

      {showMenu && (
        <>
          <div
            className="fixed inset-0 z-[9998] bg-transparent"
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
            className="absolute bg-white dark:bg-[#202C33] rounded-lg shadow-2xl py-1 min-w-[200px] max-w-[260px] z-[10000] border border-gray-200 dark:border-gray-700 overflow-hidden"
            onClick={(e) => {
              // Only stop propagation, don't prevent default to allow button clicks
              e.stopPropagation();
            }}
            onMouseDown={(e) => {
              // Only stop propagation on the container, allow button clicks
              if (e.target === e.currentTarget) {
                e.stopPropagation();
              }
            }}
            style={{ 
              // Initial position - smart positioning will adjust
              right: '0',
              top: position === 'top' ? 'auto' : '100%',
              bottom: position === 'top' ? '100%' : 'auto',
              marginTop: position === 'top' ? '0' : '4px',
              marginBottom: position === 'top' ? '4px' : '0',
              maxHeight: 'calc(100vh - 80px)',
              overflowY: 'auto'
            }}
          >
            {isOwnMessage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setShowMenu(false);
                  // Use setTimeout to ensure menu closes before handler executes
                  setTimeout(() => {
                    handleEdit();
                  }, 0);
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                }}
                className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
              >
                <FiEdit size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                setShowMenu(false);
                // Use setTimeout to ensure menu closes before handler executes
                setTimeout(() => {
                  handleReply();
                }, 0);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
              className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
            >
              <FiArrowLeft size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
              Reply
            </button>
            {isImageMessage ? (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    handleCopyImage();
                    setShowMenu(false);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
                >
                  <FiCopy size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                  Copy Image
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    handleDownloadImage();
                    setShowMenu(false);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
                >
                  <FiDownload size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                  Download
                </button>
              </>
            ) : (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  handleCopy();
                  setShowMenu(false);
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
              >
                <FiCopy size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                Copy
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                handleStar();
                setShowMenu(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
              }}
              className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
            >
              <FiStar size={14} className={`sm:w-4 sm:h-4 ${isStarred ? 'text-yellow-500 fill-yellow-500' : 'text-[#54656F] dark:text-[#8696A0]'}`} />
              {isStarred ? 'Unstar' : 'Star'} Message
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                setShowMenu(false);
                // Use setTimeout to ensure menu closes before handler executes
                setTimeout(() => {
                  handleForward();
                }, 0);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
              className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
            >
              <FiCornerUpRight size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
              Forward
            </button>
            {isOwnMessage && (
              <>
                <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    handleDelete(false);
                    setShowMenu(false);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation cursor-pointer"
                >
                  <FiTrash2 size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0]" />
                  Delete for me
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    handleDelete(true);
                    setShowMenu(false);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-3 text-red-600 dark:text-red-400 text-sm font-normal transition-colors cursor-pointer"
                >
                  <FiTrash2 size={16} />
                  Delete for everyone
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default MessageOptions;


















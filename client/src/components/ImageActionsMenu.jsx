import React, { useState, useRef, useEffect } from 'react';
import { FiCopy, FiDownload, FiTrash2, FiMoreVertical } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import MessageReactions from './MessageReactions';

const ImageActionsMenu = ({ message, imageUrl, isOwn, position = 'top' }) => {
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef(null);
  const buttonRef = useRef(null);
  const { loadMessages, activeConversation, messages, setMessages } = useChat();
  const { user } = useAuth();

  // Check for guest user
  const tempUserId = localStorage.getItem('tempUserId');
  const effectiveUser = user || (tempUserId ? {
    _id: tempUserId,
    id: tempUserId,
    displayName: localStorage.getItem('tempUserName') || 'Guest',
    isGuest: true
  } : null);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target) &&
          buttonRef.current && !buttonRef.current.contains(event.target)) {
        setShowMenu(false);
      }
    };

    if (showMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showMenu]);

  const handleCopyImage = async () => {
    try {
      // Fetch image as blob
      const response = await fetch(imageUrl.startsWith('http') ? imageUrl : `${window.location.origin}${imageUrl}`);
      const blob = await response.blob();
      
      // Copy to clipboard
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type]: blob })
      ]);
      
      // Show feedback (you can add toast notification here)
      setShowMenu(false);
    } catch (error) {
      console.error('Copy image error:', error);
      // Fallback: copy image URL
      try {
        await navigator.clipboard.writeText(imageUrl);
      } catch (e) {
        alert('Failed to copy image. Please try downloading instead.');
      }
    }
  };

  const handleDownloadImage = () => {
    const link = document.createElement('a');
    link.href = imageUrl.startsWith('http') ? imageUrl : `${window.location.origin}${imageUrl}`;
    link.download = `chat-image-${message._id || Date.now()}.jpg`;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowMenu(false);
  };

  const handleDelete = async (forEveryone = false) => {
    try {
      await axios.delete(`/api/messages/${message._id}`, {
        data: { forEveryone }
      });
      
      // Update local state
      if (activeConversation?._id && messages[activeConversation._id]) {
        if (forEveryone) {
          setMessages(prev => ({
            ...prev,
            [activeConversation._id]: prev[activeConversation._id].map(m => 
              (m._id === message._id || m.id === message._id) 
                ? { ...m, deleted: { forEveryone: true } }
                : m
            )
          }));
        } else {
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

  if (!message || !imageUrl) return null;

  const senderId = message.senderId?._id?.toString() || message.senderId?.toString() || message.senderId;
  const currentUserId = effectiveUser?._id?.toString() || effectiveUser?._id || effectiveUser?.id;
  const isOwnMessage = senderId && currentUserId && senderId.toString() === currentUserId.toString();

  return (
    <div className="relative inline-flex items-center gap-1">
      {/* Emoji Reactions Button */}
      <div className="opacity-0 group-hover:opacity-100 transition-opacity">
        <MessageReactions message={message} />
      </div>
      
      {/* Actions Menu Button */}
      <button
        ref={buttonRef}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setShowMenu(!showMenu);
        }}
        className="p-1.5 sm:p-2 hover:bg-black/20 dark:hover:bg-white/20 rounded-lg transition-colors opacity-0 group-hover:opacity-100 backdrop-blur-sm bg-black/30 dark:bg-black/50"
        title="Image actions"
      >
        <FiMoreVertical size={14} className="sm:w-4 sm:h-4 text-white" />
      </button>

      {showMenu && (
        <>
          <div
            className="fixed inset-0 z-[160] bg-transparent"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(false);
            }}
          />
          <div
            ref={menuRef}
            className="absolute bg-white dark:bg-[#202C33] rounded-lg shadow-2xl py-1 min-w-[180px] max-w-[260px] z-[170] border border-gray-200 dark:border-gray-700 overflow-hidden"
            style={{
              right: '0',
              [position === 'top' ? 'bottom' : 'top']: '100%',
              marginBottom: position === 'top' ? '8px' : '0',
              marginTop: position === 'bottom' ? '8px' : '0',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={handleCopyImage}
              className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation"
            >
              <FiCopy size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0] flex-shrink-0" />
              Copy Image
            </button>
            <button
              onClick={handleDownloadImage}
              className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation"
            >
              <FiDownload size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0] flex-shrink-0" />
              Download
            </button>
            {isOwnMessage && (
              <>
                <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
                <button
                  onClick={() => handleDelete(false)}
                  className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-gray-100 dark:hover:bg-[#2A3942] flex items-center gap-2 sm:gap-3 text-[#111B21] dark:text-[#E9EDEF] text-xs sm:text-sm font-normal transition-colors touch-manipulation"
                >
                  <FiTrash2 size={14} className="sm:w-4 sm:h-4 text-[#54656F] dark:text-[#8696A0] flex-shrink-0" />
                  Delete for me
                </button>
                <button
                  onClick={() => handleDelete(true)}
                  className="w-full px-3 py-2.5 sm:px-4 sm:py-3 text-left hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2 sm:gap-3 text-red-600 dark:text-red-400 text-xs sm:text-sm font-normal transition-colors touch-manipulation"
                >
                  <FiTrash2 size={14} className="sm:w-4 sm:h-4 flex-shrink-0" />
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

export default ImageActionsMenu;


import React, { useState, useRef, useEffect } from 'react';
import { FiSmile, FiPlus } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';
import { updateMenuPosition } from '../utils/menuPositioning';
import { emojiSearch } from '../utils/emojiSearch';

const MessageReactions = ({ message }) => {
  const [showPicker, setShowPicker] = useState(false);
  const [showFullPicker, setShowFullPicker] = useState(false);
  const [emojiSearchQuery, setEmojiSearchQuery] = useState('');
  const pickerRef = useRef(null);
  const buttonRef = useRef(null);
  const fullPickerRef = useRef(null);
  const { loadMessages, activeConversation, messages, setMessages } = useChat();
  const { user } = useAuth();

  // Smart positioning for emoji picker
  useEffect(() => {
    if (showPicker && pickerRef.current && buttonRef.current) {
      const timer = setTimeout(() => {
        if (pickerRef.current && buttonRef.current) {
          updateMenuPosition(buttonRef.current, pickerRef.current, {
            preferredPosition: 'top',
            preferredAlign: 'left',
            margin: 4,
            viewportPadding: 8
          });
        }
      }, 10);

      return () => clearTimeout(timer);
    }
  }, [showPicker]);

  // Smart positioning for full emoji picker
  useEffect(() => {
    if (showFullPicker && fullPickerRef.current && buttonRef.current) {
      const timer = setTimeout(() => {
        if (fullPickerRef.current && buttonRef.current) {
          updateMenuPosition(buttonRef.current, fullPickerRef.current, {
            preferredPosition: 'top',
            preferredAlign: 'left',
            margin: 8,
            viewportPadding: 8
          });
        }
      }, 10);

      return () => clearTimeout(timer);
    }
  }, [showFullPicker]);
  
  const commonEmojis = ['😀', '😂', '❤️', '👍', '👎', '🔥', '🎉', '😮', '😢', '😡', '💯', '👏'];
  
  // Extended emoji library (more emojis)
  const extendedEmojis = [
    '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇', '🙂', '🙃',
    '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚', '😋', '😛', '😝', '😜',
    '🤪', '🤨', '🧐', '🤓', '😎', '🤩', '🥳', '😏', '😒', '😞', '😔', '😟',
    '😕', '🙁', '☹️', '😣', '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠',
    '😡', '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🤗',
    '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑', '😬', '🙄', '😯', '😦', '😧',
    '😮', '😲', '🥱', '😴', '🤤', '😪', '😵', '🤐', '🥴', '🤢', '🤮', '🤧',
    '😷', '🤒', '🤕', '🤑', '🤠', '😈', '👿', '👹', '👺', '🤡', '💩', '👻',
    '💀', '☠️', '👽', '👾', '🤖', '🎃', '😺', '😸', '😹', '😻', '😼', '😽',
    '🙀', '😿', '😾', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎',
    '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟', '☮️', '✝️',
    '☪️', '🕉️', '☸️', '✡️', '🔯', '🕎', '☯️', '☦️', '🛐', '⛎', '♈', '♉',
    '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓', '🆔', '⚛️', '🉑',
    '☢️', '☣️', '📴', '📳', '🈶', '🈚', '🈸', '🈺', '🈷️', '✴️', '🆚', '💮',
    '🉐', '㊙️', '㊗️', '🈴', '🈵', '🈹', '🈲', '🅰️', '🅱️', '🆎', '🆑', '🅾️',
    '🆘', '❌', '⭕', '🛑', '⛔', '📛', '🚫', '💯', '💢', '♨️', '🚷', '🚯',
    '🚳', '🚱', '🔞', '📵', '🚭', '❗', '❓', '❕', '❔', '‼️', '⁉️', '🔅',
    '🔆', '〽️', '⚠️', '🚸', '🔱', '⚜️', '🔰', '♻️', '✅', '🈯', '💹', '❇️',
    '✳️', '❎', '🌐', '💠', 'Ⓜ️', '🌀', '💤', '🏧', '🚾', '♿', '🅿️', '🈳',
    '🈂️', '🛂', '🛃', '🛄', '🛅', '🚹', '🚺', '🚼', '🚻', '🚮', '🎦', '📶',
    '🈁', '🔣', 'ℹ️', '🔤', '🔡', '🔠', '🔢', '🎵', '🎶', '➕', '➖', '➗',
    '✖️', '💲', '💱', '™️', '©️', '®️', '〰️', '➰', '➿', '🔚', '🔙', '🔛',
    '🔜', '🔝', '🛐', '⚠️', '🚸', '🔱', '⚜️', '🔰', '♻️', '✅', '🈯', '💹'
  ];
  
  // Get filtered emojis based on search
  const getFilteredEmojis = () => {
    if (!emojiSearchQuery.trim()) {
      return extendedEmojis;
    }
    const results = emojiSearch(emojiSearchQuery);
    return results.map(r => r.emoji).slice(0, 100);
  };

  const handleReaction = async (emoji) => {
    if (!message._id) return;
    
    // Get user ID (support guest users)
    const tempUserId = localStorage.getItem('tempUserId');
    const userId = user?._id || user?.id || tempUserId;
    
    if (!userId) {
      console.error('No user ID for reaction');
      return;
    }
    
    try {
      const response = await axios.post(`/api/messages/${message._id}/reaction`, { 
        emoji,
        userId: userId // Include userId for guest users
      });
      
      // Update local state immediately for instant UI update
      if (activeConversation?._id && messages[activeConversation._id]) {
        setMessages(prev => ({
          ...prev,
          [activeConversation._id]: prev[activeConversation._id].map(m => {
            if ((m._id === message._id || m.id === message._id)) {
              // Use reactions from response if available
              const updatedReactions = response.data?.message?.reactions || message.reactions || [];
              return { ...m, reactions: updatedReactions };
            }
            return m;
          })
        }));
      }
      
      setShowPicker(false);
    } catch (error) {
      console.error('Reaction error:', error);
      // Fallback: reload messages if update fails
      if (activeConversation?._id) {
        await loadMessages(activeConversation._id);
      }
    }
  };

  return (
    <div className="relative" style={{ pointerEvents: 'auto', zIndex: 10 }}>
      <button
        ref={buttonRef}
        data-message-id={message._id}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setShowPicker(!showPicker);
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
        className="reaction-button p-1 sm:p-1.5 hover:bg-[#f5e6b3]/30 dark:hover:bg-[#f5e6b3]/20 rounded transition-colors opacity-100 touch-manipulation cursor-pointer"
        title="Add reaction"
        type="button"
        style={{ pointerEvents: 'auto' }}
      >
        <FiSmile size={12} className="sm:w-3.5 sm:h-3.5 text-[#6B6B5E]" />
      </button>

      {showPicker && (
        <>
          <div
            className="fixed inset-0 z-[9997]"
            onClick={() => setShowPicker(false)}
          />
          <div
            ref={pickerRef}
            className="absolute bg-white/95 dark:bg-[#2A2A1F]/95 backdrop-blur-lg rounded-xl shadow-2xl border-2 border-[#f5e6b3]/30 dark:border-[#f5e6b3]/20 p-2 sm:p-3 z-[9999] w-[200px] sm:w-[240px] max-h-[240px] sm:max-h-[280px] overflow-y-auto ring-2 ring-[#f5e6b3]/10"
            style={{
              // Initial position - smart positioning will adjust
              bottom: '100%',
              left: '0',
              marginBottom: '4px'
            }}
          >
            <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 sm:gap-2">
              {/* + Button to add more emojis - opens full emoji library */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setShowFullPicker(true);
                  setShowPicker(false);
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                }}
                className="text-lg sm:text-xl hover:scale-125 active:scale-110 transition-transform p-1.5 sm:p-2 hover:bg-[#f5e6b3]/40 dark:hover:bg-[#f5e6b3]/20 rounded-lg cursor-pointer aspect-square flex items-center justify-center touch-manipulation border-2 border-dashed border-[#f5e6b3] dark:border-[#f5e6b3]/50 bg-[#f8f5f0] dark:bg-[#2A2A1F]"
                title="Add more emojis"
                type="button"
              >
                <FiPlus size={16} className="text-[#6B6B5E] dark:text-[#E9EDEF]" />
              </button>
              {commonEmojis.map((emoji) => (
                <button
                  key={emoji}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    handleReaction(emoji);
                    setShowPicker(false);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  className="text-xl sm:text-2xl hover:scale-125 active:scale-110 transition-transform p-1.5 sm:p-2 hover:bg-[#f5e6b3]/40 dark:hover:bg-[#f5e6b3]/20 rounded-lg cursor-pointer aspect-square flex items-center justify-center touch-manipulation"
                  title={`React with ${emoji}`}
                  type="button"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Full Emoji Library Picker - opens when + button clicked */}
      {showFullPicker && (
        <>
          <div
            className="fixed inset-0 z-[9996] bg-black/5"
            onClick={(e) => {
              // Only close if clicking directly on overlay, not on picker
              if (e.target === e.currentTarget) {
                setShowFullPicker(false);
                setEmojiSearchQuery('');
              }
            }}
            onMouseDown={(e) => {
              // Prevent clicks from reaching picker
              if (e.target === e.currentTarget) {
                e.stopPropagation();
              }
            }}
          />
          <div
            ref={fullPickerRef}
            className="fixed bg-white/95 dark:bg-[#2A2A1F]/95 backdrop-blur-lg rounded-xl shadow-2xl border-2 border-[#f5e6b3]/30 dark:border-[#f5e6b3]/20 p-3 sm:p-4 z-[10000] w-[280px] sm:w-[320px] max-h-[400px] sm:max-h-[480px] flex flex-col"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
            }}
            style={{
              // Will be positioned by updateMenuPosition
              top: 'auto',
              left: 'auto',
              right: 'auto',
              bottom: 'auto',
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: 'calc(100vh - 16px)'
            }}
          >
            {/* Search Bar */}
            <input
              type="text"
              value={emojiSearchQuery}
              onChange={(e) => setEmojiSearchQuery(e.target.value)}
              placeholder="Search emojis..."
              className="w-full px-3 py-2 mb-3 rounded-lg border border-[#E8E4D8] bg-[#f8f5f0] text-[#2C2416] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3] text-sm"
            />
            
            {/* Emoji Grid - Scrollable */}
            <div className="flex-1 overflow-y-auto grid grid-cols-8 sm:grid-cols-10 gap-1.5 sm:gap-2">
              {getFilteredEmojis().map((emoji, idx) => (
                <button
                  key={`${emoji}-${idx}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    handleReaction(emoji);
                    setShowFullPicker(false);
                    setShowPicker(false);
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  className="text-xl sm:text-2xl hover:scale-125 active:scale-110 transition-transform p-1.5 sm:p-2 hover:bg-[#f5e6b3]/40 dark:hover:bg-[#f5e6b3]/20 rounded-lg cursor-pointer aspect-square flex items-center justify-center touch-manipulation"
                  title={`React with ${emoji}`}
                  type="button"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Reactions are now shown in MessageBubble component for better visibility */}
    </div>
  );
};

export default MessageReactions;










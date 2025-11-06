import React, { useState, useRef } from 'react';
import { FiSend, FiImage, FiPaperclip, FiClock, FiX, FiVideo, FiSmile, FiSearch } from 'react-icons/fi';
import { searchEmojis } from '../utils/emojiSearch';
import axios from '../utils/axiosConfig';
import { useTypingIndicator } from '../hooks/useTypingIndicator';

const MessageInput = ({ onSend, onTyping, editingMessage, onCancelEdit, replyingTo, onCancelReply, onSendMedia, conversationId, userId }) => {
  const [message, setMessage] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiSearchQuery, setEmojiSearchQuery] = useState('');
  const [selectedImage, setSelectedImage] = useState(null); // Image preview before sending
  const [selectedImageFile, setSelectedImageFile] = useState(null); // Actual file for upload
  const textareaRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const isTypingRef = useRef(false); // Track if user is actively typing
  const stickyFocusRef = useRef(false); // Track if sticky focus is enabled
  
  // Typing indicator hook
  const { startTyping, stopTyping } = useTypingIndicator(conversationId, userId);

  // Sticky cursor focus - keep focus on chat input
  React.useEffect(() => {
    const handleClickOutside = (e) => {
      // If user is typing or has typed recently, keep focus on textarea
      if (isTypingRef.current || stickyFocusRef.current) {
        // Allow clicks on modal overlays, buttons, etc. but keep focus
        const target = e.target;
        const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
        const isButton = target.tagName === 'BUTTON' || target.closest('button');
        const isModal = target.closest('[role="dialog"]') || target.closest('.modal');
        const isEmojiPicker = target.closest('[data-emoji-picker]');
        
        // If clicking on something that should take focus (like another input), allow it
        if (isInput && target !== textareaRef.current) {
          stickyFocusRef.current = false;
          isTypingRef.current = false;
          return;
        }
        
        // If clicking on modal or special UI, don't refocus
        if (isModal && !isEmojiPicker) {
          return;
        }
        
        // Otherwise, refocus textarea after a short delay
        if (!isButton && !isModal && textareaRef.current) {
          setTimeout(() => {
            if (textareaRef.current && document.activeElement !== textareaRef.current) {
              textareaRef.current.focus();
              // Move cursor to end
              const length = textareaRef.current.value.length;
              textareaRef.current.setSelectionRange(length, length);
            }
          }, 100);
        }
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Load editing message text
  React.useEffect(() => {
    if (editingMessage && editingMessage.plaintext) {
      setMessage(editingMessage.plaintext);
      if (textareaRef.current) {
        textareaRef.current.focus();
        stickyFocusRef.current = true;
        textareaRef.current.setSelectionRange(
          textareaRef.current.value.length,
          textareaRef.current.value.length
        );
      }
    } else {
      setMessage('');
    }
  }, [editingMessage]);

  // Auto-focus when replying
  React.useEffect(() => {
    if (replyingTo && textareaRef.current) {
      setTimeout(() => {
        textareaRef.current?.focus();
        stickyFocusRef.current = true;
        isTypingRef.current = true;
      }, 100);
    }
  }, [replyingTo]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    // If there's a selected image, upload and send it first
    if (selectedImageFile && onSendMedia) {
      try {
        setUploading(true);
        const formData = new FormData();
        formData.append('file', selectedImageFile);

        const tempUserId = localStorage.getItem('tempUserId');
        const headers = {
          'Content-Type': 'multipart/form-data'
        };
        if (tempUserId && !localStorage.getItem('token')) {
          headers['x-guest-user-id'] = tempUserId;
        }

        const response = await axios.post('/api/upload', formData, { headers });
        
        console.log('[MessageInput] Upload response:', response.data);

        // Send image message WITH text as caption (WhatsApp style)
        const mediaData = {
          type: 'image',
          url: response.data.url,
          thumbnail: selectedImage, // Use preview as thumbnail
          filename: response.data.originalName || response.data.filename || selectedImageFile.name,
          mimeType: response.data.mimeType || selectedImageFile.type,
          size: response.data.size || selectedImageFile.size
        };
        
        console.log('[MessageInput] Sending media data with caption:', mediaData, message.trim());
        
        // Send image with text as caption in same message
        await onSendMedia(mediaData, message.trim() || ''); // Pass text as caption

        // Clear image preview and message
        setSelectedImage(null);
        setSelectedImageFile(null);
        setMessage('');
      } catch (error) {
        console.error('Image upload error:', error);
        alert('Failed to upload image. Please try again.');
      } finally {
        setUploading(false);
        setMessage('');
        if (textareaRef.current) {
          textareaRef.current.style.height = 'auto';
        }
        if (onCancelEdit) {
          onCancelEdit();
        }
        if (onCancelReply) {
          onCancelReply();
        }
      }
    } else if (message.trim()) {
      // Regular text message
      onSend(message.trim());
      setMessage('');
      
      // Stop typing indicator when message is sent
      if (conversationId && userId) {
        stopTyping();
      }
      
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      if (onCancelEdit) {
        onCancelEdit();
      }
      if (onCancelReply) {
        onCancelReply();
      }
    }
  };

  const handleCancel = () => {
    setMessage('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    if (onCancelEdit) {
      onCancelEdit();
    }
  };

  const handleChange = (e) => {
    setMessage(e.target.value);
    onTyping?.();
    
    // Typing indicator - start typing when user types (even if just one character)
    if (conversationId && userId) {
      if (e.target.value.trim()) {
        startTyping();
      } else {
        // Stop typing if input is empty
        stopTyping();
      }
    }
    
    // Enable sticky focus when user starts typing
    isTypingRef.current = true;
    stickyFocusRef.current = true;

    // Auto-resize textarea
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 100)}px`;
    }
  };
  
  const handleFocus = () => {
    // Enable sticky focus when user focuses on input
    stickyFocusRef.current = true;
    isTypingRef.current = true;
  };
  
  const handleBlur = () => {
    // Disable sticky focus after a delay if user clicks away intentionally
    setTimeout(() => {
      if (document.activeElement !== textareaRef.current) {
        stickyFocusRef.current = false;
        isTypingRef.current = false;
      }
    }, 200);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const commonEmojis = [
    // Smileys & People
    '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', 
    '🥰', '😘', '😗', '😙', '😚', '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🤩',
    '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '☹️', '😣', '😖', '😫', '😩', '🥺', '😢',
    '😭', '😤', '😠', '😡', '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🤗',
    '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑', '😬', '🙄', '😯', '😦', '😧', '😮', '😲', '🥱',
    '😴', '🤤', '😪', '😵', '🤐', '🥴', '🤢', '🤮', '🤧', '😷', '🤒', '🤕', '🤑', '🤠', '😈',
    '👿', '👹', '👺', '🤡', '💩', '👻', '💀', '☠️', '👽', '👾', '🤖', '🎃', '😺', '😸', '😹',
    '😻', '😼', '😽', '🙀', '😿', '😾', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎',
    '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘', '💝', '💟', '☮️', '✝️', '☪️', '🕉️', '☸️',
    '✡️', '🔯', '🕎', '☯️', '☦️', '🛐', '⛎', '♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏',
    '♐', '♑', '♒', '♓', '🆔', '⚛️', '🉑', '☢️', '☣️', '📴', '📳', '🈶', '🈚', '🈸', '🈺',
    '🈷️', '✴️', '🆚', '💮', '🉐', '㊙️', '㊗️', '🈴', '🈵', '🈹', '🈲', '🅰️', '🅱️', '🆎', '🆑',
    '🅾️', '🆘', '❌', '⭕', '🛑', '⛔', '📛', '🚫', '💯', '💢', '♨️', '🚷', '🚯', '🚳', '🚱',
    '🔞', '📵', '🚭', '❗', '❕', '❓', '❔', '‼️', '⁉️', '🔅', '🔆', '〽️', '⚠️', '🚸', '🔱',
    '⚜️', '🔰', '♻️', '✅', '🈯', '💹', '❇️', '✳️', '❎', '🌐', '💠', 'Ⓜ️', '🌀', '💤', '🏧',
    '🚾', '♿', '🅿️', '🈳', '🈂️', '🛂', '🛃', '🛄', '🛅', '🚹', '🚺', '🚼', '🚻', '🚮', '🎦',
    '📶', '🈁', '🔣', 'ℹ️', '🔤', '🔡', '🔠', '🆖', '🆗', '🆙', '🆒', '🆕', '🆓', '0️⃣', '1️⃣',
    '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟', '🔢', '#️⃣', '*️⃣', '▶️', '⏸️', '⏯️',
    '⏹️', '⏺️', '⏭️', '⏮️', '⏩', '⏪', '⏫', '⏬', '◀️', '🔼', '🔽', '➡️', '⬅️', '⬆️', '⬇️',
    '↗️', '↘️', '↙️', '↖️', '↕️', '↔️', '↪️', '↩️', '⤴️', '⤵️', '🔀', '🔁', '🔂', '🔄', '🔃',
    '🎵', '🎶', '➕', '➖', '➗', '✖️', '💲', '💱', '™️', '©️', '®️', '〰️', '➰', '➿', '🔚',
    '🔙', '🔛', '🔜', '🔝', '✔️', '☑️', '🔘', '⚪', '⚫', '🔴', '🔵', '🟠', '🟡', '🟢', '🟣',
    '🟤', '⬛', '⬜', '🟥', '🟧', '🟨', '🟩', '🟦', '🟪', '🟫', '🔈', '🔇', '🔉', '🔊', '🔔',
    '🔕', '📣', '📢', '💬', '💭', '🗯️', '♠️', '♣️', '♥️', '♦️', '🃏', '🎴', '🀄', '🕐', '🕑',
    '🕒', '🕓', '🕔', '🕕', '🕖', '🕗', '🕘', '🕙', '🕚', '🕛', '🕜', '🕝', '🕞', '🕟', '🕠',
    '🕡', '🕢', '🕣', '🕤', '🕥', '🕦', '🕧', '🌍', '🌎', '🌏', '🌐', '🗺️', '🧭', '🏔️', '⛰️',
    '🌋', '🗻', '🏕️', '🏖️', '🏜️', '🏝️', '🏞️', '🏟️', '🏛️', '🏗️', '🧱', '🏘️', '🏚️', '🏠', '🏡',
    '🏢', '🏣', '🏤', '🏥', '🏦', '🏨', '🏩', '🏪', '🏫', '🏬', '🏭', '🏯', '🏰', '💒', '🗼',
    '🗽', '⛪', '🕌', '🛕', '🕍', '⛩️', '🕋', '⛲', '⛺', '🌁', '🌃', '🏙️', '🌄', '🌅', '🌆',
    '🌇', '🌉', '♨️', '🎠', '🎡', '🎢', '💈', '🎪', '🚂', '🚃', '🚄', '🚅', '🚆', '🚇', '🚈',
    '🚉', '🚊', '🚝', '🚞', '🚋', '🚌', '🚍', '🚎', '🚐', '🚑', '🚒', '🚓', '🚔', '🚕', '🚖',
    '🚗', '🚘', '🚙', '🚚', '🚛', '🚜', '🏎️', '🏍️', '🛵', '🦽', '🦼', '🛴', '🚲', '🛺', '🚁',
    '🛸', '✈️', '🛫', '🛬', '🪂', '💺', '🚢', '⛴️', '🛥️', '🚤', '🛳️', '⛵', '🚣', '🛶', '🛟',
    '🚁', '🚂', '🚃', '🚄', '🚅', '🚆', '🚇', '🚈', '🚉', '🚊', '🚝', '🚞', '🚋', '🚌', '🚍',
    '🚎', '🚐', '🚑', '🚒', '🚓', '🚔', '🚕', '🚖', '🚗', '🚘', '🚙', '🚚', '🚛', '🚜', '🏎️',
    '🏍️', '🛵', '🦽', '🦼', '🛴', '🚲', '🛺', '🚁', '🛸', '✈️', '🛫', '🛬', '🪂', '💺', '🚢',
    '⛴️', '🛥️', '🚤', '🛳️', '⛵', '🚣', '🛶', '🛟', '🚤', '⛴️', '🛳️', '🚢', '⚓', '⛵', '🚤',
    '🛟', '🛥️', '⛴️', '🚢', '⛵', '🚣', '🛶', '🛟', '🚁', '🚁', '🛸', '✈️', '🛫', '🛬', '🪂',
    '💺', '🚢', '⛴️', '🛥️', '🚤', '🛳️', '⛵', '🚣', '🛶', '🛟', '🎈', '🎉', '🎊', '🎋', '🎍',
    '🎎', '🎏', '🎐', '🎑', '🧧', '🎀', '🎁', '🎗️', '🎟️', '🎫', '🎪', '🤹', '🤹‍♂️', '🤹‍♀️', '🎭',
    '🩰', '🎨', '🎬', '🎤', '🎧', '🎼', '🎵', '🎶', '🎙️', '🎚️', '🎛️', '🎜', '🎝', '🎞️', '🎟️',
    '🎠', '🎡', '🎢', '🎯', '🎰', '🎱', '🎲', '🎳', '🎴', '🎵', '🎶', '🎷', '🎸', '🎹', '🎺',
    '🎻', '🥁', '🪘', '🎤', '🎧', '🎼', '🎙️', '🎚️', '🎛️', '🎜', '🎝', '🎞️', '🎟️', '🎠', '🎡',
    '🎢', '🎯', '🎰', '🎱', '🎲', '🎳', '🎴', '🎵', '🎶', '🎷', '🎸', '🎹', '🎺', '🎻', '🥁',
    // Food & Activities
    '🍕', '🍔', '🍟', '🌭', '🍿', '🧂', '🥓', '🥚', '🍳', '🥞', '🥐', '🍞', '🧀', '🍖', '🍗',
    '🥩', '🌮', '🌯', '🥪', '🍱', '🍘', '🍙', '🍚', '🍛', '🍜', '🍝', '🍠',
    '🍢', '🍣', '🍤', '🍥', '🥮', '🍡', '🥟', '🥠', '🥡', '🍦', '🍧', '🍨', '🍩', '🍪', '🎂',
    '🍰', '🧁', '🥧', '🍫', '🍬', '🍭', '🍮', '🍯', '🍼', '🥛', '☕', '🍵', '🧃', '🥤', '🍶',
    '🍾', '🍷', '🍸', '🍹', '🍺', '🍻', '🥂', '🥃', '🧊', '🧉', '🧋',
    // Activities & Sports
    '⚽', '🏀', '🏈', '⚾', '🥎', '🎾', '🏐', '🏉', '🥏', '🎱', '🏓', '🏸', '🏒', '🏑', '🥍',
    '🏏', '⛳', '🏹', '🎣', '🥊', '🥋', '🎽', '🛹', '⛸️', '🥌', '🎿', '⛷️', '🏂', '🏋️', '🤸',
    '🤾', '🚴', '🚵', '🏇', '🏆', '🥇', '🥈', '🥉', '🏅', '🎖️', '🎫', '🎪', '🤹', '🎭', '🎨',
    '🎬', '🎤', '🎧', '🎼', '🎵', '🎶', '🎹', '🥁', '🎷', '🎺', '🎸', '🎻', '🎲', '🎯', '🎳',
    '🎮', '🎰',
    // Objects & Symbols
    '⌚', '📱', '💻', '⌨️', '🖥️', '🖨️', '🖱️', '🕹️', '💾', '💿', '📀', '📼', '📷', '📸', '📹',
    '📽️', '📞', '☎️', '📟', '📠', '📺', '📻', '🎙️', '🎚️', '🎛️', '🧭', '⏱️', '⏲️', '⏰', '🕰️',
    '⌛', '⏳', '📡', '🔋', '🔌', '💡', '🔦', '🕯️', '🧯', '🛢️', '💸', '💵', '💴', '💶', '💷',
    '🪙', '💰', '💳', '💎', '⚖️', '🪜', '🛠️', '🔨', '⚒️', '⛏️', '🪣', '🔧', '🪛', '🔩', '⚙️',
    '🧰', '🧲', '⚗️', '🧪', '🧫', '🔬', '🔭', '📡', '💉', '🩸', '💊', '🩹', '🩺',
    // Symbols & Signs
    '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗',
    '💖', '💘', '💝', '💟', '☮️', '✝️', '☪️', '🕉️', '☸️', '✡️', '🔯', '🕎', '☯️', '🆔', '⚛️',
    '🉑', '☢️', '☣️', '📴', '📳', '🈶', '🈚', '🈸', '🈺', '🈷️', '✴️', '🆚', '💮', '🉐', '㊙️',
    '㊗️', '🈴', '🈵', '🈹', '🈲', '🅰️', '🅱️', '🆎', '🆑', '🅾️', '🆘', '❌', '⭕', '🛑', '⛔',
    '📛', '🚫', '💯', '💢', '♨️', '🚷', '🚯', '🚳', '🚱', '🔞', '📵', '🚭', '❗', '❕', '❓',
    '❔', '‼️', '⁉️', '🔅', '🔆', '⚠️', '🚸', '🔱', '⚜️', '🔰', '♻️', '✅', '🈯', '💹', '❇️',
    '✳️', '❎', '🌐', '💠', 'Ⓜ️', '🌀', '💤', '🏧', '🚾', '♿', '🅿️', '🈳', '🈂️', '🛂', '🛃',
    '🛄', '🛅', '🚹', '🚺', '🚼', '🚻', '🚮', '🎦', '📶', '🈁', '🔣', 'ℹ️', '🔤', '🔡', '🔠',
    '🆖', '🆗', '🆙', '🆒', '🆕', '🆓', '0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣',
    '9️⃣', '🔟', '🔢', '#️⃣', '*️⃣', '▶️', '⏸️', '⏯️', '⏹️', '⏺️', '⏭️', '⏮️', '⏩', '⏪', '⏫',
    '⏬', '◀️', '🔼', '🔽', '➡️', '⬅️', '⬆️', '⬇️', '↗️', '↘️', '↙️', '↖️', '↕️', '↔️', '↪️',
    '↩️', '⤴️', '⤵️', '🔀', '🔁', '🔂', '🔄', '🔃', '🎵', '🎶', '➕', '➖', '➗', '✖️', '💲',
    '💱', '™️', '©️', '®️', '〰️', '➰', '➿', '🔚', '🔙', '🔛', '🔜', '🔝', '✔️', '☑️', '🔘',
    '⚪', '⚫', '🔴', '🔵', '🟠', '🟡', '🟢', '🟣', '🟤', '⬛', '⬜', '🟥', '🟧', '🟨', '🟩',
    '🟦', '🟪', '🟫', '🔈', '🔇', '🔉', '🔊', '🔔', '🔕', '📣', '📢', '💬', '💭', '🗯️', '♠️',
    '♣️', '♥️', '♦️', '🃏', '🎴', '🀄', '🎯'
  ];

  const insertEmoji = (emoji) => {
    const textarea = textareaRef.current;
    if (textarea) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const newText = message.substring(0, start) + emoji + message.substring(end);
      setMessage(newText);
      // Set cursor position after emoji
      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(start + emoji.length, start + emoji.length);
        // Keep emoji picker open for multiple selections
      }, 0);
    }
    // Don't close emoji picker - allow multiple emoji selection
    // setShowEmojiPicker(false);
  };

  // Close emoji picker when clicking outside
  React.useEffect(() => {
    const handleClickOutside = (event) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(event.target) && 
          !event.target.closest('.emoji-button')) {
        setShowEmojiPicker(false);
        setEmojiSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleVideoUpload = async (file) => {
    if (!onSendMedia) return;
    
    setUploading(true);
    try {
      // Check file size (50MB max)
      if (file.size > 50 * 1024 * 1024) {
        alert('Video file is too large. Maximum size is 50MB.');
        setUploading(false);
        return;
      }

      // Validate it's a video
      if (!file.type.startsWith('video/')) {
        alert('Please select a valid video file.');
        setUploading(false);
        return;
      }

      const formData = new FormData();
      formData.append('file', file);

      // Upload video - include guest user info if needed
      const tempUserId = localStorage.getItem('tempUserId');
      const headers = {
        'Content-Type': 'multipart/form-data'
      };
      if (tempUserId && !localStorage.getItem('token')) {
        headers['x-guest-user-id'] = tempUserId;
      }

      const response = await axios.post('/api/upload', formData, { 
        headers,
        onUploadProgress: (progressEvent) => {
          // Optional: Show upload progress
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          console.log(`Upload progress: ${percentCompleted}%`);
        }
      });

      // Generate thumbnail
      let thumbnail = response.data.thumbnail || null;
      if (!thumbnail) {
        thumbnail = await generateVideoThumbnail(file);
      }

      // Send video message
      await onSendMedia({
        type: 'video',
        url: response.data.url,
        thumbnail: thumbnail,
        filename: response.data.originalName || response.data.filename || file.name,
        mimeType: response.data.mimeType || file.type,
        size: response.data.size || file.size
      });
    } catch (error) {
      console.error('Video upload error:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to upload video';
      alert(`Failed to upload video: ${errorMsg}. Please try again.`);
    } finally {
      setUploading(false);
    }
  };

  const generateVideoThumbnail = (file) => {
    return new Promise((resolve) => {
      try {
        const video = document.createElement('video');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        video.preload = 'metadata';
        video.src = URL.createObjectURL(file);
        video.muted = true;
        video.playsInline = true;

        video.onloadedmetadata = () => {
          try {
            // Set canvas size
            const maxWidth = 300;
            const maxHeight = 300;
            let width = video.videoWidth;
            let height = video.videoHeight;

            // Scale down if needed
            if (width > maxWidth || height > maxHeight) {
              const ratio = Math.min(maxWidth / width, maxHeight / height);
              width = width * ratio;
              height = height * ratio;
            }

            canvas.width = width;
            canvas.height = height;

            // Seek to middle of video or 1 second, whichever is smaller
            video.currentTime = Math.min(1, video.duration / 2);
          } catch (e) {
            console.error('Error setting video metadata:', e);
            video.currentTime = 0.1;
          }
        };

        video.onseeked = () => {
          try {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const thumbnail = canvas.toDataURL('image/jpeg', 0.7);
            URL.revokeObjectURL(video.src);
            resolve(thumbnail);
          } catch (e) {
            console.error('Error generating thumbnail:', e);
            URL.revokeObjectURL(video.src);
            resolve(null);
          }
        };

        video.onerror = (e) => {
          console.error('Video load error:', e);
          URL.revokeObjectURL(video.src);
          resolve(null); // No thumbnail if error
        };

        video.load();
      } catch (error) {
        console.error('Thumbnail generation error:', error);
        resolve(null);
      }
    });
  };

  const handleImageSelect = async (file) => {
    // Check file size (50MB max)
    if (file.size > 50 * 1024 * 1024) {
      alert('Image file is too large. Maximum size is 50MB.');
      return;
    }

    // Validate it's an image
    if (!file.type.startsWith('image/')) {
      alert('Please select a valid image file.');
      return;
    }

    // Create preview
    const reader = new FileReader();
    reader.onload = (e) => {
      setSelectedImage(e.target.result);
      setSelectedImageFile(file);
    };
    reader.onerror = () => {
      alert('Failed to load image preview.');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    setSelectedImage(null);
    setSelectedImageFile(null);
    // Reset file input
    const input = document.getElementById('image-input');
    if (input) input.value = '';
  };

  const handleFileUpload = async (file) => {
    if (!onSendMedia) return;
    
    setUploading(true);
    try {
      // Check file size (50MB max)
      if (file.size > 50 * 1024 * 1024) {
        alert('File is too large. Maximum size is 50MB.');
        setUploading(false);
        return;
      }

      const formData = new FormData();
      formData.append('file', file);

      // Upload file - include guest user info if needed
      const tempUserId = localStorage.getItem('tempUserId');
      const headers = {
        'Content-Type': 'multipart/form-data'
      };
      if (tempUserId && !localStorage.getItem('token')) {
        headers['x-guest-user-id'] = tempUserId;
      }

      const response = await axios.post('/api/upload', formData, { 
        headers,
        onUploadProgress: (progressEvent) => {
          // Optional: Show upload progress for large files
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          if (file.size > 10 * 1024 * 1024) { // Only log for files > 10MB
            console.log(`Upload progress: ${percentCompleted}%`);
          }
        }
      });

      // Send file message
      await onSendMedia({
        type: 'file',
        url: response.data.url,
        thumbnail: response.data.thumbnail || null,
        filename: response.data.originalName || response.data.filename || file.name,
        mimeType: response.data.mimeType || file.type,
        size: response.data.size || file.size
      });
    } catch (error) {
      console.error('File upload error:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to upload file';
      alert(`Failed to upload file: ${errorMsg}. Please try again.`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="px-2 sm:px-4 py-2 sm:py-2.5 border-t border-[#E8E4D8] bg-[#fdfaf5] shadow-subtle">
      {editingMessage && (
        <div className="mb-2 px-3 py-2 bg-[#f5e6b3]/30 rounded-lg flex items-center justify-between">
          <span className="text-xs text-[#6B6B5E] font-medium">Editing message</span>
          <button
            type="button"
            onClick={handleCancel}
            className="p-1 hover:bg-[#f5e6b3]/50 rounded transition-colors"
            title="Cancel editing"
          >
            <FiX size={14} className="text-[#6B6B5E]" />
          </button>
        </div>
      )}
      {replyingTo && (
        <div className="mb-2 px-3 py-2 border-l-4 rounded-lg flex items-start justify-between" style={{ borderLeftColor: '#0b054a', backgroundColor: '#ffdd8f' }}>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium mb-1" style={{ color: '#0b054a' }}>Replying to {replyingTo.senderName || 'user'}</p>
            <p className="text-xs truncate" style={{ color: '#0b054a' }}>{replyingTo.preview || replyingTo.text || 'Message'}</p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="p-1 hover:bg-blue-200 dark:hover:bg-blue-900/50 rounded transition-colors ml-2 flex-shrink-0"
            title="Cancel reply"
          >
            <FiX size={14} className="text-blue-800 dark:text-blue-400" />
          </button>
        </div>
      )}
      
      {/* Image Preview */}
      {selectedImage && (
        <div className="mb-2 px-2 py-2 bg-[#f5e6b3]/20 dark:bg-[#2A2A1F]/50 rounded-lg border border-[#E8E4D8] dark:border-[#3A3A2F] relative">
          <div className="flex items-start gap-2">
            <div className="relative flex-shrink-0">
              <img
                src={selectedImage}
                alt="Preview"
                className="w-20 h-20 sm:w-24 sm:h-24 object-cover rounded-lg"
              />
              <button
                type="button"
                onClick={handleRemoveImage}
                className="absolute -top-1 -right-1 p-1 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-lg transition-colors"
                title="Remove image"
              >
                <FiX size={12} />
              </button>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-[#2C2416] dark:text-[#F9F8F4] font-medium mb-1">
                {selectedImageFile?.name || 'Image'}
              </p>
              {selectedImageFile?.size && (
                <p className="text-[10px] text-[#6B6B5E] dark:text-gray-400">
                  {(selectedImageFile.size / 1024 / 1024).toFixed(2)} MB
                </p>
              )}
              <p className="text-[10px] text-[#6B6B5E] dark:text-gray-400 mt-1">
                Click send to upload and share
              </p>
            </div>
          </div>
        </div>
      )}
      <form onSubmit={handleSubmit} className="flex items-end gap-1 sm:gap-2">
        {/* Attachment buttons */}
        <div className="flex gap-0.5 sm:gap-1 relative flex-shrink-0">
          {/* Emoji Picker Button */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setShowEmojiPicker(!showEmojiPicker);
            }}
            className="emoji-button p-1 sm:p-1.5 text-[#6B6B5E] hover:bg-[#f5e6b3]/30 rounded-lg transition-colors touch-manipulation"
            title="Add emoji"
          >
            <FiSmile size={14} className="sm:w-4 sm:h-4" />
          </button>

          {/* Emoji Picker - Grid Layout with Search */}
          {showEmojiPicker && (
            <div
              ref={emojiPickerRef}
              className="absolute bottom-full left-0 mb-2 bg-white/95 dark:bg-[#2A2A1F]/95 backdrop-blur-lg rounded-xl shadow-2xl border-2 border-[#f5e6b3]/30 dark:border-[#f5e6b3]/20 p-2 sm:p-3 z-[200] w-[300px] sm:w-[360px] max-h-[400px] sm:max-h-[480px] flex flex-col"
            >
              {/* Search Bar */}
              <div className="relative mb-2">
                <FiSearch className="absolute left-2 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
                <input
                  type="text"
                  value={emojiSearchQuery}
                  onChange={(e) => setEmojiSearchQuery(e.target.value)}
                  placeholder="Search emojis..."
                  className="w-full pl-8 pr-2 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-[#1F1F1A] text-[#2C2416] dark:text-[#F9F8F4] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                />
              </div>

              {/* Emoji Grid */}
              <div className="flex-1 overflow-y-auto">
                <div className="grid grid-cols-6 sm:grid-cols-7 gap-1.5 sm:gap-2">
                  {searchEmojis(emojiSearchQuery, commonEmojis).map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          insertEmoji(emoji);
                        }}
                        className="text-xl sm:text-2xl hover:scale-125 active:scale-110 transition-transform p-1.5 sm:p-2 hover:bg-[#f5e6b3]/40 dark:hover:bg-[#f5e6b3]/20 rounded-lg cursor-pointer aspect-square flex items-center justify-center touch-manipulation"
                        title={`Insert ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                </div>
                {searchEmojis(emojiSearchQuery, commonEmojis).length === 0 && emojiSearchQuery.trim() && (
                  <div className="text-center py-4 text-gray-500 text-xs">
                    No emojis found for "{emojiSearchQuery}"
                  </div>
                )}
              </div>
            </div>
          )}
          <input
            type="file"
            id="image-input"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                handleImageSelect(file);
              }
            }}
          />
          <label
            htmlFor="image-input"
            className="p-1 sm:p-1.5 text-[#6B6B5E] hover:bg-[#f5e6b3]/30 rounded-lg transition-colors cursor-pointer touch-manipulation flex items-center justify-center"
            title="Add photo"
          >
            <FiImage size={14} className="sm:w-4 sm:h-4" />
          </label>
          <input
            type="file"
            id="video-input"
            accept="video/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                await handleVideoUpload(file);
              }
              e.target.value = ''; // Reset input
            }}
          />
          <label
            htmlFor="video-input"
            className="p-1 sm:p-1.5 text-[#6B6B5E] hover:bg-[#f5e6b3]/30 rounded-lg transition-colors cursor-pointer touch-manipulation flex items-center justify-center"
            title="Add video"
          >
            <FiVideo size={14} className="sm:w-4 sm:h-4" />
          </label>
          <input
            type="file"
            id="file-input"
            accept="*/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                await handleFileUpload(file);
              }
              e.target.value = ''; // Reset input
            }}
          />
          <label
            htmlFor="file-input"
            className="p-1 sm:p-1.5 text-[#6B6B5E] hover:bg-[#f5e6b3]/30 rounded-lg transition-colors cursor-pointer touch-manipulation flex items-center justify-center"
            title="Attach file"
          >
            <FiPaperclip size={14} className="sm:w-4 sm:h-4" />
          </label>
          <button
            type="button"
            onClick={() => setShowSchedule(true)}
            className="p-1 sm:p-1.5 text-[#6B6B5E] hover:bg-[#f5e6b3]/30 rounded-lg transition-colors touch-manipulation"
            title="Schedule message"
          >
            <FiClock size={12} className="sm:w-3.5 sm:h-3.5" />
          </button>
        </div>

        {/* Message input */}
        <div className="flex-1 relative min-w-0">
          <textarea
            ref={textareaRef}
            value={message}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
            onBlur={handleBlur}
            placeholder="Message"
            rows={1}
            className="w-full px-2 sm:px-3 py-1.5 sm:py-2 pr-8 sm:pr-10 rounded-xl border border-[#E8E4D8] bg-[#f8f5f0] text-[#2C2416] text-xs sm:text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#f5e6b3] max-h-20 sm:max-h-24 overflow-y-auto"
          />
        </div>

        {/* Compact Send button */}
        <button
          type="submit"
          disabled={(!message.trim() && !selectedImage) || uploading}
          className={`
            p-1.5 sm:p-2 rounded-lg transition-all flex-shrink-0 touch-manipulation
            ${(message.trim() || selectedImage) && !uploading
              ? 'bg-[#f5e6b3] text-[#2C2416] hover:bg-[#f4dcb0] shadow-subtle hover:shadow-premium active:scale-95'
              : 'bg-[#f5e6b3]/20 text-[#6B6B5E]/40 cursor-not-allowed'
            }
          `}
          title={uploading ? 'Uploading...' : (selectedImage ? 'Send image' : 'Send message')}
        >
          {uploading ? (
            <div className="w-3 h-3 sm:w-4 sm:h-4 border-2 border-[#6B6B5E] border-t-transparent rounded-full animate-spin" />
          ) : (
            <FiSend size={12} className="sm:w-3.5 sm:h-3.5" />
          )}
        </button>
      </form>
    </div>
  );
};

export default MessageInput;

















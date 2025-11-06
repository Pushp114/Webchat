import React, { memo } from 'react';
import { format } from 'date-fns';
import { useAuth } from '../contexts/AuthContext';
import { decryptMessage, base64Decode } from '../utils/messageEncryption';
import { useState, useEffect, useMemo, useRef } from 'react';
import { FiPaperclip, FiDownload, FiClock } from 'react-icons/fi';
import MessageOptions from './MessageOptions';
import MessageReactions from './MessageReactions';
import axios from '../utils/axiosConfig';

// Separate component for image messages with retry logic
const ImageMessageWithRetry = memo(({ message, isOwn, decryptedText }) => {
  const [imageError, setImageError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  
  if (!message.attachment || !message.attachment.url) {
    return (
      <div className="w-full max-w-full sm:max-w-md lg:max-w-lg">
        <div className="p-4 text-center text-xs text-gray-500 bg-gray-100 dark:bg-gray-800 rounded-lg">
          Image data missing
        </div>
      </div>
    );
  }
  
  let imageUrl = message.attachment.url;
  
  // Construct full URL if not absolute
  if (!imageUrl.startsWith('http://') && !imageUrl.startsWith('https://')) {
    const cleanUrl = imageUrl.startsWith('/') ? imageUrl : `/${imageUrl}`;
    // Get API URL - prioritize env, then axios default, then construct from current origin
    let apiUrl = import.meta.env.VITE_API_URL || axios.defaults.baseURL;
    if (!apiUrl) {
      // Construct from current origin
      const currentOrigin = window.location.origin;
      // If frontend is on different port, try to infer backend port
      if (currentOrigin.includes('5173') || currentOrigin.includes('3000')) {
        apiUrl = currentOrigin.replace(/:\d+$/, ':5000');
      } else {
        apiUrl = currentOrigin; // Same origin
      }
    }
    // Remove trailing slash from API URL if present
    apiUrl = apiUrl.replace(/\/$/, '');
    imageUrl = `${apiUrl}${cleanUrl}`;
  }
  
  const handleImageError = () => {
    setIsLoading(false);
    if (retryCount < 3) {
      // Retry with exponential backoff: 1s, 2s, 3s
      setTimeout(() => {
        setRetryCount(prev => prev + 1);
        setImageError(false);
        setIsLoading(true);
      }, 1000 * (retryCount + 1));
    } else {
      setImageError(true);
    }
  };
  
  const handleImageLoad = (e) => {
    setIsLoading(false);
    setImageError(false);
    e.target.style.display = 'block';
  };
  
  return (
    <div className="w-full max-w-full sm:max-w-md lg:max-w-lg">
      <div className="relative w-full rounded-xl overflow-hidden group">
        <div className="relative w-full rounded-xl overflow-hidden">
          {isLoading && !imageError && (
            <div className="absolute inset-0 bg-gray-200 dark:bg-gray-700 animate-pulse rounded-xl flex items-center justify-center z-10">
              <div className="text-xs text-gray-500">Loading image...</div>
            </div>
          )}
          {imageError && retryCount >= 3 ? (
            <div className="p-4 text-center bg-gray-200 dark:bg-gray-700 rounded-xl border border-gray-300 dark:border-gray-600">
              <p className="text-xs text-gray-700 dark:text-gray-300 mb-2 font-medium">🖼️ Image failed to load</p>
              <button
                onClick={() => window.open(imageUrl, '_blank', 'noopener,noreferrer')}
                className="text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-100 hover:underline text-xs font-semibold px-2 py-1 bg-blue-50 dark:bg-blue-900/20 rounded mt-1 transition-colors"
              >
                Open directly
              </button>
            </div>
          ) : (
            <img
              key={`img-${message._id}-${retryCount}`}
              src={`${imageUrl}${retryCount > 0 ? `?retry=${retryCount}&t=${Date.now()}` : ''}`}
              alt="Shared image"
              className="w-full rounded-xl max-h-64 sm:max-h-80 md:max-h-96 object-cover cursor-pointer hover:opacity-90 transition-opacity"
              crossOrigin="anonymous"
              onError={handleImageError}
              onLoad={handleImageLoad}
              onClick={(e) => {
                e.preventDefault();
                window.open(imageUrl, '_blank', 'noopener,noreferrer');
              }}
              style={{ display: isLoading ? 'none' : 'block' }}
            />
          )}
        </div>
      </div>
      {/* Show caption if it exists and is not just a placeholder emoji */}
      {decryptedText && 
       decryptedText.trim() && 
       decryptedText !== '🖼️ Image' && 
       decryptedText !== '📹 Video' && 
       decryptedText !== '📎 File' && 
       decryptedText !== '🎵 Audio' && (
        <p className="text-xs sm:text-sm whitespace-pre-wrap break-words mt-2 leading-relaxed text-black dark:text-gray-100 font-normal" style={{ color: '#000' }}>
          {decryptedText}
        </p>
      )}
    </div>
  );
});

const MessageBubble = memo(({ message, isOwn, showAvatar, conversationType, onEdit = null, onReply = null, onForward = null, conversation = null }) => {
  const { user } = useAuth();
  
  // Check for guest user (temporary chat)
  const tempUserId = localStorage.getItem('tempUserId');
  const effectiveUser = user || (tempUserId ? {
    _id: tempUserId,
    id: tempUserId,
    displayName: localStorage.getItem('tempUserName') || 'Guest',
    isGuest: true
  } : null);
  const [decryptedText, setDecryptedText] = useState('');
  const [decryptionError, setDecryptionError] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [replyPreview, setReplyPreview] = useState(null);
  const [replyDecrypting, setReplyDecrypting] = useState(false);

  useEffect(() => {
    // For media messages (image/video), we still need to decrypt the caption text
    // Don't skip decryption - decrypt caption even for media messages
    const isMediaMessage = message.messageType && message.messageType !== 'text';
    
    // If no ciphertext, nothing to decrypt
    if (!message.ciphertext) {
      setIsDecrypting(false);
      setDecryptedText('');
      return;
    }

    // For media messages without attachment, skip (invalid state)
    if (isMediaMessage && !message.attachment) {
      setIsDecrypting(false);
      setDecryptedText('');
      return;
    }

    const decrypt = async () => {
      // Use requestIdleCallback for non-blocking decryption
      const performDecryption = () => {
        // For faster decryption, try base64 first (instant for group chats)
        if (conversationType === 'group' || conversationType === 'temporary') {
          try {
            const decoded = base64Decode(message.ciphertext);
            setDecryptedText(decoded);
            setIsDecrypting(false);
            setDecryptionError(false);
            return;
          } catch (e) {
            // Continue to full decryption if base64 fails
          }
        }

        // Only show decrypting if it takes more than 100ms
        let showDecrypting = false;
        const showDecryptingTimer = setTimeout(() => {
          showDecrypting = true;
          setIsDecrypting(true);
        }, 100);

        setDecryptionError(false);
        
        // Use async function to prevent blocking
        (async () => {
          try {
            // Fast decryption - try base64 first for speed
            try {
              const decoded = base64Decode(message.ciphertext);
              clearTimeout(showDecryptingTimer);
              setDecryptedText(decoded);
              setIsDecrypting(false);
              return;
            } catch (base64Error) {
              // If base64 fails, try full decryption
            }

            // Full decryption with timeout (non-blocking)
            const decryptionPromise = decryptMessage(
              message.ciphertext,
              message.nonce,
              message.conversationId,
              message.senderId?._id || message.senderId,
              conversationType
            );
            
            const timeoutPromise = new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Decryption timeout')), 500)
            );

            const result = await Promise.race([decryptionPromise, timeoutPromise]);
            clearTimeout(showDecryptingTimer);
            
            if (result.success) {
              setDecryptedText(result.plaintext);
              setIsDecrypting(false);
            } else {
              // Fallback to base64
              try {
                const decoded = base64Decode(message.ciphertext);
                setDecryptedText(decoded);
              } catch {
                setDecryptedText('Message');
                setDecryptionError(true);
              }
              setIsDecrypting(false);
            }
          } catch (error) {
            clearTimeout(showDecryptingTimer);
            console.error('Decryption error:', error);
            // Try to decode as base64 first (fast fallback)
            try {
              const decoded = base64Decode(message.ciphertext);
              setDecryptedText(decoded);
              setIsDecrypting(false);
            } catch (e) {
              // If that fails, show placeholder
              setDecryptedText('Message');
              setDecryptionError(true);
              setIsDecrypting(false);
            }
          }
        })();
      };

      // Use requestIdleCallback if available, otherwise setTimeout for non-blocking
      if ('requestIdleCallback' in window) {
        requestIdleCallback(performDecryption, { timeout: 100 });
      } else {
        setTimeout(performDecryption, 0);
      }
    };

    decrypt();
  }, [message]);

  // Decrypt replyTo message if exists - use ref to prevent re-decryption
  const replyDecryptedRef = useRef(false);
  const replyDecryptingRef = useRef(false);
  const replyKeyRef = useRef(null);
  
  useEffect(() => {
    // Create unique key for this reply
    const replyKey = message.replyTo?._id || message.replyTo?.messageId || 
                     (message.replyTo ? JSON.stringify(message.replyTo) : null);
    
    // Reset if reply changed
    if (replyKeyRef.current !== replyKey) {
      replyDecryptedRef.current = false;
      replyDecryptingRef.current = false;
      replyKeyRef.current = replyKey;
    }
    
    if (!message.replyTo || typeof message.replyTo !== 'object') {
      setReplyPreview(null);
      return;
    }
    
    // Skip if already decrypted or currently decrypting
    if (replyDecryptedRef.current || replyDecryptingRef.current) {
      return;
    }
    
    const decryptReply = async () => {
      // For media messages (image/video), show media type immediately without decrypting
      if (message.replyTo.messageType && message.replyTo.messageType !== 'text') {
        const replySenderName = message.replyTo.senderId?.displayName || 
                               message.replyTo.senderId?.accountCode || 
                               'User';
        
        let previewText = '';
        if (message.replyTo.messageType === 'image') {
          previewText = '🖼️ Image';
        } else if (message.replyTo.messageType === 'video') {
          previewText = '📹 Video';
        } else if (message.replyTo.messageType === 'audio' || message.replyTo.messageType === 'voice_note') {
          previewText = '🎵 Audio';
        } else if (message.replyTo.messageType === 'file') {
          previewText = '📎 File';
        } else {
          previewText = '📎 Media';
        }
        
        setReplyPreview({
          text: previewText,
          senderName: replySenderName,
          isOwn: (message.replyTo.senderId?._id?.toString() || message.replyTo.senderId?.toString()) === 
                 (effectiveUser?._id?.toString() || effectiveUser?.id?.toString()),
          isMedia: true
        });
        replyDecryptedRef.current = true;
        replyDecryptingRef.current = false;
        setReplyDecrypting(false);
        return;
      }

      // For text messages, decrypt normally
      replyDecryptingRef.current = true;
      setReplyDecrypting(true);
      
      try {
        // If no ciphertext, might be a media message without text
        if (!message.replyTo.ciphertext) {
          setReplyPreview({
            text: 'Message',
            senderName: message.replyTo.senderId?.displayName || message.replyTo.senderId?.accountCode || 'User',
            isOwn: false
          });
          replyDecryptedRef.current = true;
          replyDecryptingRef.current = false;
          setReplyDecrypting(false);
          return;
        }

        // Try base64 decode first (faster, no API call)
        try {
          const decoded = atob(message.replyTo.ciphertext);
          if (decoded && decoded.trim()) {
            const replySenderName = message.replyTo.senderId?.displayName || 
                                   message.replyTo.senderId?.accountCode || 
                                   'User';
            
            setReplyPreview({
              text: decoded,
              senderName: replySenderName,
              isOwn: (message.replyTo.senderId?._id?.toString() || message.replyTo.senderId?.toString()) === 
                     (effectiveUser?._id?.toString() || effectiveUser?.id?.toString())
            });
            replyDecryptedRef.current = true;
            replyDecryptingRef.current = false;
            setReplyDecrypting(false);
            return;
          }
        } catch (base64Error) {
          // Not base64, continue with full decryption
        }

        const result = await decryptMessage(
          message.replyTo.ciphertext,
          message.replyTo.nonce,
          message.conversationId,
          message.replyTo.senderId?._id || message.replyTo.senderId,
          conversationType
        );

        if (result.success) {
          const replySenderName = message.replyTo.senderId?.displayName || 
                                 message.replyTo.senderId?.accountCode || 
                                 'User';
          
          // Filter out placeholder emojis - show actual text or media type
          let previewText = result.plaintext;
          if (previewText === '🖼️ Image' || previewText === '📹 Video' || previewText === '📎 File' || previewText === '🎵 Audio') {
            // It's a placeholder, check if there's actual caption or just show media type
            previewText = message.replyTo.messageType === 'image' ? '🖼️ Image' :
                         message.replyTo.messageType === 'video' ? '📹 Video' :
                         message.replyTo.messageType === 'file' ? '📎 File' :
                         message.replyTo.messageType === 'audio' ? '🎵 Audio' : previewText;
          }
          
          setReplyPreview({
            text: previewText,
            senderName: replySenderName,
            isOwn: (message.replyTo.senderId?._id?.toString() || message.replyTo.senderId?.toString()) === 
                   (effectiveUser?._id?.toString() || effectiveUser?.id?.toString())
          });
          replyDecryptedRef.current = true;
        } else {
          setReplyPreview({
            text: 'Encrypted message',
            senderName: message.replyTo.senderId?.displayName || message.replyTo.senderId?.accountCode || 'User',
            isOwn: false
          });
          replyDecryptedRef.current = true;
        }
      } catch (error) {
        // Silently handle 404 errors for prekeys (expected)
        if (!error.message?.includes('404') && !error.message?.includes('prekeys') && error.response?.status !== 404) {
          console.error('Decrypt reply error:', error);
        }
        setReplyPreview({
          text: 'Message',
          senderName: message.replyTo.senderId?.displayName || message.replyTo.senderId?.accountCode || 'User',
          isOwn: false
        });
        replyDecryptedRef.current = true;
      } finally {
        replyDecryptingRef.current = false;
        setReplyDecrypting(false);
      }
    };

    decryptReply();
  }, [message.replyTo, message.conversationId, conversationType, effectiveUser]);

  // Check if message is deleted for everyone (show for all users)
  // Or deleted for me by current user (only hide from user who deleted it)
  const senderId = message.senderId?._id?.toString() || message.senderId?.toString() || message.senderId;
  const currentUserId = effectiveUser?._id?.toString() || effectiveUser?._id || effectiveUser?.id;
  
  if (message.deleted?.forEveryone) {
    return (
      <div className={`flex ${isOwn ? 'justify-end' : 'justify-start'} my-0.5`}>
        <div className={`
          px-3 py-1.5 rounded-lg max-w-xs
          bg-secondary/20 dark:bg-secondary/10
          text-text-secondary text-xs italic
        `}>
          This message was deleted
        </div>
      </div>
    );
  }
  
  // Hide message only if it was deleted "for me" by the current user
  // Check deletedForMe Map if it exists
  if (message.deletedForMe && currentUserId) {
    const deletedByMe = message.deletedForMe.get?.(currentUserId) || 
                        message.deletedForMe[currentUserId] ||
                        (typeof message.deletedForMe === 'object' && message.deletedForMe[currentUserId]);
    if (deletedByMe) {
      return null; // Don't render this message at all for the user who deleted it
    }
  }

  return (
    <div className={`flex ${isOwn ? 'justify-end' : 'justify-start'} gap-2 my-0.5`}>
      {!isOwn && showAvatar && (
        <div className="w-6 h-6 rounded-full bg-secondary/40 dark:bg-secondary/20 text-text-light dark:text-text-dark flex items-center justify-center text-xs font-medium flex-shrink-0 mt-0.5">
          {message.senderId?.displayName?.[0]?.toUpperCase() || 'U'}
        </div>
      )}
      
      <div 
        data-message-id={message._id}
        className={`
        flex flex-col gap-0.5 max-w-[85%] sm:max-w-xs md:max-w-sm lg:max-w-md
        ${isOwn ? 'items-end' : 'items-start'}
      `}
        style={{ pointerEvents: 'auto' }}
      >
        {!isOwn && showAvatar && (() => {
          const senderIdStr = message.senderId?._id?.toString() || message.senderId?.toString() || 'default';
          // Generate consistent color from user ID
          const hash = senderIdStr.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
          const hue = hash % 360;
          // Use vibrant colors (higher saturation)
          const color = `hsl(${hue}, 75%, 45%)`;
          // Get sender name - priority: participant guestName > displayName > accountCode > name
          const senderId = message.senderId?._id?.toString() || message.senderId?.toString() || message.senderId;
          let senderName = 'Friend';
          
          // Try to get participant info from conversation (for guestName)
          if (conversation?.participants && Array.isArray(conversation.participants)) {
            const participant = conversation.participants.find(p => {
              const participantUserId = p.user?._id?.toString() || p.user?.id?.toString() || p.user?.toString();
              return participantUserId && participantUserId === senderId;
            });
            
            if (participant) {
              // Priority: guestName > user.displayName > user.accountCode
              if (participant.guestName && participant.guestName.trim()) {
                senderName = participant.guestName;
              } else if (participant.user?.displayName && participant.user.displayName.trim()) {
                senderName = participant.user.displayName;
              } else if (participant.user?.accountCode && participant.user.accountCode.trim()) {
                senderName = participant.user.accountCode;
              }
            }
          }
          
          // Fallback to message senderId if not found in participants
          if (senderName === 'Friend') {
            senderName = message.sender?.displayName || 
                        message.sender?.accountCode || 
                        message.senderId?.displayName || 
                        message.senderId?.accountCode || 
                        'Friend';
          }
          
          return (
            <span className="text-xs font-bold px-1" style={{ color }}>
              {senderName}
            </span>
          );
        })()}
        
        <div className={`
          px-3 py-2 sm:px-4 sm:py-2.5 rounded-2xl
          shadow-subtle
          message-enter
          ${isOwn 
            ? 'bg-beige-light text-black dark:text-gray-100 rounded-br-sm border border-[#E8E4D8] dark:border-[#3A3A32]' 
            : 'bg-beige-cream text-black dark:text-gray-100 rounded-bl-sm border-2 border-[#E8E4D8] dark:border-[#3A3A32]'
          }
          ${decryptionError ? 'opacity-60' : ''}
          flex flex-col gap-2 group w-full relative
        `}
        style={{ pointerEvents: 'auto' }}
        >
          {/* Reply Preview */}
          {replyPreview && (
            <div 
              onClick={() => {
                // Scroll to original message if possible
                const originalMsg = document.querySelector(`[data-message-id="${message.replyTo?._id}"]`);
                if (originalMsg) {
                  originalMsg.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  originalMsg.classList.add('ring-2', 'ring-blue-400', 'animate-pulse');
                  setTimeout(() => {
                    originalMsg.classList.remove('ring-2', 'ring-blue-400', 'animate-pulse');
                  }, 2000);
                }
              }}
              className={`
                border-l-3 pl-2 py-1.5 rounded cursor-pointer hover:bg-opacity-90 transition-colors
              `}
              style={{ 
                borderLeftWidth: '3px', 
                borderLeftColor: '#0b054a',
                backgroundColor: '#ffdd8f'
              }}
            >
              <p className={`text-xs font-semibold mb-0.5 font-bold`} style={{ color: '#0b054a' }}>
                {replyPreview.isOwn ? 'You' : replyPreview.senderName}
              </p>
              <p className="text-xs truncate font-medium" style={{ color: '#0b054a' }}>
                {replyDecrypting ? 'Decrypting...' : replyPreview.text}
              </p>
            </div>
          )}

          <div className="flex items-start gap-1.5 w-full" style={{ pointerEvents: 'auto' }}>
          {isDecrypting && message.messageType === 'text' && !decryptedText ? (
            <div className="flex items-center gap-2 text-[#6B6B5E] text-xs">
              <div className="w-3 h-3 border-2 border-[#f5e6b3] border-t-[#6B6B5E] rounded-full animate-spin"></div>
              <span>Loading...</span>
            </div>
          ) : message.messageType === 'video' && message.attachment?.url ? (
            <div className="w-full max-w-full sm:max-w-md">
              {(() => {
                let videoUrl = message.attachment.url;
                if (!videoUrl.startsWith('http://') && !videoUrl.startsWith('https://')) {
                  const cleanUrl = videoUrl.startsWith('/') ? videoUrl : `/${videoUrl}`;
                  const axiosBaseUrl = axios.defaults.baseURL || import.meta.env.VITE_API_URL || 'http://localhost:5000';
                  const apiUrl = axiosBaseUrl;
                  videoUrl = `${apiUrl}${cleanUrl}`;
                }
                return (
                  <video
                    src={videoUrl}
                    controls
                    className="w-full rounded-lg max-h-48 sm:max-h-64 object-contain bg-black cursor-pointer"
                    poster={message.attachment.thumbnail || undefined}
                    preload="metadata"
                    onError={(e) => {
                      console.error('Video load error:', videoUrl);
                    }}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      window.open(videoUrl, '_blank', 'noopener,noreferrer');
                    }}
                  >
                    Your browser does not support the video tag.
                  </video>
                );
              })()}
              {decryptedText && 
               decryptedText.trim() && 
               decryptedText !== '📹 Video' && (
                <p className="text-xs sm:text-sm whitespace-pre-wrap break-words mt-2 leading-relaxed text-black dark:text-gray-100 font-normal" style={{ color: '#000' }}>
                  {decryptedText}
                </p>
              )}
            </div>
          ) : message.messageType === 'image' && message.attachment?.url ? (
            <ImageMessageWithRetry message={message} isOwn={isOwn} decryptedText={decryptedText} />
          ) : message.messageType === 'file' && message.attachment?.url ? (
            <div className="w-full max-w-full sm:max-w-md border border-[#E8E4D8] rounded-lg p-2 sm:p-3 bg-[#fdfaf5]">
              {(() => {
                let fileUrl = message.attachment.url;
                if (!fileUrl.startsWith('http://') && !fileUrl.startsWith('https://')) {
                  const cleanUrl = fileUrl.startsWith('/') ? fileUrl : `/${fileUrl}`;
                  const axiosBaseUrl = axios.defaults.baseURL || import.meta.env.VITE_API_URL || 'http://localhost:5000';
                  const apiUrl = axiosBaseUrl;
                  fileUrl = `${apiUrl}${cleanUrl}`;
                }
                return (
                  <>
                    <div className="flex items-start gap-2 sm:gap-3">
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg bg-[#f5e6b3]/30 flex items-center justify-center flex-shrink-0">
                        <FiPaperclip size={18} className="sm:w-5 sm:h-5 text-[#6B6B5E]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <a
                          href={fileUrl}
                          download={message.attachment.filename}
                          className="text-xs sm:text-sm font-medium text-[#2C2416] hover:text-[#f5e6b3] break-words block"
                        >
                          {message.attachment.filename || 'File'}
                        </a>
                        {message.attachment.size && (
                          <p className="text-[10px] sm:text-xs text-[#6B6B5E] mt-1">
                            {(message.attachment.size / 1024 / 1024).toFixed(2)} MB
                          </p>
                        )}
                      </div>
                      <a
                        href={fileUrl}
                        download={message.attachment.filename}
                        className="p-1.5 sm:p-2 hover:bg-[#f5e6b3]/30 rounded-lg transition-colors flex-shrink-0"
                        title="Download file"
                      >
                        <FiDownload size={14} className="sm:w-4 sm:h-4 text-[#6B6B5E]" />
                      </a>
                    </div>
                    {decryptedText && decryptedText !== '📎 File' && (
                      <p className="text-xs sm:text-sm whitespace-pre-wrap break-words mt-2 leading-relaxed text-black dark:text-gray-100 font-normal" style={{ color: '#000' }}>
                        {decryptedText}
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          ) : decryptedText ? (
            <div className="flex-1 w-full">
              <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed mb-1 text-black dark:text-gray-100 font-normal" style={{ color: '#000' }}>
                {decryptedText}
              </p>
            </div>
          ) : null}
          {/* Options always visible - positioned for maximum visibility */}
          <div className="opacity-100 flex items-center gap-1 flex-shrink-0 relative z-10" style={{ pointerEvents: 'auto' }}>
            <div onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
              <MessageReactions message={message} />
            </div>
            <div onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
              <MessageOptions 
                message={message} 
                position={isOwn ? 'bottom' : 'top'} 
                onEdit={onEdit}
                onReply={onReply}
                onForward={onForward}
                imageUrl={message.messageType === 'image' && message.attachment?.url ? (() => {
                  let url = message.attachment.url;
                  if (!url.startsWith('http://') && !url.startsWith('https://')) {
                    const cleanUrl = url.startsWith('/') ? url : `/${url}`;
                    const apiUrl = axios.defaults.baseURL || import.meta.env.VITE_API_URL || window.location.origin.replace(/:\d+$/, ':5000');
                    url = `${apiUrl}${cleanUrl}`;
                  }
                  return url;
                })() : null}
              />
            </div>
          </div>
          </div>
        </div>
        
        {/* Reactions display - OUTSIDE message bubble for better visibility */}
        <div className="flex gap-1 mt-1 flex-wrap w-full items-center">
          {message.reactions && message.reactions.length > 0 && (
            <>
              {Array.from(new Set(message.reactions.map(r => r.emoji))).map((emoji, idx) => {
                const reactionCount = message.reactions.filter(r => r.emoji === emoji).length;
                const userReacted = message.reactions.some(r => 
                  r.emoji === emoji && 
                  (r.userId?.toString() === currentUserId || r.userId?.toString() === effectiveUser?._id?.toString())
                );
                return (
                  <button
                    key={idx}
                    onClick={() => {
                      // Trigger reaction toggle
                      const reactionButton = document.querySelector(`[data-message-id="${message._id}"] .reaction-button`);
                      if (reactionButton) reactionButton.click();
                    }}
                    className={`
                      bg-[#f5e6b3]/40 dark:bg-[#f5e6b3]/20 px-2 py-1 rounded-full text-xs hover:bg-[#f5e6b3]/60 dark:hover:bg-[#f5e6b3]/40 transition-colors
                      flex items-center gap-1 border border-[#f5e6b3]/50
                      ${userReacted ? 'ring-2 ring-[#f5e6b3] font-medium' : ''}
                    `}
                  >
                    <span className="text-base">{emoji}</span>
                    <span className="text-[#2C2416] dark:text-[#F9F8F4]">{reactionCount}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>
        
        <div className="flex items-center gap-1.5 px-1 text-xs text-[#6B6B5E]">
          <span>{format(new Date(message.createdAt), 'HH:mm')}</span>
          {isOwn && (
            <>
              {(() => {
                const deliveryStatus = message.deliveryStatus || {};
                const delivered = deliveryStatus.delivered === true || deliveryStatus.delivered === 'true';
                const read = deliveryStatus.read === true || deliveryStatus.read === 'true';
                const sent = message.createdAt && new Date(message.createdAt) <= new Date(); // Message was created (sent)
                
                // Check if message is pending (no internet or server error)
                const isPending = !sent || (!delivered && !read && Date.now() - new Date(message.createdAt).getTime() < 3000);
                
                // Check if recipient is offline (sent but not delivered after some time)
                const isRecipientOffline = sent && !delivered && !read && Date.now() - new Date(message.createdAt).getTime() > 5000;
                
                if (read) {
                  // Read/Seen - Green double ticks (bold)
                  return <span className="text-green-600 dark:text-green-400 font-bold text-sm" title="Read/Seen">✓✓</span>;
                } else if (delivered) {
                  // Delivered - Two grey ticks (bold)
                  return <span className="text-[#6B6B5E] dark:text-gray-400 font-bold text-sm" title="Delivered">✓✓</span>;
                } else if (isRecipientOffline) {
                  // Sent but user offline - Single grey tick (bold)
                  return <span className="text-[#6B6B5E] dark:text-gray-400 font-bold text-sm opacity-60" title="Sent (user offline)">✓</span>;
                } else if (isPending) {
                  // Pending/No internet - Clock icon
                  return <FiClock size={12} className="text-[#6B6B5E] dark:text-gray-400 opacity-60 animate-pulse" title="Pending/Sending..." />;
                } else {
                  // Default: Sent - Single grey tick (bold)
                  return <span className="text-[#6B6B5E] dark:text-gray-400 font-bold text-sm opacity-60" title="Sent">✓</span>;
                }
              })()}
            </>
          )}
        </div>
      </div>
    </div>
  );
});

MessageBubble.displayName = 'MessageBubble';

export default MessageBubble;





















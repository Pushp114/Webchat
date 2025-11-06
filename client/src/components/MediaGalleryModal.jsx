import React, { useState, useEffect } from 'react';
import { FiX, FiImage, FiVideo, FiFile } from 'react-icons/fi';
import { useChat } from '../contexts/ChatContext';

const MediaGalleryModal = ({ isOpen, onClose, conversationId }) => {
  const { messages, activeConversation } = useChat();
  const [mediaItems, setMediaItems] = useState([]);
  const [filter, setFilter] = useState('all'); // all, images, videos, files

  useEffect(() => {
    if (!isOpen || !activeConversation) return;

    const convMessages = messages[activeConversation._id] || [];
    const items = [];

    convMessages.forEach((message) => {
      if (message.attachment?.url && message.messageType) {
        if (filter === 'all' || 
            (filter === 'images' && message.messageType === 'image') ||
            (filter === 'videos' && message.messageType === 'video') ||
            (filter === 'files' && message.messageType === 'file')) {
          items.push({
            ...message,
            attachment: message.attachment,
            type: message.messageType
          });
        }
      }
    });

    setMediaItems(items.reverse());
  }, [isOpen, activeConversation, messages, filter]);

  const getMediaUrl = (item) => {
    if (item.attachment.url.startsWith('http')) {
      return item.attachment.url;
    }
    return `${window.location.origin}${item.attachment.url}`;
  };

  const openMedia = (item) => {
    const url = getMediaUrl(item);
    window.open(url, '_blank');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#2A2A1F] rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-[#2C2416] dark:text-[#F9F8F4]">Media, Links & Docs</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <FiX size={20} />
          </button>
        </div>

        <div className="flex items-center gap-2 p-4 border-b border-gray-200 dark:border-gray-700">
          <button
            onClick={() => setFilter('all')}
            className={`px-4 py-2 rounded-lg transition-colors ${
              filter === 'all' 
                ? 'bg-[#f5e6b3] text-[#2C2416]' 
                : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('images')}
            className={`px-4 py-2 rounded-lg transition-colors flex items-center gap-2 ${
              filter === 'images' 
                ? 'bg-[#f5e6b3] text-[#2C2416]' 
                : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
            }`}
          >
            <FiImage size={16} />
            Images
          </button>
          <button
            onClick={() => setFilter('videos')}
            className={`px-4 py-2 rounded-lg transition-colors flex items-center gap-2 ${
              filter === 'videos' 
                ? 'bg-[#f5e6b3] text-[#2C2416]' 
                : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
            }`}
          >
            <FiVideo size={16} />
            Videos
          </button>
          <button
            onClick={() => setFilter('files')}
            className={`px-4 py-2 rounded-lg transition-colors flex items-center gap-2 ${
              filter === 'files' 
                ? 'bg-[#f5e6b3] text-[#2C2416]' 
                : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
            }`}
          >
            <FiFile size={16} />
            Files
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {mediaItems.length === 0 ? (
            <div className="text-center py-8 text-gray-500">No media found</div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {mediaItems.map((item) => (
                <div
                  key={item._id || item.id}
                  onClick={() => openMedia(item)}
                  className="relative group cursor-pointer rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 aspect-square"
                >
                  {item.type === 'image' ? (
                    <img
                      src={getMediaUrl(item)}
                      alt={item.attachment.filename || 'Image'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      onError={(e) => {
                        e.target.style.display = 'none';
                        e.target.parentElement.innerHTML = '<div class="flex items-center justify-center h-full text-gray-400">Image</div>';
                      }}
                    />
                  ) : item.type === 'video' ? (
                    <div className="w-full h-full flex items-center justify-center bg-black">
                      <video
                        src={getMediaUrl(item)}
                        className="w-full h-full object-contain"
                        preload="metadata"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                        <FiVideo size={32} className="text-white" />
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4">
                      <FiFile size={48} className="text-gray-400 mb-2" />
                      <p className="text-xs text-gray-500 text-center truncate w-full">
                        {item.attachment.filename || 'File'}
                      </p>
                    </div>
                  )}
                  <div className="absolute bottom-0 left-0 right-0 bg-black/50 text-white text-xs p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MediaGalleryModal;




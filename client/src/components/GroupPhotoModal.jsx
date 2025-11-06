import React, { useState } from 'react';
import { FiX, FiUpload, FiUsers } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';

const GroupPhotoModal = ({ isOpen, onClose, conversation }) => {
  const { loadConversations } = useChat();
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(null);

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert('Image file is too large. Maximum size is 5MB.');
      return;
    }

    // Show preview
    const reader = new FileReader();
    reader.onload = (e) => setPreview(e.target.result);
    reader.readAsDataURL(file);
  };

  const handleUpload = async () => {
    const fileInput = document.getElementById('group-photo-input');
    const file = fileInput?.files?.[0];
    if (!file) {
      alert('Please select an image');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await axios.post('/api/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      // Update conversation avatar
      await axios.put(`/api/conversations/${conversation._id}`, {
        avatar: response.data.url
      });

      await loadConversations();
      alert('Group photo updated successfully!');
      onClose();
    } catch (error) {
      console.error('Upload error:', error);
      alert('Failed to upload group photo. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#2A2A1F] rounded-xl shadow-2xl w-full max-w-md flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-[#2C2416] dark:text-[#F9F8F4]">Change Group Photo</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          >
            <FiX size={20} />
          </button>
        </div>

        <div className="p-6">
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              {preview ? (
                <img
                  src={preview}
                  alt="Preview"
                  className="w-32 h-32 rounded-full object-cover border-4 border-[#f5e6b3]"
                />
              ) : conversation?.avatar ? (
                <img
                  src={conversation.avatar.startsWith('http') ? conversation.avatar : `${window.location.origin}${conversation.avatar}`}
                  alt={conversation.name}
                  className="w-32 h-32 rounded-full object-cover border-4 border-[#f5e6b3]"
                  onError={(e) => {
                    e.target.style.display = 'none';
                  }}
                />
              ) : (
                <div className="w-32 h-32 rounded-full bg-[#f5e6b3] flex items-center justify-center border-4 border-[#f5e6b3]">
                  <FiUsers size={48} className="text-[#2C2416]" />
                </div>
              )}
            </div>

            <input
              type="file"
              id="group-photo-input"
              accept="image/*"
              className="hidden"
              onChange={handleFileSelect}
            />
            <label
              htmlFor="group-photo-input"
              className="px-4 py-2 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors cursor-pointer flex items-center gap-2"
            >
              <FiUpload size={18} />
              <span>Choose Image</span>
            </label>

            {preview && (
              <button
                onClick={handleUpload}
                disabled={uploading}
                className="px-6 py-2 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {uploading ? 'Uploading...' : 'Save Group Photo'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default GroupPhotoModal;

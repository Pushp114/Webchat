import React, { useState } from 'react';
import { FiX, FiUpload, FiUser } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useAuth } from '../contexts/AuthContext';

const ProfilePictureModal = ({ isOpen, onClose, onUpdate }) => {
  const { user, setUser } = useAuth();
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
    const fileInput = document.getElementById('profile-picture-input');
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

      // Update user profile
      const updateResponse = await axios.put('/api/users/me', {
        avatar: response.data.url
      });

      if (updateResponse.data.user) {
        setUser(updateResponse.data.user);
        localStorage.setItem('user', JSON.stringify(updateResponse.data.user));
        alert('Profile picture updated successfully!');
        onUpdate?.();
        onClose();
      }
    } catch (error) {
      console.error('Upload error:', error);
      alert('Failed to upload profile picture. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#2A2A1F] rounded-xl shadow-2xl w-full max-w-md flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-[#2C2416] dark:text-[#F9F8F4]">Change Profile Picture</h2>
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
              ) : user?.avatar ? (
                <img
                  src={user.avatar.startsWith('http') ? user.avatar : `${window.location.origin}${user.avatar}`}
                  alt={user.displayName}
                  className="w-32 h-32 rounded-full object-cover border-4 border-[#f5e6b3]"
                  crossOrigin="anonymous"
                  onError={(e) => {
                    console.error('Profile image load error:', user.avatar);
                    e.target.style.display = 'none';
                    const parent = e.target.parentElement;
                    if (parent && !parent.querySelector('.avatar-error')) {
                      const errorDiv = document.createElement('div');
                      errorDiv.className = 'avatar-error w-32 h-32 rounded-full bg-[#f5e6b3] flex items-center justify-center';
                      errorDiv.innerHTML = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
                      parent.appendChild(errorDiv);
                    }
                  }}
                  onLoad={() => {
                    // Remove any error messages if image loads successfully
                    const parent = document.getElementById('profile-picture-input')?.parentElement?.previousElementSibling;
                    const errorDiv = parent?.querySelector('.avatar-error');
                    if (errorDiv) {
                      errorDiv.remove();
                    }
                  }}
                />
              ) : (
                <div className="w-32 h-32 rounded-full bg-[#f5e6b3] flex items-center justify-center border-4 border-[#f5e6b3]">
                  <FiUser size={48} className="text-[#2C2416]" />
                </div>
              )}
            </div>

            <input
              type="file"
              id="profile-picture-input"
              accept="image/*"
              className="hidden"
              onChange={handleFileSelect}
            />
            <label
              htmlFor="profile-picture-input"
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
                {uploading ? 'Uploading...' : 'Save Profile Picture'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfilePictureModal;

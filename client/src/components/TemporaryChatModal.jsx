import React, { useState } from 'react';
import { FiX, FiClock, FiCopy, FiMaximize2 } from 'react-icons/fi';
import { QRCodeCanvas } from 'qrcode.react';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';

const TemporaryChatModal = ({ isOpen, onClose }) => {
  const [duration, setDuration] = useState(24); // hours
  const [chatName, setChatName] = useState(''); // Name for the temporary chat
  const [chatPurpose, setChatPurpose] = useState(''); // Purpose for the temporary chat
  const [qrToken, setQrToken] = useState(null);
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { loadConversations } = useChat();

  const createTemporaryChat = async () => {
    if (!chatName.trim()) {
      setError('Please enter a name for this temporary chat');
      return;
    }
    
    if (!chatPurpose.trim()) {
      setError('Please enter the purpose of this temporary chat');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + duration);

      const response = await axios.post('/api/conversations', {
        type: 'temporary',
        name: chatName.trim(), // Use provided name
        description: chatPurpose.trim(), // Use provided purpose
        participants: [], // Empty for temporary - people join via QR
        expiresAt: expiresAt.toISOString()
      });

      if (response.data && response.data.conversation) {
        const token = response.data.conversation.qrCodeToken;
        if (!token) {
          throw new Error('QR token not generated. Please try again.');
        }
        
        // Use explicit frontend URL - fix "site can't be reached" issue
        const frontendUrl = import.meta.env.VITE_FRONTEND_URL || window.location.origin;
        const url = `${frontendUrl}/chat/temp/${token}`;
        
        setQrToken(token);
        setQrUrl(url);
        setError(''); // Clear any previous errors
        await loadConversations();
      } else {
        throw new Error('Invalid response from server. Please try again.');
      }
    } catch (error) {
      console.error('Create temporary chat error:', error);
      const errorMsg = error.response?.data?.error || 
                       error.response?.data?.message || 
                       error.message || 
                       'Failed to create temporary chat. Please check your connection and try again.';
      
      // Show detailed error for debugging
      if (process.env.NODE_ENV === 'development') {
        console.error('Full error:', error);
        console.error('Response:', error.response?.data);
      }
      
      setError(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const copyLink = () => {
    navigator.clipboard.writeText(qrUrl);
    alert('Link copied to clipboard!');
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-accent-light dark:bg-accent-dark rounded-2xl shadow-xl max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 border-b border-border-light dark:border-border-dark flex items-center justify-between">
          <h2 className="text-xl font-semibold text-text-light dark:text-text-dark flex items-center gap-2">
            <FiMaximize2 size={18} />
            Temporary Chat
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-secondary/20 dark:hover:bg-secondary/10 rounded-lg transition-colors"
          >
            <FiX size={20} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
              <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
              <button
                onClick={() => {
                  setError('');
                  // Try to refresh token by reloading page
                  window.location.reload();
                }}
                className="mt-2 text-xs text-red-600 dark:text-red-400 underline"
              >
                Refresh and try again
              </button>
            </div>
          )}

          {!qrToken ? (
            <>
              <div>
                <label className="block text-sm font-medium mb-2 text-text-light dark:text-text-dark">
                  Chat Purpose *
                </label>
                <textarea
                  value={chatPurpose}
                  onChange={(e) => setChatPurpose(e.target.value)}
                  placeholder="e.g., Discuss project details, Quick meeting, Share files"
                  rows={3}
                  className="w-full px-4 py-3 rounded-lg border border-border-light dark:border-border-dark bg-primary-light dark:bg-accent-dark/50 text-text-light dark:text-text-dark focus:outline-none focus:ring-2 focus:ring-secondary mb-4 resize-none"
                />
                <p className="text-xs text-text-secondary mb-4">
                  Describe the purpose of this temporary chat
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-text-light dark:text-text-dark">
                  Your Name *
                </label>
                <input
                  type="text"
                  value={chatName}
                  onChange={(e) => setChatName(e.target.value)}
                  placeholder="e.g., John, User A, Alice"
                  className="w-full px-4 py-3 rounded-lg border border-border-light dark:border-border-dark bg-primary-light dark:bg-accent-dark/50 text-text-light dark:text-text-dark focus:outline-none focus:ring-2 focus:ring-secondary mb-4"
                />
                <p className="text-xs text-text-secondary mb-4">
                  Enter your name to show in the chat
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-2 text-text-light dark:text-text-dark">
                  Chat Duration
                </label>
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-full px-4 py-3 rounded-lg border border-border-light dark:border-border-dark bg-primary-light dark:bg-accent-dark/50 text-text-light dark:text-text-dark focus:outline-none focus:ring-2 focus:ring-secondary"
                >
                  <option value={1}>1 Hour</option>
                  <option value={6}>6 Hours</option>
                  <option value={12}>12 Hours</option>
                  <option value={24}>1 Day</option>
                  <option value={168}>1 Week</option>
                  <option value={720}>1 Month</option>
                </select>
                <p className="mt-2 text-xs text-text-secondary">
                  The chat will automatically expire after {duration} hour{duration !== 1 ? 's' : ''}
                </p>
              </div>

              <button
                onClick={createTemporaryChat}
                disabled={loading || !chatName.trim() || !chatPurpose.trim()}
                className="w-full bg-secondary text-white py-3 rounded-lg font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading ? 'Creating...' : (
                  <>
                    <FiMaximize2 size={20} />
                    Generate QR Code
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <div className="flex flex-col items-center space-y-4">
                <div className="p-4 bg-primary-light rounded-lg border-2 border-border-light flex items-center justify-center">
                  <QRCodeCanvas value={qrUrl} size={200} />
                </div>
                <p className="text-sm text-text-secondary text-center">
                  Scan this QR code or share the link below to start a temporary chat
                </p>
                <div className="w-full flex gap-2">
                  <input
                    type="text"
                    value={qrUrl}
                    readOnly
                    className="flex-1 px-4 py-2 rounded-lg border border-border-light dark:border-border-dark bg-primary-light dark:bg-accent-dark/50 text-text-light dark:text-text-dark text-sm"
                  />
                  <button
                    onClick={copyLink}
                    className="px-4 py-2 bg-secondary/30 dark:bg-secondary/20 hover:bg-secondary/40 dark:hover:bg-secondary/30 rounded-lg transition-colors"
                    title="Copy link"
                  >
                    <FiCopy size={20} />
                  </button>
                </div>
                <div className="flex items-center gap-2 text-sm text-text-secondary">
                  <FiClock size={16} />
                  Expires in {duration} hour{duration !== 1 ? 's' : ''}
                </div>
              </div>

              <button
                onClick={() => {
                  setQrToken(null);
                  setQrUrl('');
                  setError('');
                }}
                className="w-full border border-gray-300 dark:border-gray-600 text-text-light dark:text-text-dark py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                Create Another
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default TemporaryChatModal;










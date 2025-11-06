import React, { useState } from 'react';
import { FiX, FiSearch, FiUserPlus, FiMaximize2, FiLink, FiCopy, FiCheck } from 'react-icons/fi';
import axios from '../utils/axiosConfig';
import { useAuth } from '../contexts/AuthContext';
import QRCode from 'qrcode.react';

const AddFriendModal = ({ isOpen, onClose }) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('search'); // 'search', 'qr', 'link', 'username'
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [myFriendCode, setMyFriendCode] = useState('');
  const [friendLink, setFriendLink] = useState('');

  React.useEffect(() => {
    if (isOpen && user) {
      // Generate friend code if doesn't exist
      if (!user.friendCode) {
        generateFriendCode();
      } else {
        setMyFriendCode(user.friendCode);
        updateFriendLink(user.friendCode);
      }
    }
  }, [isOpen, user]);

  const generateFriendCode = async () => {
    try {
      // Generate unique friend code: username-XXXX format
      const code = `${user.accountCode || 'user'}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      await axios.put('/api/users/me', { friendCode: code });
      setMyFriendCode(code);
      updateFriendLink(code);
    } catch (error) {
      console.error('Generate friend code error:', error);
    }
  };

  const updateFriendLink = (code) => {
    const frontendUrl = import.meta.env.VITE_FRONTEND_URL || window.location.origin;
    setFriendLink(`${frontendUrl}/add-friend/${code}`);
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    setLoading(true);
    try {
      const query = searchQuery.replace(/^@/, '').trim();
      
      if (!query) {
        setSearchResults([]);
        setLoading(false);
        return;
      }
      
      // Search by account code (exact match) or display name (partial match)
      const response = await axios.get(`/api/users/search?q=${encodeURIComponent(query)}&exact=true`);
      const users = response.data.users || [];
      setSearchResults(users);
    } catch (error) {
      console.error('Search error:', error);
      setSearchResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleAddFriend = async (userId) => {
    try {
      await axios.post('/api/users/friends/request', { userId });
      alert('Friend request sent!');
      setSearchQuery('');
      setSearchResults([]);
      onClose();
    } catch (error) {
      alert(error.response?.data?.error || 'Failed to send friend request');
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-[#fdfaf5] rounded-2xl shadow-premium border border-[#E8E4D8] max-w-md w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E8E4D8] flex items-center justify-between">
          <h2 className="text-xl font-bold text-[#2C2416]">Add Friend</h2>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-[#f5e6b3]/30 rounded-lg transition-colors"
          >
            <FiX size={20} className="text-[#2C2416]" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[#E8E4D8] px-6">
          <button
            onClick={() => setActiveTab('search')}
            className={`px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === 'search'
                ? 'text-[#2C2416] border-b-2 border-[#f5e6b3]'
                : 'text-[#6B6B5E] hover:text-[#2C2416]'
            }`}
          >
            <FiSearch className="inline mr-1" />
            Search
          </button>
          <button
            onClick={() => setActiveTab('qr')}
            className={`px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === 'qr'
                ? 'text-[#2C2416] border-b-2 border-[#f5e6b3]'
                : 'text-[#6B6B5E] hover:text-[#2C2416]'
            }`}
          >
            <FiMaximize2 className="inline mr-1" />
            QR Code
          </button>
          <button
            onClick={() => setActiveTab('link')}
            className={`px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === 'link'
                ? 'text-[#2C2416] border-b-2 border-[#f5e6b3]'
                : 'text-[#6B6B5E] hover:text-[#2C2416]'
            }`}
          >
            <FiLink className="inline mr-1" />
            Share Link
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {activeTab === 'search' && (
            <div>
              <form onSubmit={handleSearch} className="mb-4">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by account code or username"
                    className="flex-1 px-4 py-2.5 rounded-lg border border-[#E8E4D8] bg-[#f8f5f0] text-[#2C2416] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-4 py-2.5 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors font-medium disabled:opacity-50"
                  >
                    {loading ? '...' : <FiSearch />}
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {searchResults.length === 0 && searchQuery && !loading && (
                  <p className="text-sm text-[#6B6B5E] text-center py-4">No users found</p>
                )}
                {searchResults.map((user) => (
                  <div
                    key={user._id}
                    className="flex items-center justify-between p-3 bg-[#f8f5f0] rounded-lg border border-[#E8E4D8]"
                  >
                    <div>
                      <p className="font-medium text-[#2C2416]">{user.displayName || 'User'}</p>
                      <p className="text-xs text-[#6B6B5E]">@{user.accountCode}</p>
                    </div>
                    <button
                      onClick={() => handleAddFriend(user._id)}
                      className="px-3 py-1.5 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors text-sm font-medium flex items-center gap-1"
                    >
                      <FiUserPlus size={14} />
                      Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'qr' && (
            <div className="text-center">
              <p className="text-sm text-[#6B6B5E] mb-4">
                Share your QR code with friends to let them add you
              </p>
              {myFriendCode ? (
                <div className="bg-white p-4 rounded-lg inline-block mb-4">
                  <QRCode value={friendLink} size={200} />
                </div>
              ) : (
                <p className="text-sm text-[#6B6B5E]">Generating QR code...</p>
              )}
              {myFriendCode && (
                <div>
                  <p className="text-xs text-[#6B6B5E] mb-2">Your Friend Code:</p>
                  <div className="flex items-center gap-2 justify-center">
                    <code className="px-3 py-2 bg-[#f8f5f0] rounded border border-[#E8E4D8] text-[#2C2416] font-mono">
                      {myFriendCode}
                    </code>
                    <button
                      onClick={() => copyToClipboard(myFriendCode)}
                      className="p-2 hover:bg-[#f5e6b3]/30 rounded transition-colors"
                    >
                      {copied ? <FiCheck className="text-green-600" /> : <FiCopy />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'link' && (
            <div>
              <p className="text-sm text-[#6B6B5E] mb-4">
                Share this link with friends to let them add you
              </p>
              {friendLink ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={friendLink}
                      readOnly
                      className="flex-1 px-4 py-2.5 rounded-lg border border-[#E8E4D8] bg-[#f8f5f0] text-[#2C2416] text-sm"
                    />
                    <button
                      onClick={() => copyToClipboard(friendLink)}
                      className="p-2.5 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors"
                    >
                      {copied ? <FiCheck className="text-green-600" /> : <FiCopy />}
                    </button>
                  </div>
                  {myFriendCode && (
                    <div>
                      <p className="text-xs text-[#6B6B5E] mb-2">Or share your Friend Code:</p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-3 py-2 bg-[#f8f5f0] rounded border border-[#E8E4D8] text-[#2C2416] font-mono text-sm">
                          {myFriendCode}
                        </code>
                        <button
                          onClick={() => copyToClipboard(myFriendCode)}
                          className="p-2.5 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors"
                        >
                          {copied ? <FiCheck className="text-green-600" /> : <FiCopy />}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[#6B6B5E]">Generating link...</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AddFriendModal;


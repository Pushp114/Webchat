import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from '../utils/axiosConfig';
import { useChat } from '../contexts/ChatContext';
import { useAuth } from '../contexts/AuthContext';

const TempChatJoin = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const { setActiveConversation, loadConversations, loadMessages } = useChat();
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [userName, setUserName] = useState(''); // Name user enters before joining
  // Removed userPurpose - only asking for name for link users
  const [conversationInfo, setConversationInfo] = useState(null); // Store conversation info before joining

  useEffect(() => {
    const loadConversationInfo = async () => {
      if (!token) {
        setError('Missing token');
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        // First, get conversation info (don't join yet)
        const infoResponse = await axios.get(`/api/conversations/qr/${token}`);
        
        if (infoResponse.data.conversation) {
          // Check if expired
          if (infoResponse.data.conversation.expiresAt && 
              new Date(infoResponse.data.conversation.expiresAt) < new Date()) {
            setError('This temporary chat has expired');
            setLoading(false);
            return;
          }

          // Store conversation info - don't join yet, wait for user to enter name and purpose
          setConversationInfo(infoResponse.data.conversation);
        }
      } catch (error) {
        console.error('Load conversation info error:', error);
        const errorMsg = error.response?.data?.error || error.message || 'Failed to load chat information';
        setError(errorMsg);
      } finally {
        setLoading(false);
      }
    };

    if (token) {
      loadConversationInfo();
    }
  }, [token]);

  const handleJoinChat = async () => {
    if (!userName.trim()) {
      setError('Please enter your name');
      return;
    }
    // Removed purpose requirement - only name needed

    if (!token || !conversationInfo) {
      setError('Missing required information');
      return;
    }

    setJoining(true);
    setError('');

    try {
      // Join the conversation - NO AUTHENTICATION REQUIRED (send userName in body)
      const joinResponse = await axios.post(`/api/conversations/qr/${token}/join`, {
        userName: userName.trim()
      });
      
      if (joinResponse.data.conversation) {
        // Store guest user ID and name properly - this ensures name shows correctly
        if (joinResponse.data.isGuest && joinResponse.data.userId) {
          localStorage.setItem('tempUserId', joinResponse.data.userId);
          localStorage.setItem('tempUserName', userName.trim());
        } else if (joinResponse.data.userId && !user) {
          localStorage.setItem('tempUserId', joinResponse.data.userId);
          localStorage.setItem('tempUserName', userName.trim());
        }
        
        // Update conversation with user's name only (no purpose) - try to update participant's guestName
        try {
          if (joinResponse.data.userId) {
            // Try to update participant's guestName field
            await axios.put(`/api/conversations/${joinResponse.data.conversation._id}/participants`, {
              userId: joinResponse.data.userId,
              guestName: userName.trim()
            });
          }
        } catch (updateError) {
          console.warn('Failed to update participant name:', updateError);
          // Continue anyway - name is stored in localStorage
        }

        // Set active conversation BEFORE navigating
        setActiveConversation(joinResponse.data.conversation);
        setJoining(false); // Reset joining state
        
        // Navigate immediately - load conversations and messages in parallel after navigation
        navigate('/chat', { replace: true });
        
        // Load conversations and messages in background (don't wait)
        Promise.all([
          loadConversations(),
          loadMessages(joinResponse.data.conversation._id)
        ]).catch(err => {
          console.error('Background load error:', err);
          // Don't show error - user already navigated
        });
      }
    } catch (error) {
      console.error('Join temporary chat error:', error);
      const errorMsg = error.response?.data?.error || error.message || 'Failed to join temporary chat';
      setError(errorMsg);
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f5f0]">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-[#f5e6b3] border-t-[#2C2416] rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-[#2C2416] text-sm font-medium">Loading chat information...</p>
        </div>
      </div>
    );
  }

  if (error && !conversationInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f5f0] px-4">
        <div className="bg-[#fdfaf5] rounded-2xl shadow-premium p-8 border border-[#E8E4D8] max-w-md w-full text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-2xl">⚠️</span>
          </div>
          <h2 className="text-xl font-semibold mb-2 text-[#2C2416]">Unable to Join</h2>
          <p className="text-[#6B6B5E] mb-6">{error}</p>
          <button
            onClick={() => navigate('/chat')}
            className="px-6 py-3 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle hover:shadow-premium font-medium"
          >
            Go to Chat
          </button>
        </div>
      </div>
    );
  }

  // NO LOGIN REQUIRED - Allow guest access for temporary chats

  if (conversationInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f5f0] px-4">
        <div className="bg-[#fdfaf5] rounded-2xl shadow-premium p-6 sm:p-8 border border-[#E8E4D8] max-w-md w-full">
          <h2 className="text-xl font-semibold mb-4 text-[#2C2416] text-center">Join Temporary Chat</h2>
          
          <div className="mb-4 p-4 bg-[#f5e6b3]/20 rounded-lg">
            <p className="text-sm font-medium text-[#2C2416] mb-1">Chat Created By:</p>
            <p className="text-sm text-[#6B6B5E]">{conversationInfo.name || 'Anonymous'}</p>
            {conversationInfo.description && (
              <>
                <p className="text-sm font-medium text-[#2C2416] mt-2 mb-1">Purpose:</p>
                <p className="text-sm text-[#6B6B5E]">{conversationInfo.description}</p>
              </>
            )}
          </div>

          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-medium mb-2 text-[#2C2416]">
                Your Name *
              </label>
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="e.g., John, User B, Alice"
                className="w-full px-4 py-3 rounded-lg border border-[#E8E4D8] bg-[#f8f5f0] text-[#2C2416] focus:outline-none focus:ring-2 focus:ring-[#f5e6b3]"
              />
            </div>
            {/* Removed purpose field - only name required for link users */}
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm text-red-600">{error}</p>
            </div>
          )}

          <button
            onClick={handleJoinChat}
            disabled={joining || !userName.trim()}
            className="w-full px-6 py-3 bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle hover:shadow-premium font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {joining ? 'Joining...' : 'Join Chat'}
          </button>
        </div>
      </div>
    );
  }

  return null;
};

export default TempChatJoin;


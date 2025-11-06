import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useChat } from '../contexts/ChatContext';
import ConversationList from '../components/ConversationList';
import ChatWindow from '../components/ChatWindow';
import UserProfile from '../components/UserProfile';
import NewChatButton from '../components/NewChatButton';
import TemporaryChatModal from '../components/TemporaryChatModal';
import AllFriendsModal from '../components/AllFriendsModal';
import GroupChatModal from '../components/GroupChatModal';
import AddFriendModal from '../components/AddFriendModal';
import FriendManagement from '../components/FriendManagement';
import QuickActions from '../components/QuickActions';
import NotificationButton from '../components/NotificationButton';
import ProfilePictureModal from '../components/ProfilePictureModal';
import { FiSettings, FiMessageSquare, FiUsers, FiArchive, FiCamera } from 'react-icons/fi';

const Chat = () => {
  const navigate = useNavigate();
  const authContext = useAuth();
  const user = authContext?.user || null;
  const { activeConversation } = useChat();
  
  // Check for guest user (temporary chat without login)
  const tempUserId = localStorage.getItem('tempUserId');
  const tempUserName = localStorage.getItem('tempUserName');
  
  // Create guest user object if needed
  const guestUser = tempUserId && !user ? {
    _id: tempUserId,
    id: tempUserId,
    displayName: tempUserName || 'Guest',
    accountCode: `guest_${tempUserId.slice(-6)}`,
    isGuest: true
  } : null;
  
  const effectiveUser = user || guestUser;
  const isGuest = !!tempUserId && !user; // Guest user (no registration)
  const [showProfile, setShowProfile] = useState(false);
  const [showTemporaryChat, setShowTemporaryChat] = useState(false);
  const [showAllFriends, setShowAllFriends] = useState(false);
  const [showGroupChat, setShowGroupChat] = useState(false);
  const [showAddFriend, setShowAddFriend] = useState(false);
  const [showFriendRequests, setShowFriendRequests] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [showProfilePictureModal, setShowProfilePictureModal] = useState(false);
  
  // Sidebar open by default - especially on desktop
  // On mobile: open by default if no conversation, close when conversation is selected
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    // Check if desktop (lg breakpoint)
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024; // Desktop: always open
    }
    return true; // Default to open
  });

  // Track window width for responsive behavior
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return true; // Default to desktop
  });

  // Handle sidebar state based on screen size and active conversation
  useEffect(() => {
    const handleResize = () => {
      const desktop = window.innerWidth >= 1024;
      setIsDesktop(desktop);
      
      if (desktop) {
        // Desktop: always open sidebar
        setIsSidebarOpen(true);
      } else {
        // Mobile: open if no conversation, close if conversation is selected
        setIsSidebarOpen(!activeConversation);
      }
    };

    // Initial check
    handleResize();
    
    // Listen for resize events
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [activeConversation]);

  // Close sidebar when conversation is selected on mobile only
  useEffect(() => {
    if (isDesktop) {
      // Desktop: always open sidebar
      setIsSidebarOpen(true);
    } else {
      // Mobile: close when conversation selected, open when no conversation
      setIsSidebarOpen(!activeConversation);
    }
  }, [activeConversation, isDesktop]);

  // Listen for show sidebar event from ChatWindow back button
  useEffect(() => {
    const handleShowSidebar = () => {
      setIsSidebarOpen(true);
    };
    
    window.addEventListener('showSidebar', handleShowSidebar);
    return () => window.removeEventListener('showSidebar', handleShowSidebar);
  }, []);

  return (
    <div className="flex h-screen bg-[#f8f5f0] overflow-hidden font-medium relative">
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar toggle removed - now controlled by back button in ChatWindow */}

      {/* Sidebar - Premium Design - Fixed for all devices */}
      {/* Desktop: always visible, Mobile: controlled by isSidebarOpen state */}
      <div
        className={`fixed lg:relative inset-y-0 left-0 z-50 lg:z-auto w-72 sm:w-80 lg:w-72 border-r border-[#E8E4D8] bg-[#fdfaf5] flex flex-col shadow-premium lg:shadow-none transition-transform duration-300 ease-in-out ${
          isSidebarOpen || isDesktop ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ maxHeight: '100vh', overflow: 'hidden' }}
      >
        {/* Compact Header */}
        <div className="px-4 py-3 border-b border-[#E8E4D8] bg-[#fdfaf5]">
          {isGuest ? (
            // Guest User - Simple Header with Sign In
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-xs font-medium flex-shrink-0 shadow-subtle">
                  {effectiveUser?.displayName?.[0]?.toUpperCase() || 'G'}
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="text-sm font-medium text-[#2C2416] truncate">
                    {effectiveUser?.displayName || 'Guest'}
                  </h1>
                  <p className="text-xs text-[#6B6B5E] font-mono truncate">
                    Temporary Chat
                  </p>
                </div>
              </div>
              <button
                onClick={() => navigate('/login')}
                className="px-3 py-1.5 bg-[#f5e6b3] text-[#2C2416] rounded-lg hover:bg-[#f4dcb0] transition-colors text-sm font-medium"
                title="Sign In"
              >
                Sign In
              </button>
            </div>
          ) : (
            // Authenticated User - Full Header
            <>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    onClick={() => setShowProfilePictureModal(true)}
                    className="relative w-8 h-8 rounded-full bg-[#f5e6b3] text-[#2C2416] flex items-center justify-center text-xs font-medium flex-shrink-0 shadow-subtle overflow-hidden hover:ring-2 ring-[#f5e6b3] transition-all cursor-pointer group"
                    title="Change profile picture"
                  >
                    {user?.avatar ? (
                      <img
                        src={user.avatar.startsWith('http') ? user.avatar : `${window.location.origin}${user.avatar}`}
                        alt={user.displayName}
                        className="w-full h-full rounded-full object-cover"
                        crossOrigin="anonymous"
                        onError={(e) => {
                          console.error('Profile avatar load error:', user.avatar);
                          e.target.style.display = 'none';
                          const parent = e.target.parentElement;
                          if (parent && !parent.querySelector('.avatar-fallback')) {
                            const fallback = document.createElement('span');
                            fallback.className = 'avatar-fallback text-xs font-medium';
                            fallback.textContent = (user?.name || user?.displayName || user?.accountCode || 'U')?.[0]?.toUpperCase();
                            parent.appendChild(fallback);
                          }
                        }}
                        onLoad={() => {
                          // Remove any error fallback if image loads successfully
                          const parent = document.querySelector('.w-8.h-8.rounded-full')?.parentElement;
                          const fallback = parent?.querySelector('.avatar-fallback');
                          if (fallback) {
                            fallback.remove();
                          }
                        }}
                      />
                    ) : (
                      <span>{(user?.name || user?.displayName || user?.accountCode || 'U')?.[0]?.toUpperCase()}</span>
                    )}
                    <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <FiCamera size={14} className="text-white" />
                    </div>
                  </button>
                  <div className="min-w-0 flex-1">
                    <h1 className="text-sm font-medium text-[#2C2416] truncate">
                      {user?.name || user?.displayName || user?.accountCode || 'User'}
                    </h1>
                    <p className="text-xs text-[#6B6B5E] font-mono truncate">
                      @{user?.accountCode || 'user'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <NotificationButton onNotificationClick={() => {
                    setShowFriendRequests(true);
                  }} />
                  <button
                    onClick={() => setShowProfile(true)}
                    className="p-1 sm:p-1.5 hover:bg-[#f5e6b3]/30 rounded-lg transition-colors flex-shrink-0 touch-manipulation"
                    title="Settings"
                  >
                    <FiSettings size={12} className="sm:w-3.5 sm:h-3.5 text-[#6B6B5E]" />
                  </button>
                </div>
              </div>
              
              {/* Compact Quick Actions - Horizontal Bar */}
              <QuickActions
                onQR={() => {
                  setShowTemporaryChat(true);
                  if (window.innerWidth < 1024) setIsSidebarOpen(false);
                }}
                onGroup={() => {
                  setShowGroupChat(true);
                  if (window.innerWidth < 1024) setIsSidebarOpen(false);
                }}
                onFriends={() => {
                  setShowAddFriend(true);
                  if (window.innerWidth < 1024) setIsSidebarOpen(false);
                }}
                onSearch={() => {
                  setShowAddFriend(true);
                  if (window.innerWidth < 1024) setIsSidebarOpen(false);
                }}
              />
            </>
          )}
        </div>

        {/* New Chat Button - Only for authenticated users */}
        {!isGuest && (
          <div className="px-4 py-2.5 border-b border-[#E8E4D8] bg-[#fdfaf5]">
            <NewChatButton />
          </div>
        )}

        {/* Archive Tabs - Only for authenticated users */}
        {!isGuest && (
          <div className="px-4 py-2 border-b border-[#E8E4D8] bg-[#fdfaf5]">
            <div className="flex gap-1 rounded-lg bg-[#f5e6b3]/20 p-1">
              <button
                onClick={() => setShowArchived(false)}
                className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md transition-colors ${
                  !showArchived
                    ? 'bg-[#f5e6b3] text-[#2C2416] shadow-subtle'
                    : 'text-[#6B6B5E] hover:bg-[#f5e6b3]/30'
                }`}
              >
                <span>Active</span>
              </button>
              <button
                onClick={() => setShowArchived(true)}
                className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md transition-colors ${
                  showArchived
                    ? 'bg-[#f5e6b3] text-[#2C2416] shadow-subtle'
                    : 'text-[#6B6B5E] hover:bg-[#f5e6b3]/30'
                }`}
              >
                <FiArchive size={14} />
                <span>Archived</span>
              </button>
            </div>
          </div>
        )}

        {/* Conversation List - Show for all users (including guests) */}
        <div className="flex-1 overflow-y-auto">
          <ConversationList showArchived={showArchived} />
        </div>

        {/* Friends Button - Bottom right, icon only - Only for authenticated users */}
        {!isGuest && (
          <div className="absolute bottom-4 right-4 z-10">
            <button
              onClick={() => {
                setShowAllFriends(true);
                if (window.innerWidth < 1024) setIsSidebarOpen(false);
              }}
              className="p-3 bg-[#f5e6b3] hover:bg-[#f4dcb0] rounded-full transition-all shadow-subtle hover:shadow-premium flex items-center justify-center"
              title="All Friends"
            >
              <FiUsers size={20} className="text-[#2C2416]" />
            </button>
          </div>
        )}
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col bg-[#f8f5f0] w-full lg:w-auto">
        {activeConversation ? (
          <ChatWindow />
        ) : (
          <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
            <div className="text-center max-w-xl w-full">
              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-[#f5e6b3] flex items-center justify-center mx-auto mb-4 sm:mb-6 shadow-premium">
                <svg width="20" height="20" className="sm:w-6 sm:h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-[#6B6B5E]">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                </svg>
              </div>
              <h2 className="text-xl sm:text-2xl font-medium text-[#2C2416] mb-2">
                Welcome to E2E Chat
              </h2>
              <p className="text-xs sm:text-sm text-[#6B6B5E] mb-4 sm:mb-6">
                Secure end-to-end encrypted messaging
              </p>
              
              {/* Compact Feature Links - Only for authenticated users */}
              {!isGuest && (
                <div className="flex flex-wrap gap-2 sm:gap-3 justify-center">
                  {/* Friends button removed - feature is broken */}
                  <button
                    onClick={() => {
                      setShowTemporaryChat(true);
                      if (window.innerWidth < 1024) setIsSidebarOpen(false);
                    }}
                    className="px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-medium bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle hover:shadow-premium"
                  >
                    QR Chat
                  </button>
                  <button
                    onClick={() => {
                      setShowGroupChat(true);
                      if (window.innerWidth < 1024) setIsSidebarOpen(false);
                    }}
                    className="px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-medium bg-[#f5e6b3] text-[#2C2416] rounded-xl hover:bg-[#f4dcb0] transition-all shadow-subtle hover:shadow-premium"
                  >
                    Group Chat
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {showProfile && (
        <UserProfile onClose={() => setShowProfile(false)} />
      )}

      {showTemporaryChat && (
        <TemporaryChatModal
          isOpen={showTemporaryChat}
          onClose={() => setShowTemporaryChat(false)}
        />
      )}

      {/* Friends modal removed - feature is broken */}

      {showGroupChat && (
        <GroupChatModal
          isOpen={showGroupChat}
          onClose={() => setShowGroupChat(false)}
        />
      )}

      {/* All Friends Modal */}
      {showAllFriends && (
        <AllFriendsModal
          isOpen={showAllFriends}
          onClose={() => setShowAllFriends(false)}
        />
      )}
      
      {/* Profile Picture Modal */}
      <ProfilePictureModal
        isOpen={showProfilePictureModal}
        onClose={() => setShowProfilePictureModal(false)}
        onUpdate={() => {
          // Reload user data after profile picture update
          window.location.reload();
        }}
      />

      {/* Add Friend Modal */}
      {showAddFriend && (
        <AddFriendModal
          isOpen={showAddFriend}
          onClose={() => setShowAddFriend(false)}
        />
      )}

      {/* Friend Requests Modal */}
      {showFriendRequests && (
        <FriendManagement
          isOpen={showFriendRequests}
          onClose={() => setShowFriendRequests(false)}
        />
      )}

    </div>
  );
};

export default Chat;


















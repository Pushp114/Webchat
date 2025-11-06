import React, { useState } from 'react';
import { FiX, FiCopy, FiCheck, FiLogOut } from 'react-icons/fi';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

const UserProfile = ({ onClose }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const copyAccountCode = () => {
    navigator.clipboard.writeText(user?.accountCode || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div
      className="fixed inset-0 bg-black/30 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-accent-light dark:bg-accent-dark rounded-lg shadow-lg max-w-sm w-full mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-border-light dark:border-border-dark flex items-center justify-between">
          <h2 className="text-sm font-medium text-text-light dark:text-text-dark">
            Profile
          </h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-secondary/20 dark:hover:bg-secondary/10 rounded transition-colors"
          >
            <FiX size={14} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-secondary/40 dark:bg-secondary/20 text-text-light dark:text-text-dark flex items-center justify-center text-sm font-medium">
              {user?.displayName?.[0]?.toUpperCase() || 'U'}
            </div>
            <div>
              <p className="text-sm font-medium text-text-light dark:text-text-dark">
                {user?.displayName || 'User'}
              </p>
              <p className="text-xs text-text-secondary">{user?.email}</p>
            </div>
          </div>

          <div className="bg-accent-light dark:bg-accent-dark/50 rounded-lg p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-text-secondary mb-1">Account Code</p>
                <p className="text-sm font-mono font-medium text-text-light dark:text-text-dark">
                  @{user?.accountCode}
                </p>
              </div>
              <button
                onClick={copyAccountCode}
                className="p-1.5 bg-secondary/30 dark:bg-secondary/20 hover:bg-secondary/40 dark:hover:bg-secondary/30 rounded transition-colors"
                title="Copy account code"
              >
                {copied ? <FiCheck size={12} /> : <FiCopy size={12} />}
              </button>
            </div>
            <p className="text-xs text-text-secondary mt-2">
              Share this code with others to let them find and add you
            </p>
          </div>

          <button
            onClick={handleLogout}
            className="w-full px-4 py-2 bg-secondary/30 dark:bg-secondary/20 hover:bg-secondary/40 dark:hover:bg-secondary/30 text-text-light dark:text-text-dark rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-2"
          >
            <FiLogOut size={12} />
            Logout
          </button>
        </div>
      </div>
    </div>
  );
};

export default UserProfile;




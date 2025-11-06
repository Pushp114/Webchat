import React from 'react';
import { FiMaximize2, FiMessageSquare, FiSearch, FiCloud } from 'react-icons/fi';

const QuickActions = ({ onFriends, onQR, onGroup, onSearch }) => {
  return (
    <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto">
      <button
        onClick={onQR}
        className="flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 bg-[#f5e6b3]/30 hover:bg-[#f5e6b3]/50 rounded-lg transition-colors group shadow-subtle touch-manipulation flex-shrink-0"
        title="QR Chat"
      >
        <FiMaximize2 size={12} className="sm:w-3.5 sm:h-3.5 text-text-secondary group-hover:text-text-light" />
        <span className="text-[10px] sm:text-xs text-text-secondary group-hover:text-text-light">QR</span>
      </button>
      
      <button
        onClick={onGroup}
        className="flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 bg-[#f5e6b3]/30 hover:bg-[#f5e6b3]/50 rounded-lg transition-colors group shadow-subtle touch-manipulation flex-shrink-0"
        title="Group"
      >
        <FiMessageSquare size={12} className="sm:w-3.5 sm:h-3.5 text-text-secondary group-hover:text-text-light" />
        <span className="text-[10px] sm:text-xs text-text-secondary group-hover:text-text-light">Group</span>
      </button>

      <button
        onClick={onFriends}
        className="flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 bg-[#f5e6b3]/30 hover:bg-[#f5e6b3]/50 rounded-lg transition-colors group shadow-subtle touch-manipulation flex-shrink-0"
        title="Search & Add Friends"
      >
        <FiSearch size={12} className="sm:w-3.5 sm:h-3.5 text-text-secondary group-hover:text-text-light" />
        <span className="text-[10px] sm:text-xs text-text-secondary group-hover:text-text-light">Friends</span>
      </button>
    </div>
  );
};

export default QuickActions;

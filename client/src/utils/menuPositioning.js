/**
 * Smart menu positioning utility
 * Automatically positions menus to ensure they're always fully visible
 * Detects available space and intelligently adjusts position
 */

/**
 * Update menu position after it's rendered (when we know actual size)
 * This function intelligently positions menus to always stay visible
 */
export const updateMenuPosition = (triggerElement, menuElement, options = {}) => {
  if (!triggerElement || !menuElement) return;

  const viewportPadding = options.viewportPadding || 8;
  const margin = options.margin || 4;

  // Get actual measurements
  const triggerRect = triggerElement.getBoundingClientRect();
  
  // Force a reflow to get accurate menu size
  menuElement.style.visibility = 'hidden';
  menuElement.style.display = 'block';
  const menuRect = menuElement.getBoundingClientRect();
  menuElement.style.visibility = 'visible';
  
  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight
  };

  const menuSize = {
    width: menuRect.width || 220,
    height: menuRect.height || 200
  };

  // Calculate available space in all directions
  const space = {
    top: triggerRect.top - viewportPadding,
    bottom: viewport.height - triggerRect.bottom - viewportPadding,
    left: triggerRect.left - viewportPadding,
    right: viewport.width - triggerRect.right - viewportPadding
  };

  // Determine vertical position based on available space
  let verticalStyle = {};
  const preferredPosition = options.preferredPosition || 'bottom';
  
  // Check if preferred position has enough space
  if (preferredPosition === 'bottom') {
    if (space.bottom >= menuSize.height + margin) {
      // Enough space below - show below
      verticalStyle = {
        top: '100%',
        bottom: 'auto',
        marginTop: `${margin}px`,
        marginBottom: '0'
      };
    } else if (space.top >= menuSize.height + margin) {
      // Not enough below, but enough above - show above
      verticalStyle = {
        top: 'auto',
        bottom: '100%',
        marginTop: '0',
        marginBottom: `${margin}px`
      };
    } else {
      // Not enough space either side - use the side with more space and constrain height
      const maxAvailable = Math.max(space.top, space.bottom);
      const constrainedHeight = Math.min(maxAvailable - 10, window.innerHeight - 40); // Lock to viewport
      if (space.top > space.bottom) {
        verticalStyle = {
          top: 'auto',
          bottom: '100%',
          marginTop: '0',
          marginBottom: `${margin}px`,
          maxHeight: `${constrainedHeight}px`,
          overflowY: 'auto'
        };
      } else {
        verticalStyle = {
          top: '100%',
          bottom: 'auto',
          marginTop: `${margin}px`,
          marginBottom: '0',
          maxHeight: `${constrainedHeight}px`,
          overflowY: 'auto'
        };
      }
    }
  } else {
    // Preferred top
    if (space.top >= menuSize.height + margin) {
      verticalStyle = {
        top: 'auto',
        bottom: '100%',
        marginTop: '0',
        marginBottom: `${margin}px`
      };
    } else if (space.bottom >= menuSize.height + margin) {
      verticalStyle = {
        top: '100%',
        bottom: 'auto',
        marginTop: `${margin}px`,
        marginBottom: '0'
      };
    } else {
      const maxAvailable = Math.max(space.top, space.bottom);
      if (space.bottom > space.top) {
        verticalStyle = {
          top: '100%',
          bottom: 'auto',
          marginTop: `${margin}px`,
          marginBottom: '0',
          maxHeight: `${maxAvailable - 10}px`
        };
      } else {
        verticalStyle = {
          top: 'auto',
          bottom: '100%',
          marginTop: '0',
          marginBottom: `${margin}px`,
          maxHeight: `${maxAvailable - 10}px`
        };
      }
    }
  }

  // Determine horizontal position based on available space
  let horizontalStyle = {};
  const preferredAlign = options.preferredAlign || 'right';
  
  if (preferredAlign === 'right') {
    if (space.right >= menuSize.width) {
      // Enough space on right - align right
      horizontalStyle = {
        right: '0',
        left: 'auto'
      };
    } else if (space.left >= menuSize.width) {
      // Not enough on right, but enough on left - align left
      horizontalStyle = {
        right: 'auto',
        left: '0'
      };
    } else {
      // Not enough space either side - use the side with more space
      if (space.left > space.right) {
        horizontalStyle = {
          right: 'auto',
          left: '0'
        };
      } else {
        horizontalStyle = {
          right: '0',
          left: 'auto'
        };
      }
    }
  } else {
    // Preferred left
    if (space.left >= menuSize.width) {
      horizontalStyle = {
        right: 'auto',
        left: '0'
      };
    } else if (space.right >= menuSize.width) {
      horizontalStyle = {
        right: '0',
        left: 'auto'
      };
    } else {
      if (space.right > space.left) {
        horizontalStyle = {
          right: '0',
          left: 'auto'
        };
      } else {
        horizontalStyle = {
          right: 'auto',
          left: '0'
        };
      }
    }
  }

  // Apply all styles
  Object.assign(menuElement.style, {
    position: 'absolute',
    ...verticalStyle,
    ...horizontalStyle,
    overflowY: 'auto',
    zIndex: '150'
  });

  // Final check - ensure menu stays within viewport after positioning
  // Use requestAnimationFrame to ensure DOM has updated
  requestAnimationFrame(() => {
    const finalRect = menuElement.getBoundingClientRect();
    
    // Fix horizontal overflow - shift menu to stay within viewport
    if (finalRect.left < viewportPadding) {
      menuElement.style.left = `${viewportPadding}px`;
      menuElement.style.right = 'auto';
    } else if (finalRect.right > viewport.width - viewportPadding) {
      const overflow = finalRect.right - (viewport.width - viewportPadding);
      menuElement.style.right = `${viewportPadding + overflow}px`;
      menuElement.style.left = 'auto';
    }

    // Fix vertical overflow - shift menu to stay within viewport
    if (finalRect.top < viewportPadding) {
      menuElement.style.top = `${viewportPadding}px`;
      menuElement.style.bottom = 'auto';
      menuElement.style.marginTop = '0';
    } else if (finalRect.bottom > viewport.height - viewportPadding) {
      const overflow = finalRect.bottom - (viewport.height - viewportPadding);
      menuElement.style.bottom = `${viewportPadding + overflow}px`;
      menuElement.style.top = 'auto';
      menuElement.style.marginBottom = '0';
    }
  });
};

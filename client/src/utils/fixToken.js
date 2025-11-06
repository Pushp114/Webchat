// Helper function to validate and fix token issues
// Run this in browser console if you get token errors

export function validateToken() {
  const token = localStorage.getItem('token');
  if (!token) {
    console.log('❌ No token found in localStorage');
    return false;
  }

  const trimmed = token.trim();
  
  // Check if token has valid JWT structure (3 parts separated by dots)
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    console.log(`❌ Invalid token format: Expected 3 parts, got ${parts.length}`);
    console.log('💡 Clearing invalid token...');
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    return false;
  }

  // Check each part is valid base64
  try {
    parts.forEach((part, index) => {
      // Add padding if needed for base64 decoding
      while (part.length % 4) {
        part += '=';
      }
      atob(part);
    });
    console.log('✅ Token format is valid');
    return true;
  } catch (e) {
    console.log('❌ Token contains invalid base64 data');
    console.log('💡 Clearing invalid token...');
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    return false;
  }
}

// Auto-fix on import
if (typeof window !== 'undefined') {
  const token = localStorage.getItem('token');
  if (token) {
    const parts = token.trim().split('.');
    if (parts.length !== 3) {
      console.warn('🔧 Auto-fixing invalid token...');
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      // Reload to trigger re-authentication
      if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
        window.location.href = '/login';
      }
    }
  }
}






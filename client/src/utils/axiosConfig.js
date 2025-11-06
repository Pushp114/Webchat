import axios from 'axios';

// Configure axios base URL
axios.defaults.baseURL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

// Request interceptor to add token
axios.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      // Ensure token is clean and valid
      const cleanToken = token.trim();
      
      // Validate token format (JWT should have 3 parts separated by dots)
      if (cleanToken && cleanToken.includes('.') && cleanToken.split('.').length === 3) {
        config.headers.Authorization = `Bearer ${cleanToken}`;
      } else {
        // Invalid token format - remove it
        console.warn('[Axios] Invalid token format detected, removing from storage');
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        delete config.headers.Authorization;
      }
    } else {
      // Remove Authorization header if no token
      delete config.headers.Authorization;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle 401 errors
let isRedirecting = false; // Prevent multiple redirects

axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const errorMsg = error.response?.data?.error || '';
      const token = localStorage.getItem('token');
      const currentPath = window.location.pathname;
      
      // Check if user is a guest (has tempUserId)
      const tempUserId = localStorage.getItem('tempUserId');
      const isGuestUser = !!tempUserId;
      
      // Don't redirect if we're already on login/register/temp pages, if already redirecting, or if guest user
      if (currentPath.includes('/login') || 
          currentPath.includes('/register') || 
          currentPath.includes('/temp/') ||
          isRedirecting || 
          isGuestUser) {
        // Guest users can stay - don't redirect them
        return Promise.reject(error);
      }
      
      // Only clear and redirect for actual auth errors, not for device registration or other optional endpoints
      const isAuthError = errorMsg.includes('token') || 
                         errorMsg.includes('Token') || 
                         errorMsg.includes('expired') || 
                         errorMsg.includes('Invalid') ||
                         errorMsg.includes('Unauthorized') ||
                         errorMsg.includes('No token') ||
                         errorMsg.includes('format');
      
      // Don't redirect for conversation creation errors - let user see the error
      const isNonCriticalEndpoint = error.config?.url?.includes('/api/devices/register');
      
      if (isAuthError && !isNonCriticalEndpoint && !isGuestUser) {
        // Mark as redirecting to prevent multiple redirects
        if (!isRedirecting) {
          isRedirecting = true;
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          delete axios.defaults.headers.common['Authorization'];
          
          setTimeout(() => {
            window.location.href = '/login';
            isRedirecting = false;
          }, 500);
        }
      } else if (!token && !isNonCriticalEndpoint && !isGuestUser) {
        // No token at all and not on login/register, clear and redirect (but not for guests)
        if (!isRedirecting) {
          isRedirecting = true;
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          delete axios.defaults.headers.common['Authorization'];
          
          setTimeout(() => {
            window.location.href = '/login';
            isRedirecting = false;
          }, 500);
        }
      }
    }
    return Promise.reject(error);
  }
);

export default axios;



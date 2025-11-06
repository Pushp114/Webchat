import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const PrivateRoute = ({ children }) => {
  // Safely get auth context - handle hot-reload gracefully
  let user, loading;
  try {
    const auth = useAuth();
    user = auth?.user;
    loading = auth?.loading;
  } catch (error) {
    // During hot-reload, context might not be available
    console.warn('[PrivateRoute] Auth context not available:', error.message);
    user = null;
    loading = true;
  }
  
  // Check for guest user (temporary chat without login)
  const tempUserId = localStorage.getItem('tempUserId');
  const hasGuestAccess = !!tempUserId;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-primary-light dark:bg-primary-dark">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-secondary mx-auto mb-4"></div>
          <p className="text-text-secondary">Loading...</p>
        </div>
      </div>
    );
  }

  // Allow access if user is authenticated OR if guest user (tempUserId exists)
  return (user || hasGuestAccess) ? children : <Navigate to="/login" replace />;
};

export default PrivateRoute;






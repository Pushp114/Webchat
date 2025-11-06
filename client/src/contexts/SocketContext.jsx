import React, { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext();

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within SocketProvider');
  }
  return context;
};

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [tempUserId, setTempUserId] = useState(() => localStorage.getItem('tempUserId'));
  const { user } = useAuth();
  
  // Listen for tempUserId changes in localStorage
  useEffect(() => {
    const handleStorageChange = () => {
      const newTempUserId = localStorage.getItem('tempUserId');
      setTempUserId(newTempUserId);
    };
    
    // Listen for storage events (cross-tab)
    window.addEventListener('storage', handleStorageChange);
    
    // Also check periodically (for same-tab changes)
    const interval = setInterval(() => {
      const currentTempUserId = localStorage.getItem('tempUserId');
      if (currentTempUserId !== tempUserId) {
        setTempUserId(currentTempUserId);
      }
    }, 1000);
    
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      clearInterval(interval);
    };
  }, [tempUserId]);

  useEffect(() => {
    // Connect if user is authenticated OR if guest user (tempUserId exists)
    const userId = user?._id || user?.id;
    const guestUserId = tempUserId;
    
    if (userId || guestUserId) {
      const token = localStorage.getItem('token');
      
      const socketAuth = {};
      if (token) {
        socketAuth.token = token;
      }
      if (guestUserId) {
        socketAuth.guestUserId = guestUserId;
      }

      const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
      
      console.log('[SocketContext] Creating socket connection:', { userId, guestUserId, hasToken: !!token });
      
      const newSocket = io(apiUrl, {
        auth: socketAuth,
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity, // Keep trying to reconnect forever
        reconnectionDelay: 1000, // Start with 1 second
        reconnectionDelayMax: 5000, // Max 5 seconds between reconnection attempts
        timeout: 20000, // Connection timeout
        forceNew: false, // Reuse existing connection if available
        upgrade: true, // Allow upgrade from polling to websocket
        rememberUpgrade: true // Remember websocket upgrade
      });

      let reconnectTimeout = null;
      let healthCheckInterval = null;

      newSocket.on('connect', () => {
        console.log('✅ Socket connected', newSocket.id, userId ? '(authenticated)' : '(guest)');
        
        // Clear any reconnect timeout
        if (reconnectTimeout) {
          clearTimeout(reconnectTimeout);
          reconnectTimeout = null;
        }

        // Join user room if userId exists
        if (userId || guestUserId) {
          newSocket.emit('user-connected', userId || guestUserId);
        }

        // Health check - ping every 30 seconds to keep connection alive
        healthCheckInterval = setInterval(() => {
          if (newSocket.connected) {
            newSocket.emit('ping', Date.now());
          } else {
            console.warn('Socket not connected during health check, attempting reconnect...');
            newSocket.connect();
          }
        }, 30000); // Every 30 seconds
      });

      newSocket.on('disconnect', (reason) => {
        console.log('❌ Socket disconnected:', reason);
        
        // Clear health check
        if (healthCheckInterval) {
          clearInterval(healthCheckInterval);
          healthCheckInterval = null;
        }

        // If disconnect was not intentional, try to reconnect
        if (reason === 'io server disconnect' || reason === 'transport close' || reason === 'transport error') {
          console.log('🔄 Attempting to reconnect...');
          // Socket.IO will auto-reconnect, but we can force it
          reconnectTimeout = setTimeout(() => {
            if (!newSocket.connected) {
              console.log('🔄 Forcing reconnection...');
              newSocket.connect();
            }
          }, 2000);
        }
      });

      newSocket.on('reconnect', (attemptNumber) => {
        console.log('✅ Socket reconnected after', attemptNumber, 'attempts');
        
        // Re-authenticate and join rooms after reconnect
        if (userId || guestUserId) {
          newSocket.emit('user-connected', userId || guestUserId);
        }
      });

      newSocket.on('reconnect_attempt', (attemptNumber) => {
        console.log('🔄 Reconnection attempt:', attemptNumber);
      });

      newSocket.on('reconnect_error', (error) => {
        console.error('❌ Reconnection error:', error);
      });

      newSocket.on('reconnect_failed', () => {
        console.error('❌ Reconnection failed - will keep trying');
        // Socket.IO will keep trying due to reconnectionAttempts: Infinity
      });

      newSocket.on('connect_error', (error) => {
        console.error('❌ Socket connection error:', error.message);
        // Don't give up - keep trying to connect
      });

      newSocket.on('error', (error) => {
        console.error('❌ Socket error:', error);
      });

      // Handle ping/pong for connection health
      newSocket.on('pong', (timestamp) => {
        const latency = Date.now() - timestamp;
        console.log('🏓 Socket pong received, latency:', latency, 'ms');
      });

      setSocket(newSocket);

      return () => {
        // Cleanup
        if (healthCheckInterval) {
          clearInterval(healthCheckInterval);
        }
        if (reconnectTimeout) {
          clearTimeout(reconnectTimeout);
        }
        if (newSocket && newSocket.connected) {
          newSocket.disconnect();
        }
        newSocket.close();
      };
    } else {
      // No user or guest - disconnect if socket exists
      if (socket) {
        console.log('[SocketContext] No user or guest - disconnecting socket');
        socket.disconnect();
        socket.close();
        setSocket(null);
      }
    }
  }, [user?._id, user?.id, tempUserId]);

  return (
    <SocketContext.Provider value={{ socket }}>
      {children}
    </SocketContext.Provider>
  );
};




import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from '../utils/axiosConfig';
import { initSodium, generateIdentityKeyPair, generateSigningKeyPair, generateSignedPreKey, generateOneTimePreKeys, keyToBase64 } from '../utils/crypto';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    // During hot-reload or provider setup, return a safe default instead of throwing
    // This prevents crashes during development
    if (process.env.NODE_ENV === 'development') {
      console.warn('useAuth called outside AuthProvider - returning default values');
      return {
        user: null,
        loading: true,
        login: async () => ({ success: false, error: 'Not authenticated' }),
        register: async () => ({ success: false, error: 'Not authenticated' }),
        logout: () => {},
        deviceId: null,
        deviceKeys: null
      };
    }
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deviceId, setDeviceId] = useState(null);
  const [deviceKeys, setDeviceKeys] = useState(null);

  // Initialize device on mount
  useEffect(() => {
    const initializeDevice = async () => {
      try {
        await initSodium();
        
        // Get or create device ID
        let storedDeviceId = localStorage.getItem('deviceId');
        if (!storedDeviceId) {
          storedDeviceId = `${Date.now()}-${Math.random().toString(36).substring(7)}`;
          localStorage.setItem('deviceId', storedDeviceId);
        }
        setDeviceId(storedDeviceId);

        // Always generate fresh keys (keyPair objects can't be serialized/deserialized)
        // The stored version is just for reference, not for loading
        // Generate new device keys
        const identityKeyPair = await generateIdentityKeyPair();
        const signingKeyPair = await generateSigningKeyPair();
        const signedPreKey = await generateSignedPreKey(signingKeyPair);
        const oneTimePreKeys = await generateOneTimePreKeys(10);

        const keys = {
          identityKeyPair,
          signingKeyPair,
          signedPreKey,
          oneTimePreKeys
        };

        // Store serialized version for reference (backup only)
        localStorage.setItem(`deviceKeys:${storedDeviceId}`, JSON.stringify({
          identityPublicKey: keyToBase64(identityKeyPair.publicKey),
          identityPrivateKey: keyToBase64(identityKeyPair.privateKey),
          signingPublicKey: keyToBase64(signingKeyPair.publicKey),
          signingPrivateKey: keyToBase64(signingKeyPair.privateKey),
          signedPreKeyPublic: keyToBase64(signedPreKey.keyPair.publicKey),
          signedPreKeyPrivate: keyToBase64(signedPreKey.keyPair.privateKey),
          signedPreKeySignature: signedPreKey.signature,
          oneTimePreKeys: oneTimePreKeys.map(otpk => ({
            keyId: otpk.keyId,
            publicKey: keyToBase64(otpk.keyPair.publicKey),
            privateKey: keyToBase64(otpk.keyPair.privateKey)
          }))
        }));

        setDeviceKeys(keys);

        // Device registration helper - will be called after login/register
        window.registerDevice = async () => {
          if (keys && keys.signedPreKey && keys.signedPreKey.keyPair && keys.signedPreKey.keyPair.publicKey && storedDeviceId) {
            try {
              await axios.post('/api/devices/register', {
                deviceId: storedDeviceId,
                deviceName: navigator.userAgent,
                deviceType: /Mobile|Android|iPhone|iPad/.test(navigator.userAgent) ? 'mobile' : 'browser',
                signedPreKeyPublic: keyToBase64(keys.signedPreKey.keyPair.publicKey),
                signedPreKeySignature: keys.signedPreKey.signature,
                oneTimePreKeys: (keys.oneTimePreKeys || []).map(otpk => keyToBase64(otpk.keyPair.publicKey))
              });
              console.log('Device registered successfully');
            } catch (error) {
              console.warn('Device registration failed (non-critical):', error.message);
            }
          }
        };

        // Check for stored auth token
        const token = localStorage.getItem('token');
        if (token && token.trim()) {
          const cleanToken = token.trim();
          
          // Validate token format before using it
          if (!cleanToken.includes('.') || cleanToken.split('.').length !== 3) {
            console.warn('[AuthContext] Invalid token format detected, clearing...');
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            delete axios.defaults.headers.common['Authorization'];
            setLoading(false);
            return;
          }
          
          axios.defaults.headers.common['Authorization'] = `Bearer ${cleanToken}`;
          
          // Check if user data is already in localStorage (faster, avoids unnecessary API call)
          const storedUser = localStorage.getItem('user');
          if (storedUser) {
            try {
              const userData = JSON.parse(storedUser);
              if (userData && userData.id) {
                setUser(userData);
                // Verify token in background without blocking
                axios.get('/api/users/me').then(response => {
                  const userData = response.data.user;
                  if (userData && userData.id) {
                    setUser(userData);
                    localStorage.setItem('user', JSON.stringify(userData));
                  }
                }).catch(error => {
                  // Only clear if it's a real auth error
                  if (error.response?.status === 401 || error.response?.status === 403) {
                    console.warn('Token validation failed, clearing auth data');
                    localStorage.removeItem('token');
                    localStorage.removeItem('user');
                    delete axios.defaults.headers.common['Authorization'];
                    setUser(null);
                  }
                });
                return; // Exit early, use cached user
              }
            } catch (e) {
              // Invalid stored user, continue to fetch from API
            }
          }
          
          // No cached user, fetch from API
          try {
            const response = await axios.get('/api/users/me');
            const userData = response.data.user;
            if (userData && userData.id) {
              setUser(userData);
              localStorage.setItem('user', JSON.stringify(userData));
            } else {
              // Invalid user data, clear token
              localStorage.removeItem('token');
              localStorage.removeItem('user');
              delete axios.defaults.headers.common['Authorization'];
            }
          } catch (error) {
            // Only clear token on auth errors, not network errors
            if (error.response?.status === 401 || error.response?.status === 403) {
              console.warn('Token validation failed, clearing auth data');
              localStorage.removeItem('token');
              localStorage.removeItem('user');
              delete axios.defaults.headers.common['Authorization'];
            }
            // Don't throw, allow app to continue (might be network issue)
          }
        } else {
          // No valid token
          delete axios.defaults.headers.common['Authorization'];
        }
      } catch (error) {
        console.error('Device initialization error:', error);
      } finally {
        setLoading(false);
      }
    };

    initializeDevice();
  }, []);

  const login = async (email, password) => {
    try {
      if (!email || !password) {
        return {
          success: false,
          error: 'Email and password are required'
        };
      }

      const response = await axios.post('/api/auth/login', { email, password });
      
      if (!response.data || !response.data.token || !response.data.user) {
        return {
          success: false,
          error: 'Invalid response from server'
        };
      }

      const { token, user } = response.data;
      
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      setUser(user);

      // Register device if keys exist and are in correct format (non-blocking, don't fail login if this fails)
      // Wait a bit for keys to be set in state, then try to register
      setTimeout(() => {
        if (deviceKeys && deviceId && deviceKeys.signedPreKey && deviceKeys.signedPreKey.keyPair && deviceKeys.signedPreKey.keyPair.publicKey) {
          // Don't await, do it in background
          axios.post('/api/devices/register', {
            deviceId,
            deviceName: navigator.userAgent,
            deviceType: /Mobile|Android|iPhone|iPad/.test(navigator.userAgent) ? 'mobile' : 'browser',
            signedPreKeyPublic: keyToBase64(deviceKeys.signedPreKey.keyPair.publicKey),
            signedPreKeySignature: deviceKeys.signedPreKey.signature,
            oneTimePreKeys: (deviceKeys.oneTimePreKeys || []).map(otpk => keyToBase64(otpk.keyPair.publicKey))
          }).catch(error => {
            // Silently fail device registration - don't break login flow
            console.warn('Device registration failed (non-critical):', error.message);
          });
        } else if (window.registerDevice) {
          // Try using the helper function
          window.registerDevice().catch(() => {});
        }
      }, 500);

      return { success: true };
    } catch (error) {
      console.error('Login error:', error);
      const errorMsg = error.response?.data?.error || error.response?.data?.details || error.message || 'Login failed';
      return {
        success: false,
        error: errorMsg
      };
    }
  };

  const register = async (email, password, displayName) => {
    try {
      if (!email || !password) {
        return {
          success: false,
          error: 'Email and password are required'
        };
      }

      if (password.length < 8) {
        return {
          success: false,
          error: 'Password must be at least 8 characters'
        };
      }

      const response = await axios.post('/api/auth/register', {
        email,
        password,
        displayName
      });
      
      if (!response.data || !response.data.token || !response.data.user) {
        return {
          success: false,
          error: 'Invalid response from server'
        };
      }

      const { token, user } = response.data;
      
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      setUser(user);

      // Register device if keys exist and are in correct format (non-blocking, don't fail registration if this fails)
      // Wait a bit for keys to be set in state, then try to register
      setTimeout(() => {
        if (deviceKeys && deviceId && deviceKeys.signedPreKey && deviceKeys.signedPreKey.keyPair && deviceKeys.signedPreKey.keyPair.publicKey) {
          // Don't await, do it in background
          axios.post('/api/devices/register', {
            deviceId,
            deviceName: navigator.userAgent,
            deviceType: /Mobile|Android|iPhone|iPad/.test(navigator.userAgent) ? 'mobile' : 'browser',
            signedPreKeyPublic: keyToBase64(deviceKeys.signedPreKey.keyPair.publicKey),
            signedPreKeySignature: deviceKeys.signedPreKey.signature,
            oneTimePreKeys: (deviceKeys.oneTimePreKeys || []).map(otpk => keyToBase64(otpk.keyPair.publicKey))
          }).catch(error => {
            // Silently fail device registration - don't break registration flow
            console.warn('Device registration failed (non-critical):', error.message);
          });
        } else if (window.registerDevice) {
          // Try using the helper function
          window.registerDevice().catch(() => {});
        }
      }, 500);

      return { success: true };
    } catch (error) {
      console.error('Registration error:', error);
      const errorMsg = error.response?.data?.error || error.response?.data?.details || error.message || 'Registration failed';
      return {
        success: false,
        error: errorMsg
      };
    }
  };

  const logout = () => {
    // Clear all auth data
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('tempUserId');
    localStorage.removeItem('tempUserName');
    delete axios.defaults.headers.common['Authorization'];
    setUser(null);
    
    // Clear device ID and keys for fresh login
    localStorage.removeItem('deviceId');
    
    // Redirect to login after clearing data
    setTimeout(() => {
      window.location.href = '/login';
    }, 100);
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      login,
      register,
      logout,
      deviceId,
      deviceKeys
    }}>
      {children}
    </AuthContext.Provider>
  );
};




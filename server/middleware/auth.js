import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.header('Authorization');
    const token = authHeader?.replace('Bearer ', '').trim();
    
    if (!token) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const secret = process.env.JWT_SECRET || 'default-secret-change-in-production';
    if (!process.env.JWT_SECRET) {
      console.warn('⚠️  WARNING: JWT_SECRET not set, using default secret');
    }

    let decoded;
    try {
      // Validate token format before verifying
      if (typeof token !== 'string' || token.length < 10) {
        console.error(`[AUTH] Invalid token format: token is too short or not a string`);
        return res.status(401).json({ error: 'Invalid token format' });
      }
      
      // Check if token has valid JWT structure (3 parts separated by dots)
      const parts = token.split('.');
      if (parts.length !== 3) {
        console.error(`[AUTH] Invalid token format: token does not have 3 parts (has ${parts.length})`);
        return res.status(401).json({ error: 'Invalid token format. Please log in again.' });
      }
      
      decoded = jwt.verify(token, secret);
    } catch (jwtError) {
      console.error(`[AUTH] JWT verification error:`, jwtError.name, jwtError.message);
      if (jwtError.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Token expired. Please log in again.' });
      } else if (jwtError.name === 'JsonWebTokenError') {
        return res.status(401).json({ error: 'Invalid token format. Please log in again.' });
      }
      throw jwtError;
    }

    const user = await User.findById(decoded.userId).select('-password');
    
    if (!user) {
      console.error(`[AUTH] User ${decoded.userId} not found in database`);
      return res.status(401).json({ error: 'User not found' });
    }

    req.user = user;
    req.userId = decoded.userId.toString(); // Ensure it's a string
    console.log(`[AUTH] Authenticated user: ${decoded.userId} (${user.accountCode || user.email})`);
    next();
  } catch (error) {
    console.error('Auth middleware error:', error.message);
    res.status(401).json({ error: 'Authentication failed' });
  }
};

export const optionalAuth = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (token) {
      const secret = process.env.JWT_SECRET || 'default-secret-change-in-production';
      const decoded = jwt.verify(token, secret);
      const user = await User.findById(decoded.userId).select('-password');
      if (user) {
        req.user = user;
        req.userId = decoded.userId.toString();
      }
    }
    next();
  } catch (error) {
    next();
  }
};

// Guest auth for temporary chats - allows guest users or authenticated users
export const guestAuth = async (req, res, next) => {
  try {
    const authHeader = req.header('Authorization');
    const token = authHeader?.replace('Bearer ', '').trim();
    const guestUserId = req.body?.userId || req.query?.userId; // Allow guest user ID in body/query
    
    if (token) {
      try {
        const secret = process.env.JWT_SECRET || 'default-secret-change-in-production';
        const decoded = jwt.verify(token, secret);
        const user = await User.findById(decoded.userId).select('-password');
        if (user) {
          req.user = user;
          req.userId = decoded.userId.toString();
          req.isGuest = false;
          return next();
        }
      } catch (jwtError) {
        // Invalid token - continue to check guest
      }
    }
    
    // If no valid token, check for guest user
    if (guestUserId) {
      const guestUser = await User.findById(guestUserId).select('-password');
      if (guestUser && guestUser.isGuest) {
        req.user = guestUser;
        req.userId = guestUserId.toString();
        req.isGuest = true;
        return next();
      }
    }
    
    // If no auth and no guest, still allow but mark as anonymous
    req.isGuest = true;
    req.userId = null;
    next();
  } catch (error) {
    console.error('Guest auth error:', error);
    next();
  }
};



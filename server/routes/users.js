import express from 'express';
import { body, validationResult } from 'express-validator';
import User from '../models/User.js';
import FriendRequest from '../models/FriendRequest.js';
import { authenticate } from '../middleware/auth.js';
import { io } from '../socket/socketHandler.js';

const router = express.Router();

// Helper function to populate friends list from simple friends array
async function populateFriendsList(friendUserIds) {
  if (!friendUserIds || friendUserIds.length === 0) {
    console.log('[populateFriendsList] No friend IDs provided');
    return [];
  }
  
  console.log('[populateFriendsList] Populating', friendUserIds.length, 'friends');
  
  // Convert all IDs to strings for consistent comparison
  const friendIdStrings = friendUserIds.map(id => id.toString?.() || id.toString());
  console.log('[populateFriendsList] Friend ID strings:', friendIdStrings);
  
  // Populate friends
  const populatedUsers = await User.find({ _id: { $in: friendUserIds } })
    .select('_id accountCode displayName avatar status isOnline lastSeen');
  
  console.log('[populateFriendsList] Found', populatedUsers.length, 'populated users');
  
  // Build friends array with populated data, matching IDs
  const friendsMap = new Map();
  populatedUsers.forEach(user => {
    friendsMap.set(user._id.toString(), user);
  });
  
  // Build friends array maintaining order from friendUserIds
  const friends = friendIdStrings
    .map(idStr => {
      const user = friendsMap.get(idStr);
      if (!user) {
        console.warn(`[populateFriendsList] User ${idStr} not found in database`);
        return null;
      }
      return { user: user };
    })
    .filter(f => f !== null);
  
  console.log('[populateFriendsList] Returning', friends.length, 'valid friends');
  
  return friends;
}

// @route   GET /api/users/me
// @desc    Get current user profile
// @access  Private
router.get('/me', authenticate, async (req, res) => {
  try {
    let user;
    try {
      user = await User.findById(req.userId)
        .populate('devices')
        .select('-password');
    } catch (dbError) {
      // If MongoDB error (e.g., not connected), try without populate
      user = await User.findById(req.userId)
        .select('-password');
    }
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    res.json({ user });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ 
      error: 'Server error',
      message: error.message,
      ...(process.env.NODE_ENV === 'development' && { stack: error.stack })
    });
  }
});

// @route   PUT /api/users/me
// @desc    Update user profile
// @access  Private
router.put('/me', authenticate, [
  body('displayName').optional().trim().isLength({ min: 1, max: 50 }),
  body('status').optional().trim().isLength({ max: 100 }),
  body('avatar').optional().custom((value) => {
    // Allow both absolute URLs and relative paths
    if (typeof value !== 'string') return false;
    return value.startsWith('http') || value.startsWith('/');
  }).withMessage('Avatar must be a valid URL or path'),
  body('friendCode').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { displayName, status, avatar, settings, friendCode } = req.body;
    const user = await User.findById(req.userId);

    if (displayName !== undefined) user.displayName = displayName;
    if (status !== undefined) user.status = status;
    if (friendCode !== undefined) user.friendCode = friendCode;
    if (avatar !== undefined) user.avatar = avatar;
    if (settings) user.settings = { ...user.settings, ...settings };

    await user.save();

    res.json({ user });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   GET /api/users/search
// @desc    Search users by code or email
// @access  Private
router.get('/search', authenticate, async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.trim().length < 1) {
      return res.status(400).json({ error: 'Search query required' });
    }

    // Remove @ if present and trim - keep original case for better matching
    const searchTerm = q.replace(/^@/, '').trim();
    
    if (!searchTerm || searchTerm.length < 1) {
      return res.status(400).json({ error: 'Search query required' });
    }

    let users = [];
    
    // Escape special regex characters
    const escapedTerm = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    
    // Try exact match first (case-insensitive) - most important
    const exactMatch = await User.findOne({
      accountCode: { $regex: `^${escapedTerm}$`, $options: 'i' },
      _id: { $ne: req.userId }
    }).select('_id accountCode displayName avatar status email');

    if (exactMatch) {
      users.push(exactMatch);
    }

    // Then search for partial matches (starts with or contains, case-insensitive)
    const query = {
      $or: [
        { accountCode: { $regex: `^${escapedTerm}`, $options: 'i' } }, // Starts with (case-insensitive)
        { accountCode: { $regex: escapedTerm, $options: 'i' } }, // Contains (case-insensitive)  
        { email: { $regex: escapedTerm, $options: 'i' } },
        { displayName: { $regex: escapedTerm, $options: 'i' } }
      ],
      _id: { $ne: req.userId }
    };

    // If we already have exact match, exclude it from this query
    if (exactMatch) {
      query._id.$ne = exactMatch._id;
    }

    const partialMatches = await User.find(query)
      .select('_id accountCode displayName avatar status email')
      .limit(20);

    // Combine results: exact match first, then partial matches, avoiding duplicates
    const combinedUsers = [...users];
    for (const user of partialMatches) {
      if (!combinedUsers.find(u => u._id.toString() === user._id.toString())) {
        combinedUsers.push(user);
      }
    }

    // Limit to 20 total
    users = combinedUsers.slice(0, 20);

    res.json({ users });
  } catch (error) {
    console.error('Search users error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/users/friends/request
// @desc    Send friend request
// @access  Private
router.post('/friends/request', authenticate, [
  body('userId').isMongoId().withMessage('userId must be a valid MongoDB ObjectId')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: 'Validation failed', details: errors.array() });
    }

    const { userId } = req.body;
    
    if (!userId || userId === req.userId) {
      return res.status(400).json({ error: 'Invalid userId' });
    }

    const currentUser = await User.findById(req.userId);
    const targetUser = await User.findById(userId);

    if (!currentUser || !targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if blocked
    if ((currentUser.blockedUsers && currentUser.blockedUsers.includes(userId)) || 
        (targetUser.blockedUsers && targetUser.blockedUsers.includes(req.userId))) {
      return res.status(403).json({ error: 'Cannot add friend' });
    }

    // Check if already friends - properly compare ObjectIds
    const isAlreadyFriend = currentUser.friends?.some(f => {
      const friendIdStr = f.toString?.() || f.toString();
      const targetIdStr = userId.toString?.() || userId.toString();
      return friendIdStr === targetIdStr;
    });
    
    if (isAlreadyFriend) {
      console.log(`[FRIEND REQUEST] Users are already friends`);
      // Check if friend request exists but is accepted
      const acceptedRequest = await FriendRequest.findOne({
        $or: [
          { from: req.userId, to: userId, status: 'accepted' },
          { from: userId, to: req.userId, status: 'accepted' }
        ]
      });
      
      if (acceptedRequest) {
        return res.status(400).json({ error: 'Already friends' });
      } else {
        // Friends are in array but no request record - this shouldn't happen, but allow it
        console.warn(`[FRIEND REQUEST] Users are in each other's friends array but no request record found`);
        return res.status(400).json({ error: 'Already friends' });
      }
    }

    // Check if request already exists
    const existingRequest = await FriendRequest.findOne({
      $or: [
        { from: req.userId, to: userId, status: 'pending' },
        { from: userId, to: req.userId, status: 'pending' }
      ]
    });

    if (existingRequest) {
      return res.status(400).json({ error: 'Friend request already exists' });
    }

    // Create friend request
    const friendRequest = new FriendRequest({
      from: req.userId,
      to: userId,
      status: 'pending'
    });

    await friendRequest.save();

    // Populate sender info for notification
    await friendRequest.populate('from', 'accountCode displayName avatar');

    // Emit real-time notification to receiver via Socket.io
    if (io) {
      io.to(`user:${userId}`).emit('friend_request_received', {
        requestId: friendRequest._id,
        from: {
          _id: currentUser._id,
          accountCode: currentUser.accountCode,
          displayName: currentUser.displayName,
          avatar: currentUser.avatar
        },
        createdAt: friendRequest.createdAt
      });
    }

    res.json({ message: 'Friend request sent' });
  } catch (error) {
    console.error('Friend request error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/users/friends/accept
// @desc    Accept friend request
// @access  Private
router.post('/friends/accept', authenticate, [
  body('userId').isMongoId()
], async (req, res) => {
  try {
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    // Find the friend request (where current user is the receiver)
    const friendRequest = await FriendRequest.findOne({
      from: userId,
      to: req.userId,
      status: 'pending'
    });

    if (!friendRequest) {
      return res.status(404).json({ error: 'Friend request not found' });
    }

    // Update request status to accepted
    friendRequest.status = 'accepted';
    await friendRequest.save();

    // Add each user to the other's friends array using $addToSet (prevents duplicates)
    console.log(`[ACCEPT] Adding ${userId} to ${req.userId}'s friends array`);
    const updateResult1 = await User.findByIdAndUpdate(
      req.userId,
      { $addToSet: { friends: userId } },
      { new: true }
    );
    console.log(`[ACCEPT] User 1 updated, friends count: ${updateResult1?.friends?.length || 0}`);

    console.log(`[ACCEPT] Adding ${req.userId} to ${userId}'s friends array`);
    const updateResult2 = await User.findByIdAndUpdate(
      userId,
      { $addToSet: { friends: req.userId } },
      { new: true }
    );
    console.log(`[ACCEPT] User 2 updated, friends count: ${updateResult2?.friends?.length || 0}`);

    // Verify the updates worked
    const verifyUser1 = await User.findById(req.userId).lean();
    const verifyUser2 = await User.findById(userId).lean();
    
    const user1HasFriend = verifyUser1.friends?.some(f => 
      (f.toString?.() || f.toString()) === (userId.toString?.() || userId.toString())
    );
    const user2HasFriend = verifyUser2.friends?.some(f => 
      (f.toString?.() || f.toString()) === (req.userId.toString?.() || req.userId.toString())
    );
    
    console.log(`[ACCEPT] Verification - User 1 has friend: ${user1HasFriend}, User 2 has friend: ${user2HasFriend}`);

    if (!user1HasFriend || !user2HasFriend) {
      console.error(`[ACCEPT] ERROR: Friends not properly added! Retrying...`);
      // Retry with explicit save
      const retryUser1 = await User.findById(req.userId);
      if (retryUser1) {
        if (!retryUser1.friends) retryUser1.friends = [];
        if (!retryUser1.friends.includes(userId)) {
          retryUser1.friends.push(userId);
          await retryUser1.save();
        }
      }
      const retryUser2 = await User.findById(userId);
      if (retryUser2) {
        if (!retryUser2.friends) retryUser2.friends = [];
        if (!retryUser2.friends.includes(req.userId)) {
          retryUser2.friends.push(req.userId);
          await retryUser2.save();
        }
      }
    }

    // Get updated friends list for current user
    const updatedUser = await User.findById(req.userId).lean();
    const friends = await populateFriendsList(updatedUser.friends || []);
    
    console.log(`[ACCEPT] Final friends list length: ${friends.length}`);

    // Populate accepted friend info for notification
    const acceptedFriend = await User.findById(userId).select('accountCode displayName avatar');

    // Emit real-time updates to both users via Socket.io
    if (io) {
      // Notify the sender that their request was accepted
      io.to(`user:${userId}`).emit('friend_request_accepted', {
        from: {
          _id: updatedUser._id,
          accountCode: updatedUser.accountCode,
          displayName: updatedUser.displayName,
          avatar: updatedUser.avatar
        },
        friends: friends
      });

      // Notify current user (accepter) that friend was added
      io.to(`user:${req.userId}`).emit('friend_added', {
        friend: {
          _id: acceptedFriend._id,
          accountCode: acceptedFriend.accountCode,
          displayName: acceptedFriend.displayName,
          avatar: acceptedFriend.avatar
        },
        friends: friends
      });

      // Also emit general friends_updated event
      io.to(`user:${req.userId}`).emit('friends_updated');
      io.to(`user:${userId}`).emit('friends_updated');
    }

    res.json({ 
      message: 'Friend request accepted',
      friends: friends
    });
  } catch (error) {
    console.error('Accept friend error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/users/friends/block
// @desc    Block user
// @access  Private
router.post('/friends/block', authenticate, [
  body('userId').isMongoId()
], async (req, res) => {
  try {
    const { userId } = req.body;
    
    // Remove from friends array (simple ObjectId array)
    await User.findByIdAndUpdate(
      req.userId,
      {
        $addToSet: { blockedUsers: userId },
        $pull: { friends: userId }
      }
    );

    res.json({ message: 'User blocked' });
  } catch (error) {
    console.error('Block user error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   GET /api/users/friends
// @desc    Get friends list
// @access  Private
// IMPORTANT: This route must come BEFORE /:code to prevent "friends" from being treated as a code parameter
router.get('/friends', authenticate, async (req, res) => {
  try {
    console.log(`[GET /friends] Request from userId: ${req.userId}`);
    
    // First try with lean for performance, but if that fails, try without lean
    let user = await User.findById(req.userId).lean();

    if (!user) {
      console.error(`[GET /friends] User ${req.userId} not found with lean()`);
      // Try without lean
      user = await User.findById(req.userId);
      if (!user) {
        console.error(`[GET /friends] User ${req.userId} not found`);
        return res.status(404).json({ error: 'User not found' });
      }
    }

    console.log(`[GET /friends] User found, friends array length: ${user.friends?.length || 0}`);
    console.log(`[GET /friends] Friends array (raw):`, JSON.stringify(user.friends));

    // Convert friends array to strings for logging
    if (user.friends && user.friends.length > 0) {
      const friendIdsStr = user.friends.map(f => f.toString?.() || f.toString());
      console.log(`[GET /friends] Friend IDs (as strings):`, friendIdsStr);
    }

    if (!user.friends || user.friends.length === 0) {
      console.log(`[GET /friends] No friends found, returning empty array`);
      return res.json({ friends: [] });
    }

    // Ensure friends array is an array of ObjectIds (not objects)
    const friendIds = user.friends.map(f => {
      // If it's already an ObjectId, use it; otherwise convert
      return typeof f === 'object' && f._id ? f._id : f;
    });

    console.log(`[GET /friends] Processing ${friendIds.length} friend IDs`);

    // Populate friends array (simple ObjectId array)
    const friends = await populateFriendsList(friendIds);
    
    console.log(`[GET /friends] Populated ${friends.length} friends`);
    
    // Validate response
    const validFriends = friends.filter(f => f && f.user && (f.user._id || f.user.id));
    console.log(`[GET /friends] Valid friends: ${validFriends.length}`);
    
    // Log a sample friend structure
    if (validFriends.length > 0) {
      console.log(`[GET /friends] Sample friend structure:`, JSON.stringify(validFriends[0], null, 2));
    }
    
    res.json({ friends: validFriends });
  } catch (error) {
    console.error('[GET /friends] Error:', error);
    console.error('[GET /friends] Stack:', error.stack);
    res.status(500).json({ error: 'Server error', details: error.message });
  }
});

// @route   GET /api/users/friends/requests
// @desc    Get pending friend requests (received)
// @access  Private
router.get('/friends/requests', authenticate, async (req, res) => {
  try {
    console.log(`[GET /friends/requests] Request from userId: ${req.userId}`);
    
    // Get all pending requests where current user is the receiver (to field)
    const friendRequests = await FriendRequest.find({
      to: req.userId,
      status: 'pending'
    }).populate('from', 'accountCode displayName avatar status isOnline lastSeen');

    console.log(`[GET /friends/requests] Found ${friendRequests.length} pending requests`);

    const requests = friendRequests
      .filter(req => req.from && req.from._id) // Filter out invalid requests
      .map(req => ({
        userId: req.from._id,
        user: req.from,
        addedAt: req.createdAt
      }));
    
    console.log(`[GET /friends/requests] Returning ${requests.length} valid requests`);
    
    res.json({ requests });
  } catch (error) {
    console.error('[GET /friends/requests] Error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   DELETE /api/users/friends/:userId
// @desc    Remove friend or decline request
// @access  Private
router.delete('/friends/:userId', authenticate, async (req, res) => {
  try {
    const { userId } = req.params;

    // Remove from both users' friends arrays
    await User.findByIdAndUpdate(
      req.userId,
      { $pull: { friends: userId } }
    );

    await User.findByIdAndUpdate(
      userId,
      { $pull: { friends: req.userId } }
    );

    // Update or delete friend request
    await FriendRequest.updateMany(
      {
        $or: [
          { from: req.userId, to: userId },
          { from: userId, to: req.userId }
        ]
      },
      { status: 'rejected' }
    );

    res.json({ message: 'Friend removed' });
  } catch (error) {
    console.error('Remove friend error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   GET /api/users/:code
// @desc    Get user by account code
// @access  Private
// IMPORTANT: This route MUST come AFTER /friends, /friends/requests, etc. to prevent "friends" from being treated as a code
router.get('/:code', authenticate, async (req, res) => {
  try {
    // Double-check: prevent reserved routes from being matched as codes
    const reservedRoutes = ['friends', 'me', 'search', 'request', 'accept', 'block', 'requests'];
    if (reservedRoutes.includes(req.params.code.toLowerCase())) {
      console.warn(`[GET /:code] Reserved route "${req.params.code}" matched - should not happen if routes are ordered correctly`);
      return res.status(404).json({ error: 'Route not found' });
    }

    const user = await User.findOne({ accountCode: req.params.code.toUpperCase() })
      .select('accountCode displayName avatar status');
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if blocked
    const currentUser = await User.findById(req.userId);
    if (!currentUser) {
      return res.status(404).json({ error: 'Current user not found' });
    }
    if (currentUser.blockedUsers && currentUser.blockedUsers.includes(user._id)) {
      return res.status(403).json({ error: 'User blocked' });
    }
    
    res.json({ user });
  } catch (error) {
    console.error('Get user by code error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;








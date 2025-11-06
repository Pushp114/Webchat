import express from 'express';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

// @route   GET /api/debug/friends
// @desc    Debug endpoint to check friends data for current user
// @access  Private
router.get('/friends', authenticate, async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const friendsData = user.friends.map(f => ({
      user: f.user?.toString(),
      status: f.status,
      sentBy: f.sentBy?.toString(),
      addedAt: f.addedAt
    }));

    const acceptedFriends = user.friends.filter(f => f.status === 'accepted');
    
    res.json({
      userId: req.userId,
      totalFriends: user.friends.length,
      acceptedFriends: acceptedFriends.length,
      friends: friendsData,
      raw: user.friends
    });
  } catch (error) {
    console.error('Debug friends error:', error);
    res.status(500).json({ error: 'Server error', details: error.message });
  }
});

// @route   GET /api/debug/friends/:userId
// @desc    Debug endpoint to check friends data for specific user
// @access  Private
router.get('/friends/:userId', authenticate, async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const friendsData = user.friends.map(f => ({
      user: f.user?.toString(),
      status: f.status,
      sentBy: f.sentBy?.toString(),
      addedAt: f.addedAt
    }));

    const acceptedFriends = user.friends.filter(f => f.status === 'accepted');
    
    res.json({
      totalFriends: user.friends.length,
      acceptedFriends: acceptedFriends.length,
      friends: friendsData,
      raw: user.friends
    });
  } catch (error) {
    console.error('Debug friends error:', error);
    res.status(500).json({ error: 'Server error', details: error.message });
  }
});

export default router;


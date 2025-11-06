import express from 'express';
import { body, validationResult } from 'express-validator';
import mongoose from 'mongoose';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import User from '../models/User.js';
import { authenticate, optionalAuth, guestAuth } from '../middleware/auth.js';
import crypto from 'crypto';
import { io } from '../socket/socketHandler.js';
import jwt from 'jsonwebtoken';

const router = express.Router();

// @route   GET /api/conversations
// @desc    Get user's conversations (supports guest users for temporary chats)
// @access  Private/Guest
router.get('/', guestAuth, async (req, res) => {
  try {
    // For guest users, allow userId in query parameter
    const userId = req.userId || req.query.userId;
    if (!userId) {
      return res.status(401).json({ error: 'User ID required' });
    }

    const conversations = await Conversation.find({
      'participants.user': userId
    })
    .populate({
      path: 'participants.user',
      select: 'accountCode displayName name avatar status isOnline lastSeen email isGuest',
      model: 'User'
    })
    .populate({
      path: 'lastMessage.messageId',
      select: 'ciphertext messageType createdAt',
      model: 'Message'
    })
    .sort({ updatedAt: -1 });

    // Generate preview for conversations if missing
    for (const conv of conversations) {
      if (conv.lastMessage?.messageId && (!conv.lastMessage.preview || conv.lastMessage.preview === '')) {
        const message = conv.lastMessage.messageId;
        if (message.messageType === 'image') {
          conv.lastMessage.preview = '🖼️ Image';
        } else if (message.messageType === 'video') {
          conv.lastMessage.preview = '🎥 Video';
        } else if (message.messageType === 'audio' || message.messageType === 'voice_note') {
          conv.lastMessage.preview = '🎵 Audio';
        } else if (message.messageType === 'file') {
          conv.lastMessage.preview = '📎 File';
        } else if (message.messageType === 'location') {
          conv.lastMessage.preview = '📍 Location';
        } else if (message.messageType === 'contact') {
          conv.lastMessage.preview = '👤 Contact';
        } else if (message.messageType === 'sticker') {
          conv.lastMessage.preview = '😀 Sticker';
        } else if (message.ciphertext) {
          try {
            const plaintext = Buffer.from(message.ciphertext, 'base64').toString('utf-8');
            conv.lastMessage.preview = plaintext.substring(0, 50);
            if (plaintext.length > 50) conv.lastMessage.preview += '...';
          } catch (e) {
            conv.lastMessage.preview = 'Message';
          }
        } else {
          conv.lastMessage.preview = 'Message';
        }
      }
    }

    // Sort: pinned first, then by updatedAt
    conversations.sort((a, b) => {
      const aPinned = a.participants.find(p => 
        (p.user?._id?.toString() || p.user?.toString()) === userId.toString()
      )?.pinned || false;
      const bPinned = b.participants.find(p => 
        (p.user?._id?.toString() || p.user?.toString()) === userId.toString()
      )?.pinned || false;
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });

    res.json({ conversations });
  } catch (error) {
    console.error('Get conversations error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   GET /api/conversations/:id
// @desc    Get conversation by ID (supports guest users for temporary chats)
// @access  Private/Guest
router.get('/:id', guestAuth, async (req, res) => {
  try {
    // For guest users, allow userId in query parameter
    const userId = req.userId || req.query.userId;
    if (!userId) {
      return res.status(401).json({ error: 'User ID required' });
    }

    const conversation = await Conversation.findOne({
      _id: req.params.id,
      'participants.user': userId
    })
    .populate({
      path: 'participants.user',
      select: 'accountCode displayName name avatar status isOnline lastSeen email isGuest',
      model: 'User'
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    // Verify all participants are populated
    if (conversation.participants && conversation.participants.length > 0) {
      const unpopulated = conversation.participants.filter(p => !p.user || typeof p.user !== 'object' || !p.user._id);
      if (unpopulated.length > 0) {
        console.warn(`[Get conversation] ${unpopulated.length} participants not populated, fixing...`);
        // Manually populate unpopulated participants
        const userIds = unpopulated.map(p => p.user);
        const users = await User.find({ _id: { $in: userIds } })
          .select('accountCode displayName name avatar status isOnline lastSeen email');
        const userMap = new Map(users.map(u => [u._id.toString(), u]));
        unpopulated.forEach(p => {
          const userId = p.user.toString();
          if (userMap.has(userId)) {
            p.user = userMap.get(userId);
          }
        });
      }
    }

    res.json({ conversation });
  } catch (error) {
    console.error('Get conversation error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/conversations
// @desc    Create new conversation
// @access  Private
router.post('/', authenticate, [
  body('type').isIn(['direct', 'group', 'channel', 'temporary']),
  body('participants').optional().isArray()
], async (req, res) => {
  try {
    console.log(`[Create conversation] ===== START =====`);
    console.log(`[Create conversation] Request body:`, JSON.stringify(req.body, null, 2));
    
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.error(`[Create conversation] Validation errors:`, errors.array());
      return res.status(400).json({ errors: errors.array() });
    }

    const { type, participants = [], name, description, expiresAt, qrCodeToken } = req.body;

    console.log(`[Create conversation] Type: ${type}`);
    console.log(`[Create conversation] Participants (raw):`, participants);
    console.log(`[Create conversation] Name: ${name}`);
    console.log(`[Create conversation] Current userId: ${req.userId}`);

    // Validate type
    if (!type || !['direct', 'group', 'channel', 'temporary'].includes(type)) {
      console.error(`[Create conversation] Invalid type: ${type}`);
      return res.status(400).json({ error: 'Invalid conversation type' });
    }

    // Validate participants for group chats
    if ((type === 'group' || type === 'channel') && (!participants || participants.length === 0)) {
      console.error(`[Create conversation] No participants for ${type}`);
      return res.status(400).json({ error: 'At least one participant is required for group/channel' });
    }

    // Extract and validate participant IDs
    let participantIds = [];
    try {
      if (participants && participants.length > 0) {
        participantIds = participants.map(p => {
          // Handle string IDs
          if (typeof p === 'string') {
            const trimmed = p.trim();
            if (!mongoose.Types.ObjectId.isValid(trimmed)) {
              throw new Error(`Invalid ObjectId format: ${trimmed}`);
            }
            return trimmed;
          }
          // Handle objects with _id
          if (p && typeof p === 'object') {
            const id = p._id || p.id || p;
            const idStr = typeof id === 'string' ? id : (id.toString ? id.toString() : String(id));
            if (!mongoose.Types.ObjectId.isValid(idStr)) {
              throw new Error(`Invalid ObjectId in object: ${JSON.stringify(p)}`);
            }
            return idStr;
          }
          throw new Error(`Invalid participant format: ${JSON.stringify(p)}`);
        }).filter(Boolean);
      }
      console.log(`[Create conversation] Extracted participant IDs:`, participantIds);
    } catch (extractError) {
      console.error(`[Create conversation] Error extracting participant IDs:`, extractError);
      return res.status(400).json({ error: `Invalid participant data: ${extractError.message}` });
    }

    // Verify all participants exist (only if we have participants)
    if (participantIds.length > 0) {
      try {
        const validUsers = await User.find({ _id: { $in: participantIds } }).select('_id').lean();
        const validUserIds = validUsers.map(u => u._id.toString());
        const missingUsers = participantIds.filter(id => !validUserIds.includes(id.toString()));
        
        if (missingUsers.length > 0) {
          console.error(`[Create conversation] Missing users:`, missingUsers);
          return res.status(404).json({ error: 'One or more participants not found', missing: missingUsers });
        }
        console.log(`[Create conversation] All ${validUsers.length} participants verified`);
      } catch (verifyError) {
        console.error(`[Create conversation] Error verifying participants:`, verifyError);
        return res.status(500).json({ error: 'Error verifying participants', details: verifyError.message });
      }
    }

    // Build participants array with proper ObjectIds
    let allParticipants = [];
    try {
      // Ensure req.userId is valid
      if (!mongoose.Types.ObjectId.isValid(req.userId)) {
        throw new Error(`Invalid current user ID: ${req.userId}`);
      }
      
      const currentUserObjectId = new mongoose.Types.ObjectId(req.userId);
      allParticipants = [
        { 
          user: currentUserObjectId, 
          role: (type === 'group' || type === 'channel') ? 'owner' : 'member' 
        }
      ];

      // Add other participants
      for (const pId of participantIds) {
        if (!mongoose.Types.ObjectId.isValid(pId)) {
          throw new Error(`Invalid participant ID when building array: ${pId}`);
        }
        allParticipants.push({
          user: new mongoose.Types.ObjectId(pId),
          role: 'member'
        });
      }

      console.log(`[Create conversation] Built ${allParticipants.length} participants`);
      console.log(`[Create conversation] Participants summary:`, allParticipants.map(p => ({
        user: p.user.toString(),
        role: p.role
      })));
    } catch (buildError) {
      console.error(`[Create conversation] Error building participants array:`, buildError);
      return res.status(400).json({ error: `Error building participants: ${buildError.message}` });
    }

    // For direct chats, check if one already exists
    if (type === 'direct' && participantIds.length === 1) {
      try {
        const targetUserId = participantIds[0];
        console.log(`[Create conversation] Checking for existing direct chat with: ${targetUserId}`);
        
        // Verify current user exists
        const currentUser = await User.findById(req.userId).select('friends').lean();
        if (!currentUser) {
          console.error(`[Create conversation] Current user not found: ${req.userId}`);
          return res.status(404).json({ error: 'Current user not found' });
        }
        
        // Check for existing conversation
        const existing = await Conversation.findOne({
          type: 'direct',
          'participants.user': { $all: [new mongoose.Types.ObjectId(req.userId), new mongoose.Types.ObjectId(targetUserId)] },
          'participants.2': { $exists: false }
        })
        .populate({
          path: 'participants.user',
          select: 'accountCode displayName name avatar status isOnline lastSeen email',
          model: 'User'
        });

        if (existing) {
          console.log(`[Create conversation] Found existing direct conversation: ${existing._id}`);
          return res.json({ conversation: existing });
        }
      } catch (directError) {
        console.error(`[Create conversation] Error checking existing direct chat:`, directError);
        // Continue to create new conversation
      }
    }

    // Generate QR token for temporary chats - ensure unique
    let finalQrToken = null;
    if (type === 'temporary') {
      if (qrCodeToken) {
        finalQrToken = qrCodeToken;
      } else {
        // Generate unique token with retry
        let token;
        let isUnique = false;
        let attempts = 0;
        const maxAttempts = 20;
        
        while (!isUnique && attempts < maxAttempts) {
          token = crypto.randomBytes(32).toString('hex');
          try {
            const existing = await Conversation.findOne({ qrCodeToken: token });
            if (!existing) {
              isUnique = true;
              finalQrToken = token;
            }
          } catch (dbError) {
            // If DB error (e.g., MongoDB not connected), use the token anyway
            console.warn('Could not check QR token uniqueness, using generated token:', dbError.message);
            finalQrToken = token;
            isUnique = true;
          }
          attempts++;
        }
        
        if (!finalQrToken) {
          // Fallback: use timestamp + random
          finalQrToken = `${Date.now()}-${crypto.randomBytes(16).toString('hex')}`;
          console.warn('Using fallback QR token generation');
        }
      }
    }

    // Generate invite code only for group/channel, ensure it's unique
    let inviteCode = null;
    if (type === 'channel' || type === 'group') {
      let code;
      let isUnique = false;
      let attempts = 0;
      while (!isUnique && attempts < 10) {
        code = crypto.randomBytes(16).toString('hex');
        const existing = await Conversation.findOne({ inviteCode: code });
        if (!existing) {
          isUnique = true;
          inviteCode = code;
        }
        attempts++;
      }
      if (!inviteCode) {
        inviteCode = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
      }
    }

    // Validate name for group/channel
    if ((type === 'group' || type === 'channel') && (!name || !name.trim())) {
      console.error(`[Create conversation] Missing name for ${type}`);
      return res.status(400).json({ error: 'Group name is required' });
    }

    // Build conversation object
    const conversationData = {
      type,
      participants: allParticipants,
      name: (name && name.trim()) || (type === 'temporary' ? 'Temporary Chat' : ''),
      description: (description && description.trim()) || '',
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      qrCodeToken: finalQrToken,
      inviteCode: inviteCode
    };

    console.log(`[Create conversation] Conversation data:`, {
      type: conversationData.type,
      name: conversationData.name,
      participantsCount: conversationData.participants.length,
      hasInviteCode: !!conversationData.inviteCode,
      hasQrToken: !!conversationData.qrCodeToken
    });

    // Validate all participants exist before creating conversation
    if (allParticipants.length === 0) {
      console.error(`[Create conversation] No valid participants`);
      return res.status(400).json({ error: 'No valid participants' });
    }
    
    // Verify all participant users exist in database
    const participantUserIds = allParticipants.map(p => p.user);
    const existingUsers = await User.find({ 
      _id: { $in: participantUserIds } 
    }).select('_id');
    const existingUserIds = new Set(existingUsers.map(u => u._id.toString()));
    
    const missingUsers = participantUserIds.filter(id => !existingUserIds.has(id.toString()));
    if (missingUsers.length > 0) {
      console.error(`[Create conversation] Missing users:`, missingUsers);
      return res.status(400).json({ error: 'Some participants not found' });
    }

    // Create and save conversation
    let conversation;
    try {
      conversation = new Conversation(conversationData);
      console.log(`[Create conversation] Conversation object created, validating...`);
      
      // Validate before save
      const validationError = conversation.validateSync();
      if (validationError) {
        console.error(`[Create conversation] Validation error:`, validationError);
        return res.status(400).json({ 
          error: 'Validation failed', 
          details: Object.keys(validationError.errors || {}).map(key => ({
            field: key,
            message: validationError.errors[key].message
          }))
        });
      }
      
      await conversation.save();
      console.log(`[Create conversation] ✅ Successfully created ${type} conversation with ID: ${conversation._id}`);
    } catch (saveError) {
      console.error(`[Create conversation] ❌ Save error:`, saveError);
      console.error(`[Create conversation] Error message:`, saveError.message);
      console.error(`[Create conversation] Error code:`, saveError.code);
      console.error(`[Create conversation] Error name:`, saveError.name);
      console.error(`[Create conversation] Key pattern:`, saveError.keyPattern);
      console.error(`[Create conversation] Stack:`, saveError.stack);
      
      // Handle unique constraint violations
      if (saveError.code === 11000 || saveError.name === 'MongoServerError' || saveError.message?.includes('duplicate key')) {
        const field = saveError.keyPattern ? Object.keys(saveError.keyPattern)[0] : 'unknown';
        console.error(`[Create conversation] ❌ Database constraint violation on field: ${field}`);
        console.error(`[Create conversation] Error details:`, JSON.stringify(saveError.keyPattern, null, 2));
        
        // For qrCodeToken or inviteCode, retry with new value
        if ((field === 'qrCodeToken' || field === 'inviteCode') && type !== 'direct') {
          console.log(`[Create conversation] Retrying with new ${field}...`);
          if (field === 'qrCodeToken') {
            conversationData.qrCodeToken = `${Date.now()}-${crypto.randomBytes(16).toString('hex')}`;
          } else if (field === 'inviteCode') {
            conversationData.inviteCode = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
          }
          
          try {
            const retryConversation = new Conversation(conversationData);
            await retryConversation.save();
            conversation = retryConversation;
            console.log(`[Create conversation] ✅ Retry successful with new ${field}`);
          } catch (retryError) {
            console.error(`[Create conversation] Retry failed:`, retryError);
            return res.status(500).json({ 
              error: 'Failed to create conversation. Please run: node scripts/fix-database-indexes.js',
              details: `Constraint violation on ${field}. The database may have old unique indexes.`,
              field: field
            });
          }
        } else {
          // For other constraint violations, provide helpful message
          return res.status(500).json({ 
            error: 'Database constraint violation',
            message: `Please run: node scripts/fix-database-indexes.js to fix database indexes`,
            field: field,
            details: saveError.message 
          });
        }
      } else if (saveError.name === 'ValidationError') {
        const validationErrors = Object.keys(saveError.errors || {}).map(key => ({
          field: key,
          message: saveError.errors[key].message
        }));
        return res.status(400).json({ 
          error: 'Validation failed', 
          details: validationErrors 
        });
      } else {
        return res.status(500).json({ 
          error: 'Failed to create conversation',
          details: saveError.message,
          ...(process.env.NODE_ENV === 'development' && { stack: saveError.stack })
        });
      }
    }

    // Populate before sending - CRITICAL: Ensure all participant data is loaded
    try {
      await conversation.populate({
        path: 'participants.user',
        select: 'accountCode displayName name avatar status isOnline lastSeen email',
        model: 'User'
      });
      console.log(`[Create conversation] ✅ Populated conversation with ${conversation.participants.length} participants`);
      
      // Verify population worked
      conversation.participants.forEach((p, idx) => {
        if (p.user && typeof p.user === 'object' && p.user._id) {
          console.log(`[Create conversation] Participant ${idx}: ${p.user.displayName || p.user.accountCode || p.user.email || 'NO NAME'} (${p.user._id})`);
        } else {
          console.warn(`[Create conversation] Participant ${idx} user not populated:`, typeof p.user, p.user);
        }
      });
    } catch (populateError) {
      console.error(`[Create conversation] ⚠️ Populate error (continuing anyway):`, populateError.message);
      // Try to manually populate if automatic populate fails
      try {
        const participantIds = conversation.participants.map(p => {
          if (typeof p.user === 'object' && p.user._id) {
            return p.user._id;
          }
          return p.user;
        }).filter(Boolean);
        
        if (participantIds.length > 0) {
          const users = await User.find({ _id: { $in: participantIds } })
            .select('accountCode displayName name avatar status isOnline lastSeen email');
          const userMap = new Map(users.map(u => [u._id.toString(), u]));
          conversation.participants.forEach(p => {
            const userId = (typeof p.user === 'object' && p.user._id ? p.user._id : p.user)?.toString();
            if (userId && userMap.has(userId)) {
              p.user = userMap.get(userId);
            }
          });
          console.log(`[Create conversation] ✅ Manually populated ${users.length} participants`);
        }
      } catch (manualPopulateError) {
        console.error(`[Create conversation] ❌ Manual populate also failed:`, manualPopulateError.message);
      }
    }

    console.log(`[Create conversation] ===== SUCCESS =====`);
    res.status(201).json({ conversation });
    
  } catch (error) {
    console.error(`[Create conversation] ===== FATAL ERROR =====`);
    console.error('Create conversation error:', error);
    console.error('Error name:', error.name);
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
    
    // Don't send stack trace in production
    const errorResponse = {
      error: 'Server error',
      message: error.message || 'An unexpected error occurred'
    };
    
    if (process.env.NODE_ENV === 'development') {
      errorResponse.stack = error.stack;
      errorResponse.details = error;
    }
    
    res.status(500).json(errorResponse);
  }
});

// @route   PUT /api/conversations/:id
// @desc    Update conversation
// @access  Private
router.put('/:id', authenticate, async (req, res) => {
  try {
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      'participants.user': req.userId
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    const { name, description, avatar, muteUntil, lastRead, archived } = req.body;
    if (name !== undefined) conversation.name = name;
    if (description !== undefined) conversation.description = description;
    if (avatar !== undefined) conversation.avatar = avatar;
    
    // Update participant-specific fields
    const participant = conversation.participants.find(
      p => p.user.toString() === req.userId.toString()
    );
    
    if (participant) {
      // Update mute status
      if (muteUntil !== undefined) {
        participant.mutedUntil = muteUntil ? new Date(muteUntil) : null;
        conversation.markModified('participants');
      }
      
      // Update archived status
      if (archived !== undefined) {
        participant.archived = archived;
      }
    }

    // Update last read (for mark as unread)
    if (lastRead !== undefined) {
      const participant = conversation.participants.find(
        p => p.user.toString() === req.userId.toString()
      );
      if (participant) {
        participant.lastRead = new Date(lastRead);
        // Reset unread count
        conversation.unreadCount.set(req.userId.toString(), 0);
      }
    }

    await conversation.save();

    res.json({ conversation });
  } catch (error) {
    console.error('Update conversation error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   PUT /api/conversations/:id/participants
// @desc    Update participant in conversation (for guest users to update guestName)
// @access  Private/Guest
router.put('/:id/participants', guestAuth, async (req, res) => {
  try {
    const { userId, guestName } = req.body;
    const conversationId = req.params.id;
    
    if (!userId) {
      return res.status(400).json({ error: 'User ID required' });
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    // Find the participant
    const participant = conversation.participants.find(p => 
      p.user.toString() === userId.toString()
    );

    if (!participant) {
      return res.status(404).json({ error: 'Participant not found' });
    }

    // Update guestName if provided
    if (guestName !== undefined) {
      participant.guestName = guestName.trim() || undefined;
      conversation.markModified('participants');
    }

    await conversation.save();

    // Populate for response
    await conversation.populate({
      path: 'participants.user',
      select: 'accountCode displayName name avatar status isOnline lastSeen email isGuest',
      model: 'User'
    });

    res.json({ conversation });
  } catch (error) {
    console.error('Update participant error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/conversations/:id/participants
// @desc    Add participant to conversation
// @access  Private
router.post('/:id/participants', authenticate, [
  body('userId').isMongoId()
], async (req, res) => {
  try {
    const { userId } = req.body;
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      'participants.user': req.userId
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    // Check if already participant
    if (conversation.participants && Array.isArray(conversation.participants) && conversation.participants.some(p => {
      const participantUserId = p.user?._id?.toString() || p.user?.toString();
      return participantUserId === userId.toString();
    })) {
      return res.status(400).json({ error: 'User already in conversation' });
    }

    conversation.participants.push({
      user: userId,
      role: 'member'
    });

    await conversation.save();

    res.json({ conversation });
  } catch (error) {
    console.error('Add participant error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/conversations/:id/pin
// @desc    Pin/unpin conversation
// @access  Private
router.post('/:id/pin', authenticate, async (req, res) => {
  try {
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      'participants.user': req.userId
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    const participant = conversation.participants.find(
      p => p.user.toString() === req.userId.toString()
    );
    if (participant) {
      participant.pinned = !participant.pinned;
      await conversation.save();
    }

    res.json({ conversation });
  } catch (error) {
    console.error('Pin conversation error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   GET /api/conversations/qr/:token
// @desc    Get conversation info by QR token (public access for joining)
// @access  Public
router.get('/qr/:token', async (req, res) => {
  try {
    const conversation = await Conversation.findOne({
      qrCodeToken: req.params.token
    }).populate('participants.user', 'accountCode displayName name avatar');

    if (!conversation) {
      return res.status(404).json({ error: 'Invalid QR token' });
    }

    if (conversation.expiresAt && conversation.expiresAt < new Date()) {
      return res.status(400).json({ error: 'QR token expired' });
    }

    res.json({ conversation });
  } catch (error) {
    console.error('Get QR conversation error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/conversations/qr/:token/join
// @desc    Join conversation via QR token (with or without authentication)
// @access  Public (authentication optional)
router.post('/qr/:token/join', async (req, res) => {
  try {
    const { userName } = req.body; // Get name from request body
    
    if (!userName || !userName.trim()) {
      return res.status(400).json({ error: 'Name is required to join temporary chat' });
    }

    const conversation = await Conversation.findOne({
      qrCodeToken: req.params.token
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Invalid QR token' });
    }

    if (conversation.expiresAt && conversation.expiresAt < new Date()) {
      return res.status(400).json({ error: 'QR token expired' });
    }

    let userId;
    let isGuest = false;

    // Check if user is authenticated
    const authHeader = req.header('Authorization');
    const token = authHeader?.replace('Bearer ', '').trim();
    
    if (token) {
      try {
        const secret = process.env.JWT_SECRET || 'default-secret-change-in-production';
        const decoded = jwt.verify(token, secret);
        const user = await User.findById(decoded.userId);
        if (user) {
          userId = user._id;
          // Update user displayName if provided
          if (userName.trim() && userName.trim() !== user.displayName) {
            user.displayName = userName.trim();
            await user.save();
          }
        } else {
          // Token valid but user not found - create guest
          isGuest = true;
        }
      } catch (authError) {
        // Invalid token - treat as guest
        isGuest = true;
      }
    } else {
      // No token - guest user
      isGuest = true;
    }

    // If guest, create or find a temporary user
    if (isGuest) {
      // Create a temporary guest user for this chat
      const guestAccountCode = `guest_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const guestUser = new User({
        email: `${guestAccountCode}@temp.chat`,
        accountCode: guestAccountCode,
        displayName: userName.trim(),
        password: crypto.randomBytes(32).toString('hex'), // Random password for guest
        isGuest: true
      });
      await guestUser.save();
      userId = guestUser._id;
      console.log(`[QR Join] Created guest user: ${guestAccountCode} (${userName})`);
    }

    // Add user to participants if not already
    const existingParticipant = conversation.participants.find(p => 
      p.user.toString() === userId.toString()
    );

    if (!existingParticipant) {
      conversation.participants.push({
        user: userId,
        role: 'member',
        guestName: isGuest ? userName.trim() : undefined // Store guest name in participant
      });
      await conversation.save();
    }

    // Populate participants for response
    await conversation.populate({
      path: 'participants.user',
      select: 'accountCode displayName name avatar status isOnline lastSeen email',
      model: 'User'
    });

    res.json({ 
      conversation,
      userId: userId.toString(),
      isGuest 
    });
  } catch (error) {
    console.error('Join via QR error:', error);
    res.status(500).json({ error: 'Server error', details: error.message });
  }
});

// @route   DELETE /api/conversations/:id/messages
// @desc    Clear all messages in conversation (for current user or everyone)
// @access  Private
router.delete('/:id/messages', authenticate, [
  body('forEveryone').isBoolean().optional()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { forEveryone = false } = req.body;
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      'participants.user': req.userId
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    if (forEveryone) {
      // Delete all messages for everyone (only if user is owner/admin or group creator)
      const participant = conversation.participants.find(
        p => p.user.toString() === req.userId.toString()
      );
      if (conversation.type === 'group' && participant?.role !== 'owner' && participant?.role !== 'admin') {
        return res.status(403).json({ error: 'Only group owners/admins can clear messages for everyone' });
      }

      // Delete all messages
      await Message.deleteMany({ conversationId: conversation._id });

      // Reset conversation last message
      conversation.lastMessage = {
        messageId: null,
        timestamp: new Date(),
        preview: ''
      };
      conversation.unreadCount.clear();
      await conversation.save();

      // Notify all participants
      conversation.participants.forEach(p => {
        io.to(`user:${p.user}`).emit('conversation_cleared', {
          conversationId: conversation._id,
          forEveryone: true
        });
      });
    } else {
      // Clear messages only for current user (soft delete)
      const messages = await Message.find({ conversationId: conversation._id });
      for (const message of messages) {
        if (!message.deleted) message.deleted = {};
        message.deleted.forMe = true;
        message.deleted.deletedBy = req.userId;
        message.deleted.deletedAt = new Date();
        await message.save();
      }

      // Reset unread count for this user
      conversation.unreadCount.set(req.userId.toString(), 0);
      await conversation.save();

      io.to(`user:${req.userId}`).emit('conversation_cleared', {
        conversationId: conversation._id,
        forEveryone: false
      });
    }

    res.json({ message: 'Messages cleared' });
  } catch (error) {
    console.error('Clear messages error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   DELETE /api/conversations/:id
// @desc    Delete conversation (remove participant or delete entire conversation)
// @access  Private
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      'participants.user': req.userId
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    const participant = conversation.participants.find(
      p => p.user.toString() === req.userId.toString()
    );

    // For direct chats or temporary chats - remove participant
    if (conversation.type === 'direct' || conversation.type === 'temporary') {
      // Remove participant and delete conversation if only 1 participant left
      conversation.participants = conversation.participants.filter(
        p => p.user.toString() !== req.userId.toString()
      );

      if (conversation.participants.length === 0) {
        // Delete conversation and all messages
        await Message.deleteMany({ conversationId: conversation._id });
        await Conversation.findByIdAndDelete(conversation._id);

        // Notify all participants (if any left)
        io.to(`conversation:${conversation._id}`).emit('conversation_deleted', {
          conversationId: conversation._id
        });

        return res.json({ message: 'Conversation deleted' });
      }

      await conversation.save();

      // Notify other participants
      io.to(`conversation:${conversation._id}`).emit('conversation_left', {
        conversationId: conversation._id,
        userId: req.userId
      });

      return res.json({ message: 'Left conversation' });
    }

    // For group chats
    if (conversation.type === 'group') {
      // If user is owner, delete entire group
      if (participant?.role === 'owner') {
        // Delete all messages
        await Message.deleteMany({ conversationId: conversation._id });
        
        // Notify all participants
        io.to(`conversation:${conversation._id}`).emit('conversation_deleted', {
          conversationId: conversation._id
        });

        // Delete conversation
        await Conversation.findByIdAndDelete(conversation._id);

        return res.json({ message: 'Group deleted' });
      } else {
        // Regular member - just remove them
        conversation.participants = conversation.participants.filter(p => {
          if (!p || !p.user) return false;
          const participantUserId = p.user?._id?.toString() || p.user?.toString();
          return participantUserId !== req.userId.toString();
        });
        await conversation.save();

        // Notify group
        io.to(`conversation:${conversation._id}`).emit('conversation_left', {
          conversationId: conversation._id,
          userId: req.userId
        });

        return res.json({ message: 'Left group' });
      }
    }

    res.status(400).json({ error: 'Invalid conversation type' });
  } catch (error) {
    console.error('Delete conversation error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;








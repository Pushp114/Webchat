import express from 'express';
import { body, validationResult } from 'express-validator';
import Message from '../models/Message.js';
import Conversation from '../models/Conversation.js';
import User from '../models/User.js';
import { authenticate, guestAuth } from '../middleware/auth.js';
import { io } from '../socket/socketHandler.js';

const router = express.Router();

// @route   GET /api/messages/:conversationId
// @desc    Get messages for conversation (supports guests for temporary chats)
// @access  Private/Guest
router.get('/:conversationId', guestAuth, async (req, res) => {
  try {
    const { conversationId } = req.params;
    const { limit = 50, before, userId } = req.query;

    // For temporary chats, allow guest access
    const conversation = await Conversation.findById(conversationId);
    
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    // Check if user/guest is a participant
    const participantId = req.userId || userId;
    if (participantId) {
      const isParticipant = conversation.participants.some(p => 
        p.user.toString() === participantId.toString()
      );
      if (!isParticipant) {
        return res.status(403).json({ error: 'Not a participant in this conversation' });
      }
    } else {
      // For temporary chats, allow if no auth (public link)
      if (conversation.type !== 'temporary') {
        return res.status(401).json({ error: 'Authentication required' });
      }
    }

    const query = { conversationId };
    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    // Filter out messages deleted "for me" by current user
    // Messages deleted "for me" should only be hidden from the user who deleted them
    const currentUserId = req.userId || userId;
    if (currentUserId) {
      // Filter out messages deleted "for me" by the current user
      // deletedForMe is a Map, check if currentUserId key doesn't exist
      // For MongoDB Map fields, use dot notation to query specific keys
      const existingAnd = query.$and || [];
      query.$and = [
        ...existingAnd,
        {
          $or: [
            { deletedForMe: { $exists: false } },
            { [`deletedForMe.${currentUserId.toString()}`]: { $exists: false } }
          ]
        }
      ];
    }

    let messages = await Message.find(query)
      .populate('senderId', 'accountCode displayName avatar email isGuest')
      .populate('replyTo', 'ciphertext nonce senderId createdAt messageType')
      .select('+attachment') // Explicitly include attachment field
      .sort({ sequenceNumber: -1 })
      .limit(parseInt(limit));
    
    // Log messages with attachments for debugging
    const messagesWithAttachments = messages.filter(m => m.attachment && m.attachment.url);
    if (messagesWithAttachments.length > 0) {
      console.log(`[Messages] Found ${messagesWithAttachments.length} messages with attachments in conversation ${conversationId}`);
    }

    // Reverse for chronological order
    messages = messages.reverse();

    // Ensure all messages have properly formatted sender info
    const formattedMessages = await Promise.all(messages.map(async (msg) => {
      const msgObj = msg.toObject ? msg.toObject() : msg;
      
      // If senderId is not populated or is just an ObjectId, format it
      if (!msgObj.senderId || (typeof msgObj.senderId === 'string') || !msgObj.senderId._id) {
        const senderIdStr = typeof msgObj.senderId === 'string' 
          ? msgObj.senderId 
          : (msgObj.senderId?._id?.toString() || msgObj.senderId?.toString() || 'unknown');
        
        return {
          ...msgObj,
          senderId: {
            _id: senderIdStr,
            id: senderIdStr,
            accountCode: `guest_${senderIdStr.slice(-6)}`,
            displayName: 'Guest',
            isGuest: true
          }
        };
      }
      
      // Ensure attachment is properly included (IMPORTANT for images/videos/files!)
      let attachmentData = null;
      if (msgObj.attachment) {
        if (typeof msgObj.attachment === 'object' && msgObj.attachment.url) {
          attachmentData = {
            url: msgObj.attachment.url,
            filename: msgObj.attachment.filename || null,
            mimeType: msgObj.attachment.mimeType || null,
            size: msgObj.attachment.size || null,
            thumbnail: msgObj.attachment.thumbnail || null
          };
        }
      }
      
      // Convert deliveryStatus Map to a simplified object showing overall status
      // For the sender's own messages: show if ANY recipient has delivered/read it
      const currentUserId = req.userId || userId;
      const senderIdStr = msgObj.senderId?._id?.toString() || msgObj.senderId?.toString() || msgObj.senderId;
      const isOwnMessage = currentUserId && senderIdStr && senderIdStr.toString() === currentUserId.toString();
      
      let deliveryStatusObj = {};
      if (msgObj.deliveryStatus && typeof msgObj.deliveryStatus === 'object') {
        if (msgObj.deliveryStatus instanceof Map) {
          if (isOwnMessage) {
            // For sender's own messages: check if ANY recipient has delivered/read
            let anyDelivered = false;
            let anyRead = false;
            msgObj.deliveryStatus.forEach((status) => {
              if (status && status.delivered === true) anyDelivered = true;
              if (status && status.read === true) anyRead = true;
            });
            deliveryStatusObj = {
              delivered: anyDelivered,
              read: anyRead
            };
          }
          // For recipient: don't include deliveryStatus (they don't need it)
        } else {
          // If already an object
          if (isOwnMessage) {
            const values = Object.values(msgObj.deliveryStatus);
            deliveryStatusObj = {
              delivered: values.some(v => v && v.delivered === true),
              read: values.some(v => v && v.read === true)
            };
          }
        }
      }

      // Ensure senderId has all required fields
      const formattedMsg = {
        ...msgObj,
        senderId: {
          _id: msgObj.senderId._id,
          id: msgObj.senderId._id,
          accountCode: msgObj.senderId.accountCode || `guest_${msgObj.senderId._id.toString().slice(-6)}`,
          displayName: msgObj.senderId.displayName || 'Guest',
          avatar: msgObj.senderId.avatar || null,
          email: msgObj.senderId.email || null,
          isGuest: msgObj.senderId.isGuest || false
        },
        // Include attachment if present (CRITICAL for images/videos/files!)
        attachment: attachmentData || msgObj.attachment || null,
        // Include deliveryStatus (empty object means pending)
        deliveryStatus: deliveryStatusObj
      };

      // Populate replyTo sender if exists
      if (msgObj.replyTo && typeof msgObj.replyTo === 'object' && msgObj.replyTo.senderId) {
        const replySenderId = msgObj.replyTo.senderId._id || msgObj.replyTo.senderId;
        const replySender = await User.findById(replySenderId).select('accountCode displayName avatar email isGuest').lean();
        if (replySender) {
          formattedMsg.replyTo = {
            ...msgObj.replyTo,
            senderId: {
              _id: replySender._id,
              id: replySender._id,
              accountCode: replySender.accountCode || `guest_${replySender._id.toString().slice(-6)}`,
              displayName: replySender.displayName || 'Guest',
              avatar: replySender.avatar || null,
              email: replySender.email || null,
              isGuest: replySender.isGuest || false
            }
          };
        }
      }

      return formattedMsg;
    }));

    res.json({ messages: formattedMessages });
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/messages
// @desc    Send message (encrypted ciphertext) - supports guests for temporary chats
// @access  Private/Guest
router.post('/', guestAuth, [
  body('conversationId').isMongoId(),
  body('ciphertext').notEmpty(),
  body('nonce').notEmpty(),
  body('messageType').optional().isIn(['text', 'image', 'video', 'audio', 'file', 'location', 'contact', 'voice_note', 'video_note', 'poll', 'sticker']),
  body('sequenceNumber').isInt({ min: 0 }),
  body('senderDeviceId').notEmpty()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const {
      conversationId,
      ciphertext,
      nonce,
      messageType,
      attachment,
      replyTo,
      expiresAt,
      scheduledFor,
      silent,
      sequenceNumber,
      senderDeviceId
    } = req.body;

    // Verify conversation exists and user/guest is participant
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    // For temporary chats, allow guest users
    const senderId = req.userId || req.body.userId;
    if (!senderId) {
      return res.status(401).json({ error: 'User ID required to send message' });
    }

    // Check if user is a participant
    const isParticipant = conversation.participants.some(p => 
      p.user.toString() === senderId.toString()
    );
    
    if (!isParticipant) {
      // For temporary chats, allow adding as participant on first message
      if (conversation.type === 'temporary') {
        conversation.participants.push({
          user: senderId,
          role: 'member'
        });
        await conversation.save();
      } else {
        return res.status(403).json({ error: 'Not a participant in this conversation' });
      }
    }

    // If scheduled, save for later
    if (scheduledFor && new Date(scheduledFor) > new Date()) {
      const message = new Message({
        conversationId,
        senderId: senderId,
        ciphertext,
        nonce,
        messageType: messageType || 'text',
        attachment,
        replyTo,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
        scheduledFor: new Date(scheduledFor),
        silent: silent || false,
        sequenceNumber,
        senderDeviceId
      });

      await message.save();
      return res.json({ message, scheduled: true });
    }

    // Create message
    const message = new Message({
      conversationId,
      senderId: senderId,
      ciphertext,
      nonce,
      messageType: messageType || 'text',
      attachment,
      replyTo,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      silent: silent || false,
      sequenceNumber,
      senderDeviceId
    });

    await message.save();

    // Generate preview text based on message type
    let preview = '';
    if (messageType === 'image') {
      preview = '🖼️ Image';
    } else if (messageType === 'video') {
      preview = '🎥 Video';
    } else if (messageType === 'audio' || messageType === 'voice_note') {
      preview = '🎵 Audio';
    } else if (messageType === 'file') {
      preview = '📎 File';
    } else if (messageType === 'location') {
      preview = '📍 Location';
    } else if (messageType === 'contact') {
      preview = '👤 Contact';
    } else if (messageType === 'sticker') {
      preview = '😀 Sticker';
    } else {
      // For text messages, decode and show first 50 chars
      try {
        const plaintext = Buffer.from(ciphertext, 'base64').toString('utf-8');
        preview = plaintext.substring(0, 50);
        if (plaintext.length > 50) preview += '...';
      } catch (e) {
        preview = 'Message';
      }
    }

    // Update conversation last message IMMEDIATELY (before emitting)
    conversation.lastMessage = {
      messageId: message._id,
      timestamp: message.createdAt,
      preview: preview
    };
    conversation.updatedAt = new Date();
    await conversation.save(); // Save immediately for instant update

    // Increment unread count for other participants
    conversation.participants.forEach(p => {
      if (p.user.toString() !== senderId.toString()) {
        const currentUnread = conversation.unreadCount.get(p.user.toString()) || 0;
        conversation.unreadCount.set(p.user.toString(), currentUnread + 1);
      }
    });

    await conversation.save();

    // Populate sender info for Socket.io event
    await message.populate('senderId', 'accountCode displayName avatar email isGuest');
    
    // If populate failed, manually fetch sender info (for guest users)
    if (!message.senderId || !message.senderId._id) {
      const sender = await User.findById(senderId).select('accountCode displayName avatar email isGuest');
      if (sender) {
        message.senderId = sender;
      }
    }

    // Emit via Socket.io to ALL participants via conversation room (zero-delay real-time)
    // This ensures the sender sees their message instantly via Socket.io
    const senderInfo = message.senderId ? {
      _id: message.senderId._id,
      id: message.senderId._id,
      accountCode: message.senderId.accountCode || `guest_${message.senderId._id.toString().slice(-6)}`,
      displayName: message.senderId.displayName || 'Guest',
      avatar: message.senderId.avatar,
      isGuest: message.senderId.isGuest || false
    } : {
      _id: senderId,
      id: senderId,
      accountCode: `guest_${senderId.toString().slice(-6)}`,
      displayName: 'Guest',
      avatar: null,
      isGuest: true
    };

    // Populate replyTo info if exists
    let replyToData = null;
    if (message.replyTo) {
      const replyMsg = await Message.findById(message.replyTo).populate('senderId', 'accountCode displayName avatar email isGuest').lean();
      if (replyMsg) {
        const replySenderInfo = replyMsg.senderId ? {
          _id: replyMsg.senderId._id,
          id: replyMsg.senderId._id,
          accountCode: replyMsg.senderId.accountCode || `guest_${replyMsg.senderId._id.toString().slice(-6)}`,
          displayName: replyMsg.senderId.displayName || 'Guest',
          avatar: replyMsg.senderId.avatar || null,
          isGuest: replyMsg.senderId.isGuest || false
        } : null;

        replyToData = {
          _id: replyMsg._id,
          ciphertext: replyMsg.ciphertext,
          nonce: replyMsg.nonce,
          senderId: replySenderInfo,
          createdAt: replyMsg.createdAt,
          messageType: replyMsg.messageType
        };
      }
    }

    // Convert deliveryStatus Map to simplified object for sender's view
    // Show if ANY recipient has delivered/read the message
    let deliveryStatusForSender = {};
    if (message.deliveryStatus && message.deliveryStatus instanceof Map) {
      let anyDelivered = false;
      let anyRead = false;
      message.deliveryStatus.forEach((status) => {
        if (status.delivered) anyDelivered = true;
        if (status.read) anyRead = true;
      });
      deliveryStatusForSender = {
        delivered: anyDelivered,
        read: anyRead
      };
    }

    const messageData = {
      _id: message._id,
      id: message._id,
      conversationId: message.conversationId.toString(),
      senderId: senderInfo,
      ciphertext: message.ciphertext,
      nonce: message.nonce,
      messageType: message.messageType,
      sequenceNumber: message.sequenceNumber,
      createdAt: message.createdAt,
      replyTo: replyToData,
      // Include attachment if present (IMPORTANT for images/videos/files!)
      attachment: message.attachment && message.attachment.url ? {
        url: message.attachment.url,
        filename: message.attachment.filename,
        mimeType: message.attachment.mimeType,
        size: message.attachment.size,
        thumbnail: message.attachment.thumbnail
      } : null,
      // Include deliveryStatus (shows if any recipient has delivered/read)
      deliveryStatus: deliveryStatusForSender
    };

    // Update conversation object with lastMessage for Socket.IO emit
    const updatedConversation = {
      ...conversation.toObject(),
      lastMessage: {
        messageId: message._id,
        timestamp: message.createdAt,
        preview: preview
      },
      updatedAt: conversation.updatedAt
    };

    // CRITICAL: Emit IMMEDIATELY for zero-delay delivery
    // Use Promise.all for parallel emits to reduce latency
    const conversationRoom = `conversation:${conversationId}`;
    const roomSize = io.sockets.adapter.rooms.get(conversationRoom)?.size || 0;
    
    // Emit to conversation room FIRST (fastest path for active participants)
    io.to(conversationRoom).emit('new_message', {
      message: messageData,
      conversation: updatedConversation
    });
    
    // Emit to user rooms in parallel (non-blocking)
    const emitPromises = [];
    
    if (senderId) {
      emitPromises.push(
        new Promise(resolve => {
          io.to(`user:${senderId}`).emit('new_message', {
            message: messageData,
            conversation: updatedConversation
          });
          resolve();
        })
      );
    }
    
    // Emit to all participants' personal rooms (non-blocking, parallel)
    conversation.participants.forEach(participant => {
      const participantId = participant.user?.toString() || participant.user;
      if (participantId) {
        emitPromises.push(
          new Promise(resolve => {
            io.to(`user:${participantId}`).emit('new_message', {
              message: messageData,
              conversation: updatedConversation
            });
            resolve();
          })
        );
      }
    });
    
    // Don't wait for promises - fire and forget for instant delivery
    Promise.all(emitPromises).catch(err => {
      console.error('[Messages] Error in parallel emits:', err);
    });
    
    console.log(`[Messages] ✅ Emitted instantly to conversation room: ${conversationRoom} (${roomSize} sockets)`);

    // Return populated message with attachment
    const populatedMessage = await Message.findById(message._id)
      .populate('senderId', 'accountCode displayName avatar email isGuest')
      .select('+attachment'); // Ensure attachment is included
    
    // Convert to object and ensure attachment is included
    const messageObj = populatedMessage.toObject ? populatedMessage.toObject() : populatedMessage;
    messageObj.attachment = messageObj.attachment || message.attachment || null;
    
    console.log('[Messages] Returning message with attachment:', {
      messageId: messageObj._id,
      messageType: messageObj.messageType,
      hasAttachment: !!messageObj.attachment,
      attachmentUrl: messageObj.attachment?.url
    });
    
    res.status(201).json({ message: messageObj });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   PUT /api/messages/:id
// @desc    Edit message
// @access  Private
router.put('/:id', authenticate, [
  body('ciphertext').notEmpty(),
  body('nonce').notEmpty()
], async (req, res) => {
  try {
    const message = await Message.findById(req.params.id);
    
    if (!message || message.senderId.toString() !== req.userId.toString()) {
      return res.status(404).json({ error: 'Message not found' });
    }

    // Add to edit history
    message.editHistory.push({
      ciphertext: message.ciphertext,
      nonce: message.nonce,
      editedAt: new Date()
    });

    message.ciphertext = req.body.ciphertext;
    message.nonce = req.body.nonce;

    await message.save();

    // Notify recipients via conversation room for real-time update
    const conversation = await Conversation.findById(message.conversationId);
    
    // Populate sender for response
    await message.populate('senderId', 'accountCode displayName avatar');
    
    io.to(`conversation:${message.conversationId}`).emit('message_edited', {
      messageId: message._id,
      conversationId: message.conversationId.toString(),
      message: {
        _id: message._id,
        ciphertext: message.ciphertext,
        nonce: message.nonce,
        editHistory: message.editHistory,
        updatedAt: message.updatedAt
      }
    });

    res.json({ message });
  } catch (error) {
    console.error('Edit message error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/messages/:id/star
// @desc    Star/unstar message
// @access  Private
router.post('/:id/star', authenticate, async (req, res) => {
  try {
    const { starred } = req.body;
    const message = await Message.findById(req.params.id);
    
    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }

    // Check if user has access to this message (is participant in conversation)
    const conversation = await Conversation.findById(message.conversationId);
    if (!conversation || !conversation.participants.some(p => p.user.toString() === req.userId)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    message.starred = starred !== undefined ? starred : !message.starred;
    await message.save();

    res.json({ message });
  } catch (error) {
    console.error('Star message error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   DELETE /api/messages/:id
// @desc    Delete message
// @access  Private
router.delete('/:id', authenticate, [
  body('forEveryone').isBoolean()
], async (req, res) => {
  try {
    const { forEveryone } = req.body;
    const message = await Message.findById(req.params.id);
    
    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }

    if (forEveryone && message.senderId.toString() !== req.userId.toString()) {
      return res.status(403).json({ error: 'Cannot delete other user\'s message' });
    }

    if (forEveryone) {
      message.deleted.forEveryone = true;
      message.deleted.deletedAt = new Date();
      message.deleted.deletedBy = req.userId;
      await message.save();

      // Notify all recipients that message was deleted for everyone
      const conversation = await Conversation.findById(message.conversationId);
      io.to(`conversation:${message.conversationId}`).emit('message_deleted', {
        messageId: message._id,
        conversationId: message.conversationId.toString(),
        forEveryone: true
      });
    } else {
      // Delete for me only - don't notify others, just mark it for this user
      // Use a Map to track which users have deleted this message
      if (!message.deletedForMe) {
        message.deletedForMe = new Map();
      }
      message.deletedForMe.set(req.userId.toString(), {
        deletedAt: new Date(),
        deletedBy: req.userId
      });
      message.markModified('deletedForMe'); // Required for Mongoose Maps
      await message.save();

      // Don't emit socket event - this is only for the current user
      // The client will handle local state removal
    }

    res.json({ message });
  } catch (error) {
    console.error('Delete message error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/messages/:id/reaction
// @desc    Add/remove reaction
// @access  Private/Guest
router.post('/:id/reaction', [
  body('emoji').notEmpty()
], async (req, res) => {
  try {
    const { emoji } = req.body;
    const message = await Message.findById(req.params.id);
    
    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }

    // Get user ID from auth or guest user
    const userId = req.userId || req.body.userId;
    if (!userId) {
      return res.status(401).json({ error: 'User ID required' });
    }

    // Verify user is in conversation
    const conversation = await Conversation.findById(message.conversationId);
    if (!conversation || !conversation.participants.some(p => p.user.toString() === userId.toString())) {
      return res.status(403).json({ error: 'Not authorized to react to this message' });
    }

    // Initialize reactions array if not exists
    if (!message.reactions) {
      message.reactions = [];
    }

    const existingReaction = message.reactions.find(
      r => r.userId.toString() === userId.toString() && r.emoji === emoji
    );

    if (existingReaction) {
      message.reactions = message.reactions.filter(r => r !== existingReaction);
    } else {
      message.reactions.push({
        userId: userId,
        emoji,
        timestamp: new Date()
      });
    }

    await message.save();

    // Notify recipients via conversation room (zero delay)
    io.to(`conversation:${message.conversationId}`).emit('message_reacted', {
      messageId: message._id,
      conversationId: message.conversationId.toString(),
      reactions: message.reactions
    });

    res.json({ message });
  } catch (error) {
    console.error('Reaction error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   POST /api/messages/:id/delivery
// @desc    Mark message as delivered/read
// @access  Private/Guest
router.post('/:id/delivery', guestAuth, [
  body('status').isIn(['delivered', 'read']),
  body('deviceId').notEmpty()
], async (req, res) => {
  try {
    const { status, deviceId } = req.body;
    const message = await Message.findById(req.params.id);
    
    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }

    // Get user ID from auth or body (for guests)
    const userId = req.userId || req.body.userId;
    if (!userId) {
      return res.status(401).json({ error: 'User ID required' });
    }

    // Verify user is in conversation
    const conversation = await Conversation.findById(message.conversationId);
    if (!conversation || !conversation.participants.some(p => p.user.toString() === userId.toString())) {
      return res.status(403).json({ error: 'Not authorized to update delivery status' });
    }

    const deliveryKey = `${userId}:${deviceId}`;
    const currentStatus = message.deliveryStatus.get(deliveryKey) || {};

    if (status === 'delivered') {
      currentStatus.delivered = true;
      currentStatus.deliveredAt = new Date();
      currentStatus.deviceId = deviceId;
    } else if (status === 'read') {
      // When marking as read, also ensure delivered is true
      currentStatus.delivered = true;
      currentStatus.deliveredAt = currentStatus.deliveredAt || new Date();
      currentStatus.read = true;
      currentStatus.readAt = new Date();
      currentStatus.deviceId = deviceId;
    }

    message.deliveryStatus.set(deliveryKey, currentStatus);
    message.markModified('deliveryStatus'); // Required for Mongoose Maps
    await message.save();

    // Reload message to ensure we have the latest deliveryStatus Map
    const reloadedMessage = await Message.findById(message._id);
    
    // Convert deliveryStatus Map to simplified object for sender's view
    let deliveryStatusForSender = {};
    const deliveryStatusMap = reloadedMessage.deliveryStatus || message.deliveryStatus;
    
    console.log(`[Messages] Delivery status update - userId: ${userId}, status: ${status}`);
    console.log(`[Messages] DeliveryStatus Map size:`, deliveryStatusMap instanceof Map ? deliveryStatusMap.size : 'not a Map');
    
    if (deliveryStatusMap instanceof Map) {
      let anyDelivered = false;
      let anyRead = false;
      deliveryStatusMap.forEach((statusEntry, key) => {
        console.log(`[Messages] DeliveryStatus entry [${key}]:`, statusEntry);
        if (statusEntry && statusEntry.delivered === true) {
          anyDelivered = true;
          console.log(`[Messages] Found delivered=true in entry ${key}`);
        }
        if (statusEntry && statusEntry.read === true) {
          anyRead = true;
          console.log(`[Messages] Found read=true in entry ${key}`);
        }
      });
      deliveryStatusForSender = {
        delivered: anyDelivered,
        read: anyRead
      };
      console.log(`[Messages] Final deliveryStatusForSender:`, deliveryStatusForSender);
    } else {
      console.warn(`[Messages] deliveryStatus is not a Map, it's:`, typeof deliveryStatusMap, deliveryStatusMap);
    }

    // Notify sender via user room AND conversation room with simplified deliveryStatus
    if (conversation) {
      const deliveryStatusUpdate = {
        messageId: message._id.toString(),
        conversationId: message.conversationId.toString(),
        userId: userId.toString(),
        deviceId,
        status,
        deliveryStatus: deliveryStatusForSender // Include the simplified status
      };

      // Convert senderId to string for room name
      const senderIdStr = message.senderId?.toString() || message.senderId;
      
      // Emit to sender's user room
      if (senderIdStr) {
        io.to(`user:${senderIdStr}`).emit('delivery_status', deliveryStatusUpdate);
        console.log(`[Messages] Emitted delivery_status to user room: user:${senderIdStr}`);
      }
      
      // Also emit to conversation room so sender sees update immediately if in same conversation
      io.to(`conversation:${message.conversationId}`).emit('delivery_status', deliveryStatusUpdate);
      console.log(`[Messages] Emitted delivery_status to conversation room: conversation:${message.conversationId}`);
      
      // Log room membership for debugging
      const userRoom = io.sockets.adapter.rooms.get(`user:${senderIdStr}`);
      const convRoom = io.sockets.adapter.rooms.get(`conversation:${message.conversationId}`);
      console.log(`[Messages] Room membership - user:${senderIdStr}: ${userRoom?.size || 0} sockets, conversation:${message.conversationId}: ${convRoom?.size || 0} sockets`);
      
      console.log(`[Messages] Emitted delivery_status update for message ${message._id}, status: ${status}, deliveryStatus:`, deliveryStatusForSender);
    }

    res.json({ message, deliveryStatus: deliveryStatusForSender });
  } catch (error) {
    console.error('Delivery status error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;









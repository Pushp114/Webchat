import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Conversation from '../models/Conversation.js';

let ioInstance = null;

export const initializeSocket = (io) => {
  ioInstance = io;
  // Authentication middleware for Socket.io - supports both authenticated and guest users
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
      const guestUserId = socket.handshake.auth.guestUserId;
      
      // Check for guest user first (for temporary chats)
      if (guestUserId) {
        const guestUser = await User.findById(guestUserId);
        if (guestUser && guestUser.isGuest) {
          socket.userId = guestUserId;
          socket.user = guestUser;
          socket.isGuest = true;
          return next();
        }
      }
      
      // Check for authenticated user
      if (token) {
        const secret = process.env.JWT_SECRET || 'default-secret-change-in-production';
        const decoded = jwt.verify(token, secret);
        const user = await User.findById(decoded.userId);
        
        if (!user) {
          return next(new Error('Authentication error: User not found'));
        }

        socket.userId = decoded.userId;
        socket.user = user;
        socket.isGuest = false;
        return next();
      }
      
      // No token and no guest - allow connection but mark as anonymous (for public temporary chats)
      socket.userId = null;
      socket.isGuest = true;
      next();
    } catch (error) {
      // For temporary chats, allow connection even if token is invalid
      console.warn('Socket auth warning:', error.message);
      socket.userId = null;
      socket.isGuest = true;
      next();
    }
  });

  io.on('connection', (socket) => {
    console.log(`✅ User connected: ${socket.userId || 'anonymous'}`);

    // Join user's personal room (if userId exists)
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
      
      // Update user online status IMMEDIATELY and emit to all conversations
      User.findByIdAndUpdate(socket.userId, { isOnline: true, lastSeen: new Date() }, { new: true })
        .then((updatedUser) => {
          // Emit user status change to all conversations where user is participant
          return Conversation.find({ 'participants.user': socket.userId })
            .then(conversations => {
              // Emit to all conversation rooms
              conversations.forEach(conv => {
                io.to(`conversation:${conv._id}`).emit('user_status', {
                  userId: socket.userId.toString(),
                  isOnline: true,
                  lastSeen: updatedUser?.lastSeen || new Date()
                });
              });
              
              // Also emit to user's personal room (for direct status updates)
              io.to(`user:${socket.userId}`).emit('user_status', {
                userId: socket.userId.toString(),
                isOnline: true,
                lastSeen: updatedUser?.lastSeen || new Date()
              });
              
              // IMPORTANT: Also emit to ALL sockets in the conversation rooms (broadcast)
              // This ensures all connected clients receive the status update
              io.sockets.sockets.forEach((sock) => {
                if (sock.userId && sock.userId.toString() !== socket.userId.toString()) {
                  // Check if this socket is in any of the conversation rooms
                  conversations.forEach(conv => {
                    if (sock.rooms.has(`conversation:${conv._id}`)) {
                      sock.emit('user_status', {
                        userId: socket.userId.toString(),
                        isOnline: true,
                        lastSeen: updatedUser?.lastSeen || new Date()
                      });
                    }
                  });
                }
              });
              
              console.log(`✅ Emitted online status for user ${socket.userId} to ${conversations.length} conversations`);
            });
        })
        .catch(err => {
          console.error('Update/Emit user status error:', err);
          // Even if DB update fails, try to emit status to conversations
          Conversation.find({ 'participants.user': socket.userId })
            .then(conversations => {
              conversations.forEach(conv => {
                io.to(`conversation:${conv._id}`).emit('user_status', {
                  userId: socket.userId.toString(),
                  isOnline: true,
                  lastSeen: new Date()
                });
              });
            })
            .catch(e => console.error('Error emitting status after DB error:', e));
        });
    }

    // Handle disconnect
    socket.on('disconnect', () => {
      console.log(`❌ User disconnected: ${socket.userId || 'anonymous'}`);
      
      // Update user offline status (only if userId exists)
      if (socket.userId) {
        User.findByIdAndUpdate(socket.userId, { isOnline: false, lastSeen: new Date() }, { new: true })
          .then((updatedUser) => {
            // Emit user status change to all conversations where user is participant
            return Conversation.find({ 'participants.user': socket.userId })
              .then(conversations => {
                // Emit to all conversation rooms
                conversations.forEach(conv => {
                  io.to(`conversation:${conv._id}`).emit('user_status', {
                    userId: socket.userId.toString(),
                    isOnline: false,
                    lastSeen: updatedUser?.lastSeen || new Date()
                  });
                });
                
                // Also emit to user's personal room
                io.to(`user:${socket.userId}`).emit('user_status', {
                  userId: socket.userId.toString(),
                  isOnline: false,
                  lastSeen: updatedUser?.lastSeen || new Date()
                });
                
                console.log(`❌ Emitted offline status for user ${socket.userId} to ${conversations.length} conversations`);
              });
          })
          .catch(err => {
            console.error('Update/Emit offline status error:', err);
            // Even if DB update fails, try to emit status to conversations
            Conversation.find({ 'participants.user': socket.userId })
              .then(conversations => {
                conversations.forEach(conv => {
                  io.to(`conversation:${conv._id}`).emit('user_status', {
                    userId: socket.userId.toString(),
                    isOnline: false,
                    lastSeen: new Date()
                  });
                });
              })
              .catch(e => console.error('Error emitting offline status after DB error:', e));
          });
      }
    });

    // Handle typing indicator - broadcast to all participants except sender
    socket.on('typing', async (data) => {
      // Get user info for typing indicator - prioritize guestName, name (registered), displayName, accountCode
      let userName = null;
      if (socket.userId && socket.user) {
        userName = socket.user.name || socket.user.displayName || socket.user.accountCode;
      } else if (socket.userId) {
        // Fetch user if not in socket object
        try {
          const user = await User.findById(socket.userId).select('name displayName accountCode isGuest');
          if (user) {
            userName = user.name || user.displayName || user.accountCode;
          }
        } catch (err) {
          console.error('Error fetching user for typing:', err);
        }
      }
      
      // Get guestName from conversation participants if available (highest priority)
      let finalUserName = userName;
      try {
        const conversation = await Conversation.findById(data.conversationId)
          .populate({
            path: 'participants.user',
            select: 'name displayName accountCode',
            model: 'User'
          });
        if (conversation && conversation.participants) {
          const participant = conversation.participants.find(p => {
            const participantUserId = p.user?.toString();
            const socketUserId = socket.userId?.toString();
            return participantUserId === socketUserId;
          });
          
          if (participant) {
            // Priority: guestName > user.name (registered) > user.displayName > user.accountCode
            if (participant.guestName && participant.guestName.trim()) {
              finalUserName = participant.guestName;
            } else if (participant.user) {
              // Check if user is populated (object with properties) or just ObjectId
              if (typeof participant.user === 'object' && participant.user._id) {
                // User is already populated
                const user = participant.user;
                finalUserName = user.name || user.displayName || user.accountCode || finalUserName;
              } else if (participant.user.toString && participant.user.toString().match(/^[0-9a-fA-F]{24}$/)) {
                // User is ObjectId string, need to fetch
                const user = await User.findById(participant.user).select('name displayName accountCode').lean();
                if (user) {
                  finalUserName = user.name || user.displayName || user.accountCode || finalUserName;
                }
              }
            }
          }
        }
      } catch (err) {
        console.error('Error fetching conversation/participant for typing:', err);
      }
      
      // Fallback to userName or default - only use generic if we really have no name
      if (!finalUserName || finalUserName.trim() === '') {
        finalUserName = userName || `User ${socket.userId?.toString().slice(-6)}` || 'User';
      }
      
      // Emit to all participants in the conversation except the sender
      socket.to(`conversation:${data.conversationId}`).emit('typing', {
        userId: socket.userId,
        userName: finalUserName,
        conversationId: data.conversationId,
        isTyping: data.isTyping
      });
      
      console.log(`[Socket] Typing event: ${socket.userId} -> ${finalUserName} (${data.isTyping ? 'typing' : 'stopped'})`);
    });

    // Handle join conversation room - CRITICAL for real-time message delivery
    socket.on('join_conversation', async (conversationId) => {
      if (!conversationId) {
        console.warn('❌ join_conversation: No conversationId provided');
        return;
      }

      const roomName = `conversation:${conversationId}`;
      
      try {
        // Join room IMMEDIATELY for instant message delivery
        socket.join(roomName);
        console.log(`✅ User ${socket.userId || 'anonymous'} joined conversation:${conversationId}`);
        
        // Verify user is participant (optional - for security, but don't block joining)
        const conversation = await Conversation.findById(conversationId)
          .populate({
            path: 'participants.user',
            select: 'name displayName accountCode isOnline lastSeen',
            model: 'User'
          });
        
        if (conversation) {
          // Check if user is participant (if userId exists)
          if (socket.userId) {
            const isParticipant = conversation.participants.some(p => {
              const participantUserId = p.user?.toString();
              const socketUserId = socket.userId?.toString();
              return participantUserId === socketUserId;
            });
            if (!isParticipant) {
              console.warn(`⚠️ join_conversation: User ${socket.userId} is not a participant in conversation ${conversationId} (still allowing join)`);
            }
          }

          // Emit current user status to conversation room on join (so others see online status immediately)
          if (socket.userId) {
            try {
              const user = await User.findById(socket.userId).select('isOnline lastSeen').lean();
              if (user) {
                io.to(roomName).emit('user_status', {
                  userId: socket.userId.toString(),
                  isOnline: user.isOnline || false,
                  lastSeen: user.lastSeen || new Date()
                });
              }
            } catch (err) {
              console.error('Error emitting user status on join:', err);
            }
          }
        } else {
          console.warn(`⚠️ join_conversation: Conversation ${conversationId} not found (still allowing join)`);
        }
      } catch (err) {
        console.error('Error joining conversation:', err);
        // Still joined the room above - this is intentional for graceful degradation
      }
    });

    // Handle leave conversation room
    socket.on('leave_conversation', (conversationId) => {
      socket.leave(`conversation:${conversationId}`);
      console.log(`User ${socket.userId} left conversation ${conversationId}`);
    });
  });
};

export { ioInstance as io };

import mongoose from 'mongoose';

const editHistorySchema = new mongoose.Schema({
  ciphertext: String,
  nonce: String,
  editedAt: Date
}, { _id: false });

const reactionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  emoji: {
    type: String,
    required: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const messageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true,
    index: true
  },
  senderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  senderDeviceId: {
    type: String,
    required: true
  },
  ciphertext: {
    type: String,
    required: true
  },
  nonce: {
    type: String,
    required: true
  },
  messageType: {
    type: String,
    enum: ['text', 'image', 'video', 'audio', 'file', 'location', 'contact', 'voice_note', 'video_note', 'poll', 'sticker'],
    default: 'text'
  },
  attachment: {
    url: String,
    filename: String,
    mimeType: String,
    size: Number,
    thumbnail: String
  },
  replyTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Message',
    default: null
  },
  expiresAt: {
    type: Date,
    default: null
  },
  scheduledFor: {
    type: Date,
    default: null
  },
  silent: {
    type: Boolean,
    default: false
  },
  sequenceNumber: {
    type: Number,
    required: true,
    default: 0
  },
  editHistory: [editHistorySchema],
  deleted: {
    forEveryone: {
      type: Boolean,
      default: false
    },
    deletedAt: Date,
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  deletedForMe: {
    type: Map,
    of: {
      deletedAt: Date,
      deletedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    },
    default: new Map()
  },
  reactions: [reactionSchema],
  starred: {
    type: Boolean,
    default: false,
    index: true
  },
  deliveryStatus: {
    type: Map,
    of: {
      delivered: Boolean,
      deliveredAt: Date,
      read: Boolean,
      readAt: Date,
      deviceId: String
    },
    default: new Map()
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Indexes
messageSchema.index({ conversationId: 1, sequenceNumber: -1 });
messageSchema.index({ conversationId: 1, createdAt: -1 });
messageSchema.index({ senderId: 1 });
messageSchema.index({ scheduledFor: 1 });

export default mongoose.model('Message', messageSchema);

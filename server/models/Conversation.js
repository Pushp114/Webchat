import mongoose from 'mongoose';

const participantSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  role: {
    type: String,
    enum: ['owner', 'admin', 'member'],
    default: 'member'
  },
  pinned: {
    type: Boolean,
    default: false
  },
  archived: {
    type: Boolean,
    default: false
  },
  mutedUntil: {
    type: Date,
    default: null
  },
  lastRead: {
    type: Date,
    default: Date.now
  },
  joinedAt: {
    type: Date,
    default: Date.now
  },
  guestName: {
    type: String,
    default: null
  }
}, { _id: false });

const conversationSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['direct', 'group', 'channel', 'temporary'],
    required: true,
    index: true
  },
  name: {
    type: String,
    default: ''
  },
  description: {
    type: String,
    default: ''
  },
  avatar: {
    type: String,
    default: ''
  },
  participants: [participantSchema],
  lastMessage: {
    messageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Message'
    },
    timestamp: {
      type: Date,
      default: Date.now
    },
    preview: {
      type: String,
      default: ''
    }
  },
  unreadCount: {
    type: Map,
    of: Number,
    default: new Map()
  },
  expiresAt: {
    type: Date,
    default: null
  },
  qrCodeToken: {
    type: String,
    default: null,
    unique: false, // Changed to false to avoid constraint issues during generation
    sparse: true,
    index: true
  },
  inviteCode: {
    type: String,
    default: null,
    unique: false, // Changed to false - sparse unique indexes still cause issues with multiple nulls
    sparse: true,
    index: true // Keep regular index for querying, but not unique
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
conversationSchema.index({ 'participants.user': 1 });
conversationSchema.index({ type: 1, createdAt: -1 });
conversationSchema.index({ qrCodeToken: 1 });

export default mongoose.model('Conversation', conversationSchema);

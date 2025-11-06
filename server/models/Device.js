import mongoose from 'mongoose';

const deviceSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  deviceId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  deviceName: {
    type: String,
    default: 'Unknown Device'
  },
  deviceType: {
    type: String,
    enum: ['web', 'mobile', 'desktop'],
    default: 'web'
  },
  // X3DH keys for encryption
  identityKey: {
    type: String,
    required: true
  },
  signedPreKey: {
    key: String,
    signature: String
  },
  oneTimePreKeys: [{
    keyId: String,
    publicKey: String,
    used: {
      type: Boolean,
      default: false
    }
  }],
  registrationKey: {
    type: String,
    required: true
  },
  lastSeen: {
    type: Date,
    default: Date.now
  },
  isActive: {
    type: Boolean,
    default: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Index for faster queries
deviceSchema.index({ userId: 1, isActive: 1 });
deviceSchema.index({ deviceId: 1 });

export default mongoose.model('Device', deviceSchema);

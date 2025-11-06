import express from 'express';
import { body, validationResult } from 'express-validator';
import Device from '../models/Device.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

// IMPORTANT: More specific routes must come BEFORE parameterized routes
// So /register and /:userId/prekeys order matters!

// @route   GET /api/devices/:userId/prekeys
// @desc    Get prekeys for a user (for encryption)
// @access  Public (allows guest users via userId param)
router.get('/:userId/prekeys', async (req, res) => {
  try {
    const { userId } = req.params;
    
    // Find active devices for this user
    const devices = await Device.find({ 
      userId: userId,
      isActive: true 
    }).select('deviceId signedPreKey oneTimePreKeys deviceName deviceType');
    
    if (devices.length === 0) {
      // Return empty array instead of 404 - this is expected for new users
      return res.status(200).json({ prekeys: [] });
    }
    
    // Format prekeys for X3DH
    const prekeys = devices.map(device => ({
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      deviceType: device.deviceType,
      signedPreKeyPublic: device.signedPreKey?.key || null,
      signedPreKeySignature: device.signedPreKey?.signature || null,
      oneTimePreKeys: (device.oneTimePreKeys || [])
        .filter(otpk => !otpk.used) // Only unused prekeys
        .map(otpk => ({
          keyId: otpk.keyId,
          publicKey: otpk.publicKey
        }))
    }));
    
    res.json({ prekeys });
  } catch (error) {
    console.error('Get prekeys error:', error);
    // Return empty array on error instead of 404
    res.status(200).json({ prekeys: [] });
  }
});

// @route   POST /api/devices/register
// @desc    Register a new device for encryption
// @access  Private
router.post('/register', authenticate, [
  body('deviceId').notEmpty(),
  body('identityKey').notEmpty(),
  body('signedPreKey.key').notEmpty(),
  body('signedPreKey.signature').notEmpty(),
  body('oneTimePreKeys').isArray(),
  body('registrationKey').notEmpty()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const {
      deviceId,
      deviceName,
      deviceType,
      identityKey,
      signedPreKey,
      oneTimePreKeys,
      registrationKey
    } = req.body;

    // Check if device already exists
    let device = await Device.findOne({ deviceId });

    if (device) {
      // Update existing device
      device.identityKey = identityKey;
      device.signedPreKey = signedPreKey;
      device.oneTimePreKeys = oneTimePreKeys;
      device.registrationKey = registrationKey;
      device.lastSeen = new Date();
      device.isActive = true;
      if (deviceName) device.deviceName = deviceName;
      if (deviceType) device.deviceType = deviceType;
    } else {
      // Create new device
      device = new Device({
        userId: req.userId,
        deviceId,
        deviceName: deviceName || 'Unknown Device',
        deviceType: deviceType || 'web',
        identityKey,
        signedPreKey,
        oneTimePreKeys: oneTimePreKeys || [],
        registrationKey
      });
    }

    await device.save();

    res.status(201).json({ 
      message: 'Device registered successfully',
      device: {
        id: device._id,
        deviceId: device.deviceId
      }
    });
  } catch (error) {
    console.error('Device registration error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// @route   GET /api/devices
// @desc    Get user's devices
// @access  Private
router.get('/', authenticate, async (req, res) => {
  try {
    const devices = await Device.find({ 
      userId: req.userId,
      isActive: true 
    }).select('-identityKey -signedPreKey -oneTimePreKeys -registrationKey');

    res.json({ devices });
  } catch (error) {
    console.error('Get devices error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;

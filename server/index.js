import express from 'express';
import mongoose from 'mongoose';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import messageRoutes from './routes/messages.js';
import conversationRoutes from './routes/conversations.js';
import deviceRoutes from './routes/devices.js';
import uploadRoutes from './routes/upload.js';
import debugRoutes from './routes/debug.js';

import { initializeSocket } from './socket/socketHandler.js';
import { errorHandler } from './middleware/errorHandler.js';

// Load environment variables FIRST - before any other imports that might use env vars
dotenv.config();

// Initialize Cloudinary configuration (loads config on server start)
import './config/cloudinaryConfig.js';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || process.env.VITE_FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST'],
    credentials: true
  },
  pingTimeout: 60000, // 60 seconds
  pingInterval: 25000, // 25 seconds - send ping every 25 seconds
  transports: ['websocket', 'polling'],
  allowEIO3: true, // Allow Engine.IO v3 clients
  upgradeTimeout: 10000 // 10 seconds to upgrade connection
});

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rate limiting - More lenient for development, stricter for production
const isDevelopment = process.env.NODE_ENV !== 'production';
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || (isDevelopment ? 1 * 60 * 1000 : 15 * 60 * 1000), // 1 min in dev, 15 min in prod
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || (isDevelopment ? 1000 : 100), // 1000 in dev, 100 in prod
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
  // Skip rate limiting for health checks
  skip: (req) => req.path === '/api/health'
});

// Apply rate limiting to all API routes except health
app.use('/api/', limiter);

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/debug', debugRoutes);

// Serve uploaded files statically with proper headers
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.join(__dirname, 'uploads');

// Ensure uploads directory exists
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  console.log('✅ Created uploads directory');
}

app.use('/uploads', express.static(uploadsDir, {
  maxAge: '1y',
  etag: true,
  lastModified: true,
  setHeaders: (res, filePath) => {
    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    // Content-Type based on file extension
    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.avif': 'image/avif',
      '.svg': 'image/svg+xml',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.pdf': 'application/pdf'
    };
    
    if (mimeTypes[ext]) {
      res.setHeader('Content-Type', mimeTypes[ext]);
    }
  }
}));

console.log('✅ Static file serving configured for /uploads');
console.log(`   Uploads directory: ${uploadsDir}`);

// API info route
app.get('/api', (req, res) => {
  res.json({ 
    message: 'E2E Encrypted Chat API',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      users: '/api/users',
      messages: '/api/messages',
      conversations: '/api/conversations',
      devices: '/api/devices',
      upload: '/api/upload'
    }
  });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Root route
app.get('/', (req, res) => {
  res.json({ 
    message: 'E2E Encrypted Chat API',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      users: '/api/users',
      messages: '/api/messages',
      conversations: '/api/conversations',
      devices: '/api/devices',
      upload: '/api/upload'
    }
  });
});

// Initialize Socket.io
initializeSocket(io);

// Error handling
app.use(errorHandler);

// MongoDB connection - MongoDB Atlas
const mongoUri = process.env.MONGODB_URI || 'mongodb+srv://pandeynaveen2004_db_user:YXKkRXCda82HsoxY@end2enddb.qyhggpq.mongodb.net/e2e-chat?appName=End2EndDB&retryWrites=true&w=majority';

console.log('🔌 MongoDB Atlas Connection Setup');
console.log(`   Connection String: ${mongoUri.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@')}`);
console.log(`   Database: e2e-chat`);
console.log(`   Cluster: end2enddb.qyhggpq.mongodb.net`);

// Start server first, then connect to MongoDB
const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📡 Socket.io ready for connections`);
  console.log(`🌐 API available at http://localhost:${PORT}/api`);
  console.log('');
  console.log('🔌 Attempting MongoDB Atlas connection...');
  
  mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
    // MongoDB Atlas connection options
    serverSelectionTimeoutMS: 10000, // Increased timeout for initial connection
    socketTimeoutMS: 45000, // Close sockets after 45s of inactivity
    retryWrites: true,
    w: 'majority'
  })
  .then(() => {
    console.log('');
    console.log('✅ MongoDB Atlas connected successfully!');
    console.log('📊 Database: e2e-chat');
    console.log('🔗 Cluster: end2enddb.qyhggpq.mongodb.net');
    console.log('👤 User: pandeynaveen2004_db_user');
    console.log('');
    
    // Test connection
    mongoose.connection.db.admin().ping()
      .then(() => {
        console.log('✅ Database ping successful');
        console.log('🚀 Ready to handle requests!');
        console.log('');
      })
      .catch((err) => {
        console.warn('⚠️  Database ping failed:', err.message);
      });
  })
  .catch((error) => {
    console.error('');
    console.error('❌ MongoDB Atlas connection error:', error.message);
    console.error('');
    console.error('💡 Troubleshooting:');
    console.error('   1. Check internet connection');
    console.error('   2. MongoDB Atlas → Network Access → Add Current IP Address');
    console.error('      (Or use 0.0.0.0/0 to allow all IPs - for development only)');
    console.error('   3. Verify credentials in .env file');
    console.error('   4. Check MongoDB Atlas Dashboard → Database Access (user permissions)');
    console.error('');
    console.error(`🔗 Connection: ${mongoUri.replace(/\/\/([^:]+):([^@]+)@/, '//***:***@')}`);
    console.error('');
    console.error('⚠️  Server running but API will not work until MongoDB connects');
    console.error('🔄 Mongoose will retry automatically');
    console.error('');
  });
});

export { io };






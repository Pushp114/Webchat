// Script to fix database constraint issues
// Run this once: node scripts/fix-database-indexes.js

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Conversation from '../models/Conversation.js';

dotenv.config();

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/e2e-chat';

async function fixIndexes() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(mongoUri);
    console.log('✅ Connected to MongoDB');

    const db = mongoose.connection.db;
    const collection = db.collection('conversations');

    console.log('\n📋 Current indexes:');
    const indexes = await collection.indexes();
    indexes.forEach(index => {
      console.log(`  - ${index.name}: ${JSON.stringify(index.key)}`);
    });

    console.log('\n🔧 Fixing indexes...');

    // Drop any unique indexes that might cause issues
    try {
      await collection.dropIndex('qrCodeToken_1');
      console.log('✅ Dropped qrCodeToken unique index');
    } catch (e) {
      console.log('ℹ️  qrCodeToken index not found or already dropped');
    }

    try {
      await collection.dropIndex('inviteCode_1');
      console.log('✅ Dropped inviteCode unique index');
    } catch (e) {
      console.log('ℹ️  inviteCode index not found or already dropped');
    }

    // Recreate non-unique indexes
    await collection.createIndex({ qrCodeToken: 1 }, { unique: false, sparse: true });
    console.log('✅ Created qrCodeToken non-unique index');

    await collection.createIndex({ inviteCode: 1 }, { unique: false, sparse: true });
    console.log('✅ Created inviteCode non-unique index');

    console.log('\n✅ Database indexes fixed!');
    console.log('\n📋 New indexes:');
    const newIndexes = await collection.indexes();
    newIndexes.forEach(index => {
      console.log(`  - ${index.name}: ${JSON.stringify(index.key)} (unique: ${index.unique || false})`);
    });

    await mongoose.connection.close();
    console.log('\n✅ Done!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

fixIndexes();






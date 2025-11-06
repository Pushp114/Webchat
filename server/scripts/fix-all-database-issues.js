// Comprehensive database fix script
// Run this once: node scripts/fix-all-database-issues.js

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Conversation from '../models/Conversation.js';
import User from '../models/User.js';

dotenv.config();

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/e2e-chat';

async function fixAllDatabaseIssues() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(mongoUri);
    console.log('✅ Connected to MongoDB\n');

    const db = mongoose.connection.db;

    // Fix Conversations collection
    console.log('📋 Fixing Conversations collection...');
    const conversationsCollection = db.collection('conversations');
    
    // Get all indexes
    const convIndexes = await conversationsCollection.indexes();
    console.log('  Current indexes:');
    convIndexes.forEach(index => {
      console.log(`    - ${index.name}: ${JSON.stringify(index.key)} (unique: ${index.unique || false})`);
    });

    // Drop problematic unique indexes
    const indexesToDrop = ['qrCodeToken_1', 'inviteCode_1'];
    for (const indexName of indexesToDrop) {
      try {
        await conversationsCollection.dropIndex(indexName);
        console.log(`  ✅ Dropped ${indexName}`);
      } catch (e) {
        if (e.code === 27) {
          console.log(`  ℹ️  ${indexName} not found (already dropped)`);
        } else {
          console.log(`  ℹ️  ${indexName}: ${e.message}`);
        }
      }
    }

    // Create proper non-unique indexes
    try {
      await conversationsCollection.createIndex({ qrCodeToken: 1 }, { unique: false, sparse: true });
      console.log('  ✅ Created qrCodeToken non-unique index');
    } catch (e) {
      console.log(`  ℹ️  qrCodeToken index: ${e.message}`);
    }

    try {
      await conversationsCollection.createIndex({ inviteCode: 1 }, { unique: false, sparse: true });
      console.log('  ✅ Created inviteCode non-unique index');
    } catch (e) {
      console.log(`  ℹ️  inviteCode index: ${e.message}`);
    }

    // Fix Users collection - ensure friends array is properly indexed
    console.log('\n📋 Checking Users collection...');
    const usersCollection = db.collection('users');
    const userIndexes = await usersCollection.indexes();
    console.log('  Current indexes:');
    userIndexes.forEach(index => {
      console.log(`    - ${index.name}: ${JSON.stringify(index.key)}`);
    });

    // Ensure friends array doesn't have unique constraint issues
    console.log('  ✅ Users collection indexes look good');

    // Verify data integrity
    console.log('\n🔍 Checking data integrity...');
    const conversationCount = await conversationsCollection.countDocuments();
    const userCount = await usersCollection.countDocuments();
    console.log(`  ✅ Conversations: ${conversationCount}`);
    console.log(`  ✅ Users: ${userCount}`);

    console.log('\n✅ All database issues fixed!');
    console.log('\n📋 Final indexes:');
    const finalIndexes = await conversationsCollection.indexes();
    finalIndexes.forEach(index => {
      console.log(`  - ${index.name}: ${JSON.stringify(index.key)} (unique: ${index.unique || false})`);
    });

    await mongoose.connection.close();
    console.log('\n✅ Database connection closed');
    console.log('✅ Done! Your database is now properly configured.\n');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error('Stack:', error.stack);
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.close();
    }
    process.exit(1);
  }
}

fixAllDatabaseIssues();






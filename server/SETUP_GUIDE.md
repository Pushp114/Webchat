# 🚀 Setup Guide for Beginners

## Step 1: Create .env File

1. Open the `server` folder
2. Create a new file named `.env` (not .env.txt, just .env)
3. Copy and paste this content:

```
JWT_SECRET=e2e_chat_jwt_secret_key_2024_production_secure_random_string_min_32_characters_long_for_security
JWT_EXPIRE=7d
MONGODB_URI=mongodb://localhost:27017/e2e-chat
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
```

**That's it!** Save the file.

## Step 2: Fix Database Issues

Open terminal in the `server` folder and run:

```bash
node scripts/fix-database-indexes.js
```

This will fix the "Database constraint violation" error.

## Step 3: Restart Server

Stop your server (Ctrl+C) and restart it:

```bash
npm run dev
```

## ✅ Done!

Now try creating a group chat - it should work!

---

## Troubleshooting

**If you still get errors:**
1. Make sure MongoDB is running
2. Check that `.env` file exists in `server` folder
3. Restart the server after creating `.env`
4. Run the database fix script

**Need help?** Check the server console for detailed error messages.






@echo off
echo ========================================
echo    Starting E2E Chat Server
echo ========================================
echo.

cd /d "%~dp0"

echo Checking .env file...
if not exist .env (
    echo Creating .env file...
    (
        echo JWT_SECRET=e2e_chat_jwt_secret_key_2024_production_secure_random_string_min_32_characters_long_for_security
        echo JWT_EXPIRE=7d
    echo MONGODB_URI=mongodb+srv://pandeynaveen2004_db_user:YXKkRXCda82HsoxY@end2enddb.qyhggpq.mongodb.net/e2e-chat?appName=End2EndDB^&retryWrites=true^&w=majority
        echo PORT=5000
        echo NODE_ENV=development
        echo CLIENT_URL=http://localhost:5173
    ) > .env
    echo .env file created!
) else (
    echo .env file exists
)

echo.
echo Starting server...
npm run dev

pause






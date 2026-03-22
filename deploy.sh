#!/bin/bash
set -e

SERVER="hetzner"
REMOTE_DIR="/opt/sport"

echo "=== Deploying to production ==="

# 1. Push to GitHub
echo ">> Pushing to GitHub..."
git push origin master

# 2. Pull on VPS, build, restart
echo ">> Pulling on VPS..."
ssh $SERVER "cd $REMOTE_DIR && git pull origin master"

echo ">> Building backend..."
ssh $SERVER "cd $REMOTE_DIR/backend && npm install && npx prisma generate && npx prisma migrate deploy && npm run build"

echo ">> Building frontend..."
ssh $SERVER "cd $REMOTE_DIR/FrontendServer && npm install && npm run build"

echo ">> Restarting services..."
ssh $SERVER "systemctl restart sport-backend sport-frontend"

echo "=== Deploy complete ==="

#!/bin/bash
set -e

SERVER="hetzner"
REMOTE_DIR="/opt/sport"

echo "=== Deploying to production ==="

# Backend
echo ">> Building backend locally..."
cd backend
npm run build
cd ..

# Frontend
echo ">> Building frontend locally..."
cd FrontendServer
npm run build
cd ..

# Sync files (excluding node_modules, .git, .env)
echo ">> Syncing backend..."
tar cf - --exclude='node_modules' --exclude='.git' --exclude='.env' backend | \
  ssh $SERVER "tar xf - -C $REMOTE_DIR/"

echo ">> Syncing frontend..."
tar cf - --exclude='node_modules' --exclude='.git' FrontendServer | \
  ssh $SERVER "tar xf - -C $REMOTE_DIR/"

# Install deps & restart on server
echo ">> Installing dependencies on server..."
ssh $SERVER "cd $REMOTE_DIR/backend && npm install --omit=dev && npx prisma generate"
ssh $SERVER "cd $REMOTE_DIR/backend && npx prisma migrate deploy"

echo ">> Restarting services..."
ssh $SERVER "systemctl restart sport-backend sport-frontend"

echo "=== Deploy complete ==="

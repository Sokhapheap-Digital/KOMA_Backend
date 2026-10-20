#!/bin/sh
set -e
# Run database migrations and seed data before starting the app
npm run migrate
npm run seed
# Start the server
exec node dist/index.js

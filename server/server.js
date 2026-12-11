import http from 'http';
import { env, validateEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { initSocketServer } from './services/socketService.js';
import { startSessionExpiryJob, stopSessionExpiryJob } from './services/tableSessionService.js';

const startServer = async () => {
  try {
    validateEnv({ requireMongo: true });
    await connectDatabase();
    console.log('MongoDB connected successfully.');

    const app = createApp();
    const httpServer = http.createServer(app);
    initSocketServer(httpServer);
    startSessionExpiryJob();

    httpServer.listen(env.port, () => {
      console.log(`Server running in ${env.nodeEnv} mode on http://localhost:${env.port}`);
    });

    const gracefulShutdown = async (signal) => {
      console.log(`\n${signal} received. Shutting down gracefully...`);
      stopSessionExpiryJob();
      httpServer.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
};

startServer();

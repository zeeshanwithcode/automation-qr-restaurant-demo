import mongoose from 'mongoose';
import { env } from './env.js';
import { recordDbError } from '../middleware/observability.js';

let listenersRegistered = false;

export const connectDatabase = async (uriOverride) => {
  const uri = uriOverride || env.mongodbUri;
  if (!uri) {
    throw new Error('MONGODB_URI is not configured. Cannot connect to MongoDB.');
  }

  mongoose.set('strictQuery', true);

  if (!listenersRegistered) {
    listenersRegistered = true;
    mongoose.connection.on('error', (err) => {
      recordDbError(err.message);
      console.error('[DB_ERROR]', err.message);
    });
    mongoose.connection.on('disconnected', () => {
      recordDbError('MongoDB connection lost');
    });
  }

  const connection = await mongoose.connect(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  return connection;
};

export const disconnectDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};

export const getDatabaseStatus = () => {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[mongoose.connection.readyState] || 'unknown';
};

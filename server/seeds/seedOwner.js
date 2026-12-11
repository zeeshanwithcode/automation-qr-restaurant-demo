import argon2 from 'argon2';
import { validateEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { Owner } from '../models/Owner.js';

/**
 * Secure one-time Owner bootstrap utility.
 * Reads OWNER_EMAIL and OWNER_INITIAL_PASSWORD from environment variables.
 * Never overwrites an existing owner account.
 */
export const bootstrapOwner = async ({ email, password, name = 'Cafe Owner' }) => {
  if (!email || !password) {
    throw new Error(
      'OWNER_EMAIL and OWNER_INITIAL_PASSWORD must be set in server/.env to bootstrap the owner account.'
    );
  }
  if (password.length < 8) {
    throw new Error('OWNER_INITIAL_PASSWORD must be at least 8 characters long.');
  }

  const existingOwner = await Owner.findOne({ role: 'owner' });
  if (existingOwner) {
    return { created: false, owner: existingOwner };
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const owner = await Owner.create({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash,
    role: 'owner',
  });

  return { created: true, owner };
};

const isDirectExecution = process.argv[1] && process.argv[1].endsWith('seedOwner.js');
if (isDirectExecution) {
  (async () => {
    try {
      validateEnv({ requireMongo: true });
      await connectDatabase();
      const result = await bootstrapOwner({
        email: process.env.OWNER_EMAIL,
        password: process.env.OWNER_INITIAL_PASSWORD,
        name: process.env.OWNER_NAME || 'Cafe Owner',
      });
      if (result.created) {
        console.log(`Owner account bootstrapped: ${result.owner.email}`);
      } else {
        console.log(`Owner account already exists (${result.owner.email}). Preserved without overwriting.`);
      }
      await disconnectDatabase();
      process.exit(0);
    } catch (err) {
      console.error('Owner bootstrap failed:', err.message);
      await disconnectDatabase();
      process.exit(1);
    }
  })();
}

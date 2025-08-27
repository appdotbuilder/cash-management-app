import { db } from '../db';
import { usersTable } from '../db/schema';
import { type LoginInput, type AuthResponse } from '../schema';
import { eq } from 'drizzle-orm';

const JWT_SECRET = process.env['JWT_SECRET'] || 'your-secret-key-change-in-production';

// Simple token payload interface
interface TokenPayload {
  userId: number;
  isAdmin: boolean;
  email: string;
  exp: number; // expiration timestamp
}

// Hash password function (using built-in Node.js crypto)
async function hashPassword(password: string): Promise<string> {
  const crypto = await import('crypto');
  return crypto.createHash('sha256').update(password).digest('hex');
}

// Verify password function
async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const hashedInput = await hashPassword(password);
  return hashedInput === hash;
}

// Simple JWT-like token creation using built-in crypto
function createToken(payload: Omit<TokenPayload, 'exp'>): string {
  const crypto = require('crypto');
  
  // Add expiration (7 days from now)
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60) // 7 days in seconds
  };
  
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadStr = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${payloadStr}`)
    .digest('base64url');
  
  return `${header}.${payloadStr}.${signature}`;
}

// Simple JWT-like token verification
function verifyTokenSignature(token: string): TokenPayload {
  const crypto = require('crypto');
  
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid token format');
  }
  
  const [header, payload, signature] = parts;
  
  // Verify signature
  const expectedSignature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  
  if (signature !== expectedSignature) {
    throw new Error('Invalid token signature');
  }
  
  // Parse payload
  const payloadData: TokenPayload = JSON.parse(Buffer.from(payload, 'base64url').toString());
  
  // Check expiration
  const now = Math.floor(Date.now() / 1000);
  if (payloadData.exp < now) {
    throw new Error('Token expired');
  }
  
  return payloadData;
}

export async function login(input: LoginInput): Promise<AuthResponse> {
  try {
    // Find user by email
    const users = await db.select()
      .from(usersTable)
      .where(eq(usersTable.email, input.email))
      .execute();

    if (users.length === 0) {
      throw new Error('Invalid email or password');
    }

    const user = users[0];

    // Check if user is active
    if (!user.is_active) {
      throw new Error('Account is deactivated');
    }

    // Verify password
    const isValidPassword = await verifyPassword(input.password, user.password_hash);
    if (!isValidPassword) {
      throw new Error('Invalid email or password');
    }

    // Generate token
    const token = createToken({
      userId: user.id,
      isAdmin: user.is_admin,
      email: user.email
    });

    // Convert numeric fields and return response
    return {
      user: {
        ...user,
        cash_balance: parseFloat(user.cash_balance)
      },
      token
    };
  } catch (error) {
    console.error('Login failed:', error);
    throw error;
  }
}

export async function verifyToken(token: string): Promise<{ userId: number; isAdmin: boolean }> {
  try {
    const payload = verifyTokenSignature(token);
    
    // Verify the user still exists and is active
    const users = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, payload.userId))
      .execute();

    if (users.length === 0 || !users[0].is_active) {
      throw new Error('Invalid or expired token');
    }

    return {
      userId: payload.userId,
      isAdmin: payload.isAdmin
    };
  } catch (error) {
    console.error('Token verification failed:', error);
    throw new Error('Invalid or expired token');
  }
}

// Utility function to create a user with hashed password (useful for tests)
export async function createUserWithHashedPassword(userData: {
  email: string;
  password: string;
  name: string;
  phone?: string | null;
  is_admin?: boolean;
}): Promise<void> {
  const password_hash = await hashPassword(userData.password);
  
  await db.insert(usersTable).values({
    email: userData.email,
    password_hash,
    name: userData.name,
    phone: userData.phone || null,
    is_admin: userData.is_admin || false,
    cash_balance: '0'
  }).execute();
}
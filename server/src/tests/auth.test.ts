import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable } from '../db/schema';
import { type LoginInput } from '../schema';
import { login, verifyToken, createUserWithHashedPassword } from '../handlers/auth';
import { eq } from 'drizzle-orm';

const JWT_SECRET = process.env['JWT_SECRET'] || 'your-secret-key-change-in-production';

// Helper function to create a test token manually
function createTestToken(payload: { userId: number; isAdmin: boolean; email: string }, expiresInSeconds?: number): string {
  const crypto = require('crypto');
  
  const exp = Math.floor(Date.now() / 1000) + (expiresInSeconds || 7 * 24 * 60 * 60); // Default 7 days
  const fullPayload = { ...payload, exp };
  
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadStr = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${payloadStr}`)
    .digest('base64url');
  
  return `${header}.${payloadStr}.${signature}`;
}

describe('Authentication Handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  describe('login', () => {
    beforeEach(async () => {
      // Create test users
      await createUserWithHashedPassword({
        email: 'admin@example.com',
        password: 'admin123',
        name: 'Admin User',
        phone: '+1234567890',
        is_admin: true
      });

      await createUserWithHashedPassword({
        email: 'member@example.com',
        password: 'member123',
        name: 'Member User',
        phone: '+0987654321',
        is_admin: false
      });

      // Create inactive user
      await createUserWithHashedPassword({
        email: 'inactive@example.com',
        password: 'inactive123',
        name: 'Inactive User'
      });

      // Deactivate the inactive user
      await db.update(usersTable)
        .set({ is_active: false })
        .where(eq(usersTable.email, 'inactive@example.com'))
        .execute();
    });

    it('should authenticate admin user successfully', async () => {
      const input: LoginInput = {
        email: 'admin@example.com',
        password: 'admin123'
      };

      const result = await login(input);

      expect(result.user.email).toEqual('admin@example.com');
      expect(result.user.name).toEqual('Admin User');
      expect(result.user.is_admin).toEqual(true);
      expect(result.user.is_active).toEqual(true);
      expect(result.user.phone).toEqual('+1234567890');
      expect(typeof result.user.cash_balance).toEqual('number');
      expect(result.user.cash_balance).toEqual(0);
      expect(result.token).toBeDefined();
      expect(typeof result.token).toEqual('string');
      expect(result.user.created_at).toBeInstanceOf(Date);
      expect(result.user.updated_at).toBeInstanceOf(Date);
    });

    it('should authenticate member user successfully', async () => {
      const input: LoginInput = {
        email: 'member@example.com',
        password: 'member123'
      };

      const result = await login(input);

      expect(result.user.email).toEqual('member@example.com');
      expect(result.user.name).toEqual('Member User');
      expect(result.user.is_admin).toEqual(false);
      expect(result.user.is_active).toEqual(true);
      expect(result.user.phone).toEqual('+0987654321');
      expect(typeof result.user.cash_balance).toEqual('number');
      expect(result.token).toBeDefined();
    });

    it('should fail with invalid email', async () => {
      const input: LoginInput = {
        email: 'nonexistent@example.com',
        password: 'admin123'
      };

      await expect(login(input)).rejects.toThrow(/invalid email or password/i);
    });

    it('should fail with invalid password', async () => {
      const input: LoginInput = {
        email: 'admin@example.com',
        password: 'wrongpassword'
      };

      await expect(login(input)).rejects.toThrow(/invalid email or password/i);
    });

    it('should fail with inactive user', async () => {
      const input: LoginInput = {
        email: 'inactive@example.com',
        password: 'inactive123'
      };

      await expect(login(input)).rejects.toThrow(/account is deactivated/i);
    });

    it('should generate valid token for admin', async () => {
      const input: LoginInput = {
        email: 'admin@example.com',
        password: 'admin123'
      };

      const result = await login(input);
      const tokenVerification = await verifyToken(result.token);

      expect(tokenVerification.userId).toEqual(result.user.id);
      expect(tokenVerification.isAdmin).toEqual(true);
    });

    it('should generate valid token for member', async () => {
      const input: LoginInput = {
        email: 'member@example.com',
        password: 'member123'
      };

      const result = await login(input);
      const tokenVerification = await verifyToken(result.token);

      expect(tokenVerification.userId).toEqual(result.user.id);
      expect(tokenVerification.isAdmin).toEqual(false);
    });
  });

  describe('verifyToken', () => {
    let validUserId: number;
    let validToken: string;
    let adminToken: string;

    beforeEach(async () => {
      // Create test users
      await createUserWithHashedPassword({
        email: 'user@example.com',
        password: 'password123',
        name: 'Test User',
        is_admin: false
      });

      await createUserWithHashedPassword({
        email: 'admin@example.com',
        password: 'admin123',
        name: 'Admin User',
        is_admin: true
      });

      // Get user ID
      const users = await db.select()
        .from(usersTable)
        .where(eq(usersTable.email, 'user@example.com'))
        .execute();
      
      validUserId = users[0].id;

      // Generate valid tokens
      validToken = createTestToken({
        userId: validUserId,
        isAdmin: false,
        email: 'user@example.com'
      });

      const adminUsers = await db.select()
        .from(usersTable)
        .where(eq(usersTable.email, 'admin@example.com'))
        .execute();

      adminToken = createTestToken({
        userId: adminUsers[0].id,
        isAdmin: true,
        email: 'admin@example.com'
      });
    });

    it('should verify valid member token', async () => {
      const result = await verifyToken(validToken);

      expect(result.userId).toEqual(validUserId);
      expect(result.isAdmin).toEqual(false);
    });

    it('should verify valid admin token', async () => {
      const result = await verifyToken(adminToken);

      expect(result.userId).toBeDefined();
      expect(result.isAdmin).toEqual(true);
    });

    it('should fail with invalid token', async () => {
      const invalidToken = 'invalid.jwt.token';

      await expect(verifyToken(invalidToken)).rejects.toThrow(/invalid or expired token/i);
    });

    it('should fail with expired token', async () => {
      const expiredToken = createTestToken({
        userId: validUserId,
        isAdmin: false,
        email: 'user@example.com'
      }, -1); // Already expired (1 second ago)

      await expect(verifyToken(expiredToken)).rejects.toThrow(/invalid or expired token/i);
    });

    it('should fail with token for non-existent user', async () => {
      const tokenForNonExistentUser = createTestToken({
        userId: 99999,
        isAdmin: false,
        email: 'nonexistent@example.com'
      });

      await expect(verifyToken(tokenForNonExistentUser)).rejects.toThrow(/invalid or expired token/i);
    });

    it('should fail with token for inactive user', async () => {
      // Deactivate the user
      await db.update(usersTable)
        .set({ is_active: false })
        .where(eq(usersTable.id, validUserId))
        .execute();

      await expect(verifyToken(validToken)).rejects.toThrow(/invalid or expired token/i);
    });

    it('should fail with malformed token', async () => {
      const malformedToken = 'this.is.not.a.valid.jwt';

      await expect(verifyToken(malformedToken)).rejects.toThrow(/invalid or expired token/i);
    });

    it('should fail with invalid signature', async () => {
      // Create a token with wrong secret
      const crypto = require('crypto');
      const payload = { userId: validUserId, isAdmin: false, email: 'user@example.com', exp: Math.floor(Date.now() / 1000) + 3600 };
      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const payloadStr = Buffer.from(JSON.stringify(payload)).toString('base64url');
      const wrongSignature = crypto
        .createHmac('sha256', 'wrong-secret')
        .update(`${header}.${payloadStr}`)
        .digest('base64url');
      
      const tokenWithWrongSignature = `${header}.${payloadStr}.${wrongSignature}`;

      await expect(verifyToken(tokenWithWrongSignature)).rejects.toThrow(/invalid or expired token/i);
    });
  });

  describe('createUserWithHashedPassword', () => {
    it('should create user with properly hashed password', async () => {
      await createUserWithHashedPassword({
        email: 'test@example.com',
        password: 'testpassword123',
        name: 'Test User',
        phone: '+1234567890',
        is_admin: false
      });

      // Try to login with the created user
      const loginResult = await login({
        email: 'test@example.com',
        password: 'testpassword123'
      });

      expect(loginResult.user.email).toEqual('test@example.com');
      expect(loginResult.user.name).toEqual('Test User');
      expect(loginResult.user.phone).toEqual('+1234567890');
      expect(loginResult.user.is_admin).toEqual(false);
      expect(loginResult.token).toBeDefined();
    });

    it('should create admin user correctly', async () => {
      await createUserWithHashedPassword({
        email: 'admin@example.com',
        password: 'adminpassword123',
        name: 'Admin User',
        is_admin: true
      });

      const loginResult = await login({
        email: 'admin@example.com',
        password: 'adminpassword123'
      });

      expect(loginResult.user.is_admin).toEqual(true);
      expect(loginResult.user.phone).toBeNull();
    });

    it('should store user in database with hashed password', async () => {
      await createUserWithHashedPassword({
        email: 'stored@example.com',
        password: 'mypassword',
        name: 'Stored User'
      });

      const users = await db.select()
        .from(usersTable)
        .where(eq(usersTable.email, 'stored@example.com'))
        .execute();

      expect(users).toHaveLength(1);
      expect(users[0].email).toEqual('stored@example.com');
      expect(users[0].name).toEqual('Stored User');
      expect(users[0].password_hash).not.toEqual('mypassword'); // Should be hashed
      expect(users[0].password_hash).toBeDefined();
      expect(users[0].is_admin).toEqual(false);
      expect(users[0].is_active).toEqual(true);
      expect(parseFloat(users[0].cash_balance)).toEqual(0);
    });

    it('should fail login with wrong password after user creation', async () => {
      await createUserWithHashedPassword({
        email: 'secure@example.com',
        password: 'correctpassword',
        name: 'Secure User'
      });

      await expect(login({
        email: 'secure@example.com',
        password: 'wrongpassword'
      })).rejects.toThrow(/invalid email or password/i);
    });
  });
});
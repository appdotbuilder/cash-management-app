import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable } from '../db/schema';
import { type CreateUserInput, type UpdateUserInput, type UpdateMemberProfileInput } from '../schema';
import { 
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  updateMemberProfile,
  deleteUser,
  getActiveMembers
} from '../handlers/users';
import { eq } from 'drizzle-orm';

// Test data
const testAdminInput: CreateUserInput = {
  email: 'admin@test.com',
  password: 'adminpass123',
  name: 'Test Admin',
  phone: '+1234567890',
  is_admin: true
};

const testMemberInput: CreateUserInput = {
  email: 'member@test.com',
  password: 'memberpass123',
  name: 'Test Member',
  phone: '+0987654321',
  is_admin: false
};

const testInactiveMemberInput: CreateUserInput = {
  email: 'inactive@test.com',
  password: 'inactivepass123',
  name: 'Inactive Member',
  phone: null,
  is_admin: false
};

describe('User handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  describe('createUser', () => {
    it('should create an admin user', async () => {
      const result = await createUser(testAdminInput);

      expect(result.email).toEqual(testAdminInput.email);
      expect(result.name).toEqual(testAdminInput.name);
      expect(result.phone).toEqual(testAdminInput.phone);
      expect(result.is_admin).toBe(true);
      expect(result.cash_balance).toEqual(0);
      expect(result.is_active).toBe(true);
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.password_hash).toEqual('hashed_adminpass123');
    });

    it('should create a member user', async () => {
      const result = await createUser(testMemberInput);

      expect(result.email).toEqual(testMemberInput.email);
      expect(result.name).toEqual(testMemberInput.name);
      expect(result.phone).toEqual(testMemberInput.phone);
      expect(result.is_admin).toBe(false);
      expect(result.cash_balance).toEqual(0);
      expect(result.is_active).toBe(true);
    });

    it('should save user to database', async () => {
      const result = await createUser(testMemberInput);

      const users = await db.select()
        .from(usersTable)
        .where(eq(usersTable.id, result.id))
        .execute();

      expect(users).toHaveLength(1);
      expect(users[0].email).toEqual(testMemberInput.email);
      expect(users[0].name).toEqual(testMemberInput.name);
      expect(parseFloat(users[0].cash_balance)).toEqual(0);
    });
  });

  describe('getAllUsers', () => {
    it('should return all users', async () => {
      await createUser(testAdminInput);
      await createUser(testMemberInput);

      const result = await getAllUsers();

      expect(result).toHaveLength(2);
      expect(result[0].email).toEqual(testAdminInput.email);
      expect(result[1].email).toEqual(testMemberInput.email);
      expect(typeof result[0].cash_balance).toBe('number');
      expect(typeof result[1].cash_balance).toBe('number');
    });

    it('should return empty array when no users exist', async () => {
      const result = await getAllUsers();
      expect(result).toHaveLength(0);
    });
  });

  describe('getUserById', () => {
    it('should return user when found', async () => {
      const createdUser = await createUser(testMemberInput);

      const result = await getUserById(createdUser.id);

      expect(result).not.toBeNull();
      expect(result?.id).toEqual(createdUser.id);
      expect(result?.email).toEqual(testMemberInput.email);
      expect(result?.name).toEqual(testMemberInput.name);
      expect(typeof result?.cash_balance).toBe('number');
    });

    it('should return null when user not found', async () => {
      const result = await getUserById(999);
      expect(result).toBeNull();
    });
  });

  describe('updateUser', () => {
    it('should update user fields', async () => {
      const createdUser = await createUser(testMemberInput);

      const updateInput: UpdateUserInput = {
        id: createdUser.id,
        name: 'Updated Name',
        email: 'updated@test.com',
        is_admin: true,
        is_active: false
      };

      const result = await updateUser(updateInput);

      expect(result.id).toEqual(createdUser.id);
      expect(result.name).toEqual('Updated Name');
      expect(result.email).toEqual('updated@test.com');
      expect(result.is_admin).toBe(true);
      expect(result.is_active).toBe(false);
    });

    it('should update only provided fields', async () => {
      const createdUser = await createUser(testMemberInput);

      const updateInput: UpdateUserInput = {
        id: createdUser.id,
        name: 'Only Name Updated'
      };

      const result = await updateUser(updateInput);

      expect(result.name).toEqual('Only Name Updated');
      expect(result.email).toEqual(testMemberInput.email); // Should remain unchanged
      expect(result.is_admin).toBe(false); // Should remain unchanged
    });

    it('should save changes to database', async () => {
      const createdUser = await createUser(testMemberInput);

      const updateInput: UpdateUserInput = {
        id: createdUser.id,
        name: 'Database Updated Name'
      };

      await updateUser(updateInput);

      const users = await db.select()
        .from(usersTable)
        .where(eq(usersTable.id, createdUser.id))
        .execute();

      expect(users[0].name).toEqual('Database Updated Name');
    });

    it('should throw error when user not found', async () => {
      const updateInput: UpdateUserInput = {
        id: 999,
        name: 'Non-existent User'
      };

      await expect(updateUser(updateInput)).rejects.toThrow(/User not found/i);
    });
  });

  describe('updateMemberProfile', () => {
    it('should update allowed member profile fields', async () => {
      const createdUser = await createUser(testMemberInput);

      const updateInput: UpdateMemberProfileInput = {
        id: createdUser.id,
        name: 'Member Updated Name',
        phone: '+1111111111',
        profile_photo_url: 'https://example.com/photo.jpg'
      };

      const result = await updateMemberProfile(updateInput);

      expect(result.name).toEqual('Member Updated Name');
      expect(result.phone).toEqual('+1111111111');
      expect(result.profile_photo_url).toEqual('https://example.com/photo.jpg');
      expect(result.email).toEqual(testMemberInput.email); // Should remain unchanged
      expect(result.is_admin).toEqual(testMemberInput.is_admin); // Should remain unchanged
    });

    it('should update only provided fields', async () => {
      const createdUser = await createUser(testMemberInput);

      const updateInput: UpdateMemberProfileInput = {
        id: createdUser.id,
        name: 'Only Name Updated'
      };

      const result = await updateMemberProfile(updateInput);

      expect(result.name).toEqual('Only Name Updated');
      expect(result.phone).toEqual(testMemberInput.phone); // Should remain unchanged
    });

    it('should throw error when user not found', async () => {
      const updateInput: UpdateMemberProfileInput = {
        id: 999,
        name: 'Non-existent User'
      };

      await expect(updateMemberProfile(updateInput)).rejects.toThrow(/User not found/i);
    });
  });

  describe('deleteUser', () => {
    it('should delete existing user', async () => {
      const createdUser = await createUser(testMemberInput);

      const result = await deleteUser(createdUser.id);

      expect(result).toBe(true);

      // Verify user was deleted from database
      const users = await db.select()
        .from(usersTable)
        .where(eq(usersTable.id, createdUser.id))
        .execute();

      expect(users).toHaveLength(0);
    });

    it('should return false when user not found', async () => {
      const result = await deleteUser(999);
      expect(result).toBe(false);
    });
  });

  describe('getActiveMembers', () => {
    it('should return only active non-admin users', async () => {
      const admin = await createUser(testAdminInput);
      const activeMember = await createUser(testMemberInput);
      
      // Create inactive member
      const inactiveMember = await createUser(testInactiveMemberInput);
      await updateUser({
        id: inactiveMember.id,
        is_active: false
      });

      const result = await getActiveMembers();

      expect(result).toHaveLength(1);
      expect(result[0].id).toEqual(activeMember.id);
      expect(result[0].is_admin).toBe(false);
      expect(result[0].is_active).toBe(true);
      expect(typeof result[0].cash_balance).toBe('number');
    });

    it('should return empty array when no active members exist', async () => {
      await createUser(testAdminInput); // Admin only

      const result = await getActiveMembers();
      expect(result).toHaveLength(0);
    });

    it('should exclude inactive members', async () => {
      const member1 = await createUser(testMemberInput);
      const member2 = await createUser({
        ...testInactiveMemberInput,
        email: 'member2@test.com'
      });

      // Make member2 inactive
      await updateUser({
        id: member2.id,
        is_active: false
      });

      const result = await getActiveMembers();

      expect(result).toHaveLength(1);
      expect(result[0].id).toEqual(member1.id);
    });

    it('should exclude admin users', async () => {
      await createUser(testAdminInput);
      await createUser(testMemberInput);

      const result = await getActiveMembers();

      expect(result).toHaveLength(1);
      expect(result[0].is_admin).toBe(false);
      expect(result[0].email).toEqual(testMemberInput.email);
    });
  });
});
import { db } from '../db';
import { usersTable } from '../db/schema';
import { type User, type CreateUserInput, type UpdateUserInput, type UpdateMemberProfileInput } from '../schema';
import { eq, and } from 'drizzle-orm';

export async function getAllUsers(): Promise<User[]> {
  try {
    const results = await db.select()
      .from(usersTable)
      .execute();

    return results.map(user => ({
      ...user,
      cash_balance: parseFloat(user.cash_balance)
    }));
  } catch (error) {
    console.error('Failed to get all users:', error);
    throw error;
  }
}

export async function getUserById(id: number): Promise<User | null> {
  try {
    const results = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, id))
      .execute();

    if (results.length === 0) {
      return null;
    }

    const user = results[0];
    return {
      ...user,
      cash_balance: parseFloat(user.cash_balance)
    };
  } catch (error) {
    console.error('Failed to get user by ID:', error);
    throw error;
  }
}

export async function createUser(input: CreateUserInput): Promise<User> {
  try {
    // Simple password hashing (in production, use bcrypt or similar)
    const password_hash = `hashed_${input.password}`;

    const results = await db.insert(usersTable)
      .values({
        email: input.email,
        password_hash,
        name: input.name,
        phone: input.phone,
        is_admin: input.is_admin,
        cash_balance: '0.00',
        is_active: true
      })
      .returning()
      .execute();

    const user = results[0];
    return {
      ...user,
      cash_balance: parseFloat(user.cash_balance)
    };
  } catch (error) {
    console.error('Failed to create user:', error);
    throw error;
  }
}

export async function updateUser(input: UpdateUserInput): Promise<User> {
  try {
    // Build update object with only provided fields
    const updateData: Record<string, any> = {
      updated_at: new Date()
    };

    if (input.email !== undefined) updateData['email'] = input.email;
    if (input.name !== undefined) updateData['name'] = input.name;
    if (input.phone !== undefined) updateData['phone'] = input.phone;
    if (input.is_admin !== undefined) updateData['is_admin'] = input.is_admin;
    if (input.profile_photo_url !== undefined) updateData['profile_photo_url'] = input.profile_photo_url;
    if (input.is_active !== undefined) updateData['is_active'] = input.is_active;

    const results = await db.update(usersTable)
      .set(updateData)
      .where(eq(usersTable.id, input.id))
      .returning()
      .execute();

    if (results.length === 0) {
      throw new Error('User not found');
    }

    const user = results[0];
    return {
      ...user,
      cash_balance: parseFloat(user.cash_balance)
    };
  } catch (error) {
    console.error('Failed to update user:', error);
    throw error;
  }
}

export async function updateMemberProfile(input: UpdateMemberProfileInput): Promise<User> {
  try {
    // Build update object with only allowed fields for member self-update
    const updateData: Record<string, any> = {
      updated_at: new Date()
    };

    if (input.name !== undefined) updateData['name'] = input.name;
    if (input.phone !== undefined) updateData['phone'] = input.phone;
    if (input.profile_photo_url !== undefined) updateData['profile_photo_url'] = input.profile_photo_url;

    const results = await db.update(usersTable)
      .set(updateData)
      .where(eq(usersTable.id, input.id))
      .returning()
      .execute();

    if (results.length === 0) {
      throw new Error('User not found');
    }

    const user = results[0];
    return {
      ...user,
      cash_balance: parseFloat(user.cash_balance)
    };
  } catch (error) {
    console.error('Failed to update member profile:', error);
    throw error;
  }
}

export async function deleteUser(id: number): Promise<boolean> {
  try {
    const results = await db.delete(usersTable)
      .where(eq(usersTable.id, id))
      .returning()
      .execute();

    return results.length > 0;
  } catch (error) {
    console.error('Failed to delete user:', error);
    throw error;
  }
}

export async function getActiveMembers(): Promise<User[]> {
  try {
    const results = await db.select()
      .from(usersTable)
      .where(and(
        eq(usersTable.is_active, true),
        eq(usersTable.is_admin, false)
      ))
      .execute();

    return results.map(user => ({
      ...user,
      cash_balance: parseFloat(user.cash_balance)
    }));
  } catch (error) {
    console.error('Failed to get active members:', error);
    throw error;
  }
}
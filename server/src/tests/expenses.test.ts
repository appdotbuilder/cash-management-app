import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, expensesTable } from '../db/schema';
import { type CreateExpenseInput, type UpdateExpenseInput } from '../schema';
import {
  createExpense,
  getAllExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
  getExpensesByMonth,
  getLatestExpense
} from '../handlers/expenses';
import { eq } from 'drizzle-orm';

// Test data
const adminUser = {
  email: 'admin@test.com',
  password_hash: 'hashedpassword',
  name: 'Admin User',
  phone: '+1234567890',
  is_admin: true,
  cash_balance: '0',
  is_active: true
};

const memberUser = {
  email: 'member@test.com',
  password_hash: 'hashedpassword',
  name: 'Member User',
  phone: '+1234567891',
  is_admin: false,
  cash_balance: '0',
  is_active: true
};

const testExpenseInput: CreateExpenseInput = {
  category: 'operational',
  amount: 150.75,
  description: 'Office supplies purchase',
  expense_date: new Date('2024-01-15'),
  recorded_by: 1 // Will be set to actual admin ID in tests
};

describe('expenses handlers', () => {
  let adminId: number;
  let memberId: number;

  beforeEach(async () => {
    await createDB();
    
    // Create test users
    const adminResult = await db.insert(usersTable)
      .values(adminUser)
      .returning()
      .execute();
    adminId = adminResult[0].id;

    const memberResult = await db.insert(usersTable)
      .values(memberUser)
      .returning()
      .execute();
    memberId = memberResult[0].id;
  });

  afterEach(resetDB);

  describe('createExpense', () => {
    it('should create an expense successfully', async () => {
      const input = { ...testExpenseInput, recorded_by: adminId };
      const result = await createExpense(input);

      expect(result.id).toBeDefined();
      expect(result.category).toEqual('operational');
      expect(result.amount).toEqual(150.75);
      expect(typeof result.amount).toEqual('number');
      expect(result.description).toEqual('Office supplies purchase');
      expect(result.expense_date).toEqual(input.expense_date);
      expect(result.recorded_by).toEqual(adminId);
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should save expense to database correctly', async () => {
      const input = { ...testExpenseInput, recorded_by: adminId };
      const result = await createExpense(input);

      const expenses = await db.select()
        .from(expensesTable)
        .where(eq(expensesTable.id, result.id))
        .execute();

      expect(expenses).toHaveLength(1);
      expect(expenses[0].category).toEqual('operational');
      expect(parseFloat(expenses[0].amount)).toEqual(150.75);
      expect(expenses[0].description).toEqual('Office supplies purchase');
      expect(expenses[0].recorded_by).toEqual(adminId);
    });

    it('should throw error when recorder does not exist', async () => {
      const input = { ...testExpenseInput, recorded_by: 999 };
      
      await expect(createExpense(input)).rejects.toThrow(/recorder user not found/i);
    });

    it('should throw error when recorder is not admin', async () => {
      const input = { ...testExpenseInput, recorded_by: memberId };
      
      await expect(createExpense(input)).rejects.toThrow(/only admin users can record expenses/i);
    });

    it('should handle different expense categories', async () => {
      const categories = ['maintenance', 'event', 'charity', 'emergency', 'other'] as const;
      
      for (const category of categories) {
        const input = { ...testExpenseInput, category, recorded_by: adminId };
        const result = await createExpense(input);
        
        expect(result.category).toEqual(category);
      }
    });
  });

  describe('getAllExpenses', () => {
    it('should return empty array when no expenses exist', async () => {
      const result = await getAllExpenses();
      expect(result).toEqual([]);
    });

    it('should return all expenses ordered by creation date', async () => {
      // Create multiple expenses
      const expense1 = await createExpense({ ...testExpenseInput, recorded_by: adminId, description: 'First expense' });
      const expense2 = await createExpense({ ...testExpenseInput, recorded_by: adminId, description: 'Second expense', amount: 200.50 });

      const result = await getAllExpenses();

      expect(result).toHaveLength(2);
      expect(result[0].description).toEqual('Second expense'); // Most recent first
      expect(result[1].description).toEqual('First expense');
      expect(typeof result[0].amount).toEqual('number');
      expect(typeof result[1].amount).toEqual('number');
    });

    it('should convert numeric amounts correctly', async () => {
      await createExpense({ ...testExpenseInput, recorded_by: adminId, amount: 99.99 });
      
      const result = await getAllExpenses();
      
      expect(result[0].amount).toEqual(99.99);
      expect(typeof result[0].amount).toEqual('number');
    });
  });

  describe('getExpenseById', () => {
    it('should return null for non-existent expense', async () => {
      const result = await getExpenseById(999);
      expect(result).toBeNull();
    });

    it('should return expense by ID correctly', async () => {
      const created = await createExpense({ ...testExpenseInput, recorded_by: adminId });
      const result = await getExpenseById(created.id);

      expect(result).not.toBeNull();
      expect(result!.id).toEqual(created.id);
      expect(result!.category).toEqual('operational');
      expect(result!.amount).toEqual(150.75);
      expect(typeof result!.amount).toEqual('number');
      expect(result!.description).toEqual('Office supplies purchase');
    });
  });

  describe('updateExpense', () => {
    let expenseId: number;

    beforeEach(async () => {
      const created = await createExpense({ ...testExpenseInput, recorded_by: adminId });
      expenseId = created.id;
    });

    it('should update expense successfully', async () => {
      const input: UpdateExpenseInput = {
        id: expenseId,
        category: 'maintenance',
        amount: 250.00,
        description: 'Updated description'
      };

      const result = await updateExpense(input);

      expect(result.id).toEqual(expenseId);
      expect(result.category).toEqual('maintenance');
      expect(result.amount).toEqual(250.00);
      expect(typeof result.amount).toEqual('number');
      expect(result.description).toEqual('Updated description');
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should update only specified fields', async () => {
      const input: UpdateExpenseInput = {
        id: expenseId,
        amount: 300.50
      };

      const result = await updateExpense(input);

      expect(result.amount).toEqual(300.50);
      expect(result.category).toEqual('operational'); // Should remain unchanged
      expect(result.description).toEqual('Office supplies purchase'); // Should remain unchanged
    });

    it('should throw error for non-existent expense', async () => {
      const input: UpdateExpenseInput = {
        id: 999,
        amount: 100.00
      };

      await expect(updateExpense(input)).rejects.toThrow(/expense not found/i);
    });

    it('should save updated expense to database', async () => {
      const input: UpdateExpenseInput = {
        id: expenseId,
        category: 'event',
        amount: 500.25
      };

      await updateExpense(input);

      const expenses = await db.select()
        .from(expensesTable)
        .where(eq(expensesTable.id, expenseId))
        .execute();

      expect(expenses[0].category).toEqual('event');
      expect(parseFloat(expenses[0].amount)).toEqual(500.25);
    });
  });

  describe('deleteExpense', () => {
    it('should delete expense successfully', async () => {
      const created = await createExpense({ ...testExpenseInput, recorded_by: adminId });
      const result = await deleteExpense(created.id);

      expect(result).toBe(true);

      // Verify expense is deleted from database
      const expenses = await db.select()
        .from(expensesTable)
        .where(eq(expensesTable.id, created.id))
        .execute();

      expect(expenses).toHaveLength(0);
    });

    it('should return false for non-existent expense', async () => {
      const result = await deleteExpense(999);
      expect(result).toBe(false);
    });
  });

  describe('getExpensesByMonth', () => {
    beforeEach(async () => {
      // Create expenses in different months
      await createExpense({
        ...testExpenseInput,
        recorded_by: adminId,
        expense_date: new Date('2024-01-15'),
        description: 'January expense 1',
        amount: 100.00
      });

      await createExpense({
        ...testExpenseInput,
        recorded_by: adminId,
        expense_date: new Date('2024-01-25'),
        description: 'January expense 2',
        amount: 200.00
      });

      await createExpense({
        ...testExpenseInput,
        recorded_by: adminId,
        expense_date: new Date('2024-02-10'),
        description: 'February expense',
        amount: 300.00
      });
    });

    it('should return expenses for specific month', async () => {
      const result = await getExpensesByMonth(2024, 1); // January 2024

      expect(result).toHaveLength(2);
      expect(result[0].description).toEqual('January expense 2'); // Most recent first
      expect(result[1].description).toEqual('January expense 1');
      expect(typeof result[0].amount).toEqual('number');
    });

    it('should return empty array for month with no expenses', async () => {
      const result = await getExpensesByMonth(2024, 3); // March 2024

      expect(result).toEqual([]);
    });

    it('should handle different years correctly', async () => {
      await createExpense({
        ...testExpenseInput,
        recorded_by: adminId,
        expense_date: new Date('2025-01-15'),
        description: '2025 expense'
      });

      const result2024 = await getExpensesByMonth(2024, 1);
      const result2025 = await getExpensesByMonth(2025, 1);

      expect(result2024).toHaveLength(2);
      expect(result2025).toHaveLength(1);
      expect(result2025[0].description).toEqual('2025 expense');
    });
  });

  describe('getLatestExpense', () => {
    it('should return null when no expenses exist', async () => {
      const result = await getLatestExpense();
      expect(result).toBeNull();
    });

    it('should return most recent expense', async () => {
      const expense1 = await createExpense({ ...testExpenseInput, recorded_by: adminId, description: 'First' });
      const expense2 = await createExpense({ ...testExpenseInput, recorded_by: adminId, description: 'Latest' });

      const result = await getLatestExpense();

      expect(result).not.toBeNull();
      expect(result!.id).toEqual(expense2.id);
      expect(result!.description).toEqual('Latest');
      expect(typeof result!.amount).toEqual('number');
    });

    it('should convert numeric amount correctly', async () => {
      await createExpense({ ...testExpenseInput, recorded_by: adminId, amount: 123.45 });

      const result = await getLatestExpense();

      expect(result!.amount).toEqual(123.45);
      expect(typeof result!.amount).toEqual('number');
    });
  });
});
import { db } from '../db';
import { expensesTable, usersTable } from '../db/schema';
import { type Expense, type CreateExpenseInput, type UpdateExpenseInput } from '../schema';
import { eq, desc, and, gte, lt } from 'drizzle-orm';

export async function createExpense(input: CreateExpenseInput): Promise<Expense> {
  try {
    // Verify that the recorder exists and is an admin
    const recorder = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, input.recorded_by))
      .limit(1)
      .execute();

    if (recorder.length === 0) {
      throw new Error('Recorder user not found');
    }

    if (!recorder[0].is_admin) {
      throw new Error('Only admin users can record expenses');
    }

    // Insert expense record
    const result = await db.insert(expensesTable)
      .values({
        category: input.category,
        amount: input.amount.toString(), // Convert number to string for numeric column
        description: input.description,
        expense_date: input.expense_date,
        recorded_by: input.recorded_by
      })
      .returning()
      .execute();

    // Convert numeric fields back to numbers before returning
    const expense = result[0];
    return {
      ...expense,
      amount: parseFloat(expense.amount) // Convert string back to number
    };
  } catch (error) {
    console.error('Expense creation failed:', error);
    throw error;
  }
}

export async function getAllExpenses(): Promise<Expense[]> {
  try {
    const expenses = await db.select()
      .from(expensesTable)
      .orderBy(desc(expensesTable.created_at))
      .execute();

    // Convert numeric fields back to numbers before returning
    return expenses.map(expense => ({
      ...expense,
      amount: parseFloat(expense.amount)
    }));
  } catch (error) {
    console.error('Failed to fetch expenses:', error);
    throw error;
  }
}

export async function getExpenseById(id: number): Promise<Expense | null> {
  try {
    const expenses = await db.select()
      .from(expensesTable)
      .where(eq(expensesTable.id, id))
      .limit(1)
      .execute();

    if (expenses.length === 0) {
      return null;
    }

    // Convert numeric fields back to numbers before returning
    const expense = expenses[0];
    return {
      ...expense,
      amount: parseFloat(expense.amount)
    };
  } catch (error) {
    console.error('Failed to fetch expense by ID:', error);
    throw error;
  }
}

export async function updateExpense(input: UpdateExpenseInput): Promise<Expense> {
  try {
    // Check if expense exists
    const existingExpense = await getExpenseById(input.id);
    if (!existingExpense) {
      throw new Error('Expense not found');
    }

    // Build update values, converting numeric fields
    const updateValues: any = {};
    
    if (input.category !== undefined) {
      updateValues.category = input.category;
    }
    
    if (input.amount !== undefined) {
      updateValues.amount = input.amount.toString(); // Convert number to string
    }
    
    if (input.description !== undefined) {
      updateValues.description = input.description;
    }
    
    if (input.expense_date !== undefined) {
      updateValues.expense_date = input.expense_date;
    }

    // Always update the updated_at timestamp
    updateValues.updated_at = new Date();

    const result = await db.update(expensesTable)
      .set(updateValues)
      .where(eq(expensesTable.id, input.id))
      .returning()
      .execute();

    // Convert numeric fields back to numbers before returning
    const expense = result[0];
    return {
      ...expense,
      amount: parseFloat(expense.amount)
    };
  } catch (error) {
    console.error('Expense update failed:', error);
    throw error;
  }
}

export async function deleteExpense(id: number): Promise<boolean> {
  try {
    const result = await db.delete(expensesTable)
      .where(eq(expensesTable.id, id))
      .returning()
      .execute();

    return result.length > 0;
  } catch (error) {
    console.error('Expense deletion failed:', error);
    throw error;
  }
}

export async function getExpensesByMonth(year: number, month: number): Promise<Expense[]> {
  try {
    // Create date range for the specified month
    const startDate = new Date(year, month - 1, 1); // month - 1 because JS months are 0-indexed
    const endDate = new Date(year, month, 1); // Start of next month

    const expenses = await db.select()
      .from(expensesTable)
      .where(and(
        gte(expensesTable.expense_date, startDate),
        lt(expensesTable.expense_date, endDate)
      ))
      .orderBy(desc(expensesTable.expense_date))
      .execute();

    // Convert numeric fields back to numbers before returning
    return expenses.map(expense => ({
      ...expense,
      amount: parseFloat(expense.amount)
    }));
  } catch (error) {
    console.error('Failed to fetch expenses by month:', error);
    throw error;
  }
}

export async function getLatestExpense(): Promise<Expense | null> {
  try {
    const expenses = await db.select()
      .from(expensesTable)
      .orderBy(desc(expensesTable.created_at))
      .limit(1)
      .execute();

    if (expenses.length === 0) {
      return null;
    }

    // Convert numeric fields back to numbers before returning
    const expense = expenses[0];
    return {
      ...expense,
      amount: parseFloat(expense.amount)
    };
  } catch (error) {
    console.error('Failed to fetch latest expense:', error);
    throw error;
  }
}
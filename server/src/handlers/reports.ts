import { db } from '../db';
import { usersTable, paymentsTable, expensesTable } from '../db/schema';
import { type MonthlyReportInput, type MonthlyReport, type ChartData } from '../schema';
import { eq, and, gte, lte, sum, count, sql, desc, SQL } from 'drizzle-orm';

export async function generateMonthlyReport(input: MonthlyReportInput): Promise<MonthlyReport> {
  try {
    const { year, month } = input;
    
    // Create date range for the month
    const startDate = new Date(year, month - 1, 1); // month is 0-indexed
    const endDate = new Date(year, month, 0, 23, 59, 59, 999); // Last day of month
    const paymentMonth = `${year}-${month.toString().padStart(2, '0')}`;
    
    // Get total income for the month from payments
    const incomeResult = await db
      .select({ 
        total: sum(paymentsTable.amount),
        count: count(paymentsTable.id)
      })
      .from(paymentsTable)
      .where(eq(paymentsTable.payment_month, paymentMonth))
      .execute();
    
    const totalIncome = parseFloat(incomeResult[0]?.total || '0');
    const paymentsCount = incomeResult[0]?.count || 0;
    
    // Get total expenses for the month
    const expenseResult = await db
      .select({ 
        total: sum(expensesTable.amount),
        count: count(expensesTable.id)
      })
      .from(expensesTable)
      .where(
        and(
          gte(expensesTable.expense_date, startDate),
          lte(expensesTable.expense_date, endDate)
        )
      )
      .execute();
    
    const totalExpenses = parseFloat(expenseResult[0]?.total || '0');
    const expensesCount = expenseResult[0]?.count || 0;
    
    // Calculate net cash flow
    const netCashFlow = totalIncome - totalExpenses;
    
    // Get overdue members (active non-admin users who haven't paid for this month)
    const allActiveMembers = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        phone: usersTable.phone
      })
      .from(usersTable)
      .where(
        and(
          eq(usersTable.is_active, true),
          eq(usersTable.is_admin, false)
        )
      )
      .execute();
    
    // Get members who have paid for this month
    const paidMembers = await db
      .select({ member_id: paymentsTable.member_id })
      .from(paymentsTable)
      .where(eq(paymentsTable.payment_month, paymentMonth))
      .execute();
    
    const paidMemberIds = new Set(paidMembers.map(p => p.member_id));
    
    // Find overdue members
    const overdueMembers = allActiveMembers
      .filter(member => !paidMemberIds.has(member.id))
      .map(member => ({
        id: member.id,
        name: member.name,
        phone: member.phone
      }));
    
    return {
      year,
      month,
      total_income: totalIncome,
      total_expenses: totalExpenses,
      net_cash_flow: netCashFlow,
      payments_count: paymentsCount,
      expenses_count: expensesCount,
      overdue_members: overdueMembers
    };
  } catch (error) {
    console.error('Monthly report generation failed:', error);
    throw error;
  }
}

export async function getIncomeExpenseChartData(months: number = 6): Promise<ChartData> {
  try {
    const labels: string[] = [];
    const incomeData: number[] = [];
    const expenseData: number[] = [];
    
    // Generate date ranges for the last N months
    const currentDate = new Date();
    
    for (let i = months - 1; i >= 0; i--) {
      const targetDate = new Date(currentDate.getFullYear(), currentDate.getMonth() - i, 1);
      const year = targetDate.getFullYear();
      const month = targetDate.getMonth() + 1; // getMonth() is 0-indexed
      
      const startDate = new Date(year, month - 1, 1);
      const endDate = new Date(year, month, 0, 23, 59, 59, 999);
      const paymentMonth = `${year}-${month.toString().padStart(2, '0')}`;
      
      // Add label for this month
      labels.push(`${year}-${month.toString().padStart(2, '0')}`);
      
      // Get income for this month
      const incomeResult = await db
        .select({ total: sum(paymentsTable.amount) })
        .from(paymentsTable)
        .where(eq(paymentsTable.payment_month, paymentMonth))
        .execute();
      
      const monthlyIncome = parseFloat(incomeResult[0]?.total || '0');
      incomeData.push(monthlyIncome);
      
      // Get expenses for this month
      const expenseResult = await db
        .select({ total: sum(expensesTable.amount) })
        .from(expensesTable)
        .where(
          and(
            gte(expensesTable.expense_date, startDate),
            lte(expensesTable.expense_date, endDate)
          )
        )
        .execute();
      
      const monthlyExpenses = parseFloat(expenseResult[0]?.total || '0');
      expenseData.push(monthlyExpenses);
    }
    
    return {
      labels,
      income_data: incomeData,
      expense_data: expenseData
    };
  } catch (error) {
    console.error('Chart data generation failed:', error);
    throw error;
  }
}

export async function getOverdueReport(): Promise<{ id: number; name: string; phone: string | null; months_overdue: number }[]> {
  try {
    // Get all active non-admin members
    const allActiveMembers = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        phone: usersTable.phone
      })
      .from(usersTable)
      .where(
        and(
          eq(usersTable.is_active, true),
          eq(usersTable.is_admin, false)
        )
      )
      .execute();
    
    const overdueReport: { id: number; name: string; phone: string | null; months_overdue: number }[] = [];
    
    // Calculate how many months each member is overdue
    for (const member of allActiveMembers) {
      // Get all payments for this member, ordered by payment month desc
      const payments = await db
        .select({ payment_month: paymentsTable.payment_month })
        .from(paymentsTable)
        .where(eq(paymentsTable.member_id, member.id))
        .orderBy(desc(paymentsTable.payment_month))
        .execute();
      
      // Calculate months overdue
      let monthsOverdue = 0;
      const currentDate = new Date();
      const currentYear = currentDate.getFullYear();
      const currentMonth = currentDate.getMonth() + 1; // getMonth() is 0-indexed
      
      // Check each month from current month backwards
      const paidMonths = new Set(payments.map(p => p.payment_month));
      
      for (let i = 0; i < 12; i++) { // Check up to 12 months back
        const checkDate = new Date(currentYear, currentMonth - 1 - i, 1);
        const checkYear = checkDate.getFullYear();
        const checkMonth = checkDate.getMonth() + 1;
        const checkMonthStr = `${checkYear}-${checkMonth.toString().padStart(2, '0')}`;
        
        if (!paidMonths.has(checkMonthStr)) {
          monthsOverdue++;
        } else {
          // Found a paid month, stop counting
          break;
        }
      }
      
      // Only include members who are actually overdue
      if (monthsOverdue > 0) {
        overdueReport.push({
          id: member.id,
          name: member.name,
          phone: member.phone,
          months_overdue: monthsOverdue
        });
      }
    }
    
    // Sort by months overdue (most overdue first)
    return overdueReport.sort((a, b) => b.months_overdue - a.months_overdue);
  } catch (error) {
    console.error('Overdue report generation failed:', error);
    throw error;
  }
}

export async function getExpensesByCategory(year: number, month: number): Promise<{ category: string; total: number }[]> {
  try {
    // Create date range for the month
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59, 999);
    
    // Get expenses grouped by category for the specified month
    const expensesByCategory = await db
      .select({
        category: expensesTable.category,
        total: sum(expensesTable.amount)
      })
      .from(expensesTable)
      .where(
        and(
          gte(expensesTable.expense_date, startDate),
          lte(expensesTable.expense_date, endDate)
        )
      )
      .groupBy(expensesTable.category)
      .orderBy(desc(sum(expensesTable.amount)))
      .execute();
    
    // Convert numeric strings to numbers and ensure proper typing
    return expensesByCategory.map(expense => ({
      category: expense.category,
      total: parseFloat(expense.total || '0')
    }));
  } catch (error) {
    console.error('Expenses by category generation failed:', error);
    throw error;
  }
}
import { db } from '../db';
import { usersTable, paymentsTable, expensesTable, notificationsTable } from '../db/schema';
import { type AdminDashboardSummary, type MemberDashboardSummary } from '../schema';
import { sum, count, eq, and, gte, isNull, or, desc } from 'drizzle-orm';
import { sql } from 'drizzle-orm';

export async function getAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  try {
    // Get current month start and end dates
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const currentMonthString = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Get total cash collected (sum of all member cash balances)
    const cashResult = await db
      .select({
        total: sum(usersTable.cash_balance)
      })
      .from(usersTable)
      .where(eq(usersTable.is_active, true))
      .execute();

    const total_cash_collected = parseFloat(cashResult[0]?.total || '0');

    // Get active members count
    const membersResult = await db
      .select({
        count: count()
      })
      .from(usersTable)
      .where(and(
        eq(usersTable.is_active, true),
        eq(usersTable.is_admin, false)
      ))
      .execute();

    const active_members_count = membersResult[0]?.count || 0;

    // Get current month income (sum of payments)
    const incomeResult = await db
      .select({
        total: sum(paymentsTable.amount)
      })
      .from(paymentsTable)
      .where(eq(paymentsTable.payment_month, currentMonthString))
      .execute();

    const current_month_income = parseFloat(incomeResult[0]?.total || '0');

    // Get current month expenses
    const expensesResult = await db
      .select({
        total: sum(expensesTable.amount)
      })
      .from(expensesTable)
      .where(and(
        gte(expensesTable.expense_date, currentMonthStart),
        sql`${expensesTable.expense_date} < ${nextMonthStart}`
      ))
      .execute();

    const current_month_expenses = parseFloat(expensesResult[0]?.total || '0');

    // Get overdue members count (active members who haven't paid current month)
    const paidMembersResult = await db
      .select({
        member_id: paymentsTable.member_id
      })
      .from(paymentsTable)
      .where(eq(paymentsTable.payment_month, currentMonthString))
      .execute();

    const paidMemberIds = paidMembersResult.map(p => p.member_id);

    let overdue_members_count = 0;
    if (paidMemberIds.length === 0) {
      overdue_members_count = active_members_count;
    } else {
      const overdueResult = await db
        .select({
          count: count()
        })
        .from(usersTable)
        .where(and(
          eq(usersTable.is_active, true),
          eq(usersTable.is_admin, false),
          sql`${usersTable.id} NOT IN (${paidMemberIds.join(',')})`
        ))
        .execute();

      overdue_members_count = overdueResult[0]?.count || 0;
    }

    return {
      total_cash_collected,
      active_members_count,
      current_month_income,
      current_month_expenses,
      overdue_members_count
    };
  } catch (error) {
    console.error('Admin dashboard summary failed:', error);
    throw error;
  }
}

export async function getMemberDashboardSummary(memberId: number): Promise<MemberDashboardSummary> {
  try {
    // Get current month string
    const now = new Date();
    const currentMonthString = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // Check current month payment status
    const paymentResult = await db
      .select()
      .from(paymentsTable)
      .where(and(
        eq(paymentsTable.member_id, memberId),
        eq(paymentsTable.payment_month, currentMonthString)
      ))
      .execute();

    const current_month_payment_status = paymentResult.length > 0;

    // Get total organization cash
    const total_organization_cash = await getTotalOrganizationCash();

    // Get latest expense
    const latestExpenseResult = await db
      .select()
      .from(expensesTable)
      .orderBy(desc(expensesTable.created_at))
      .limit(1)
      .execute();

    const latest_expense = latestExpenseResult.length > 0 
      ? {
          ...latestExpenseResult[0],
          amount: parseFloat(latestExpenseResult[0].amount)
        }
      : null;

    // Get unread notifications count (both targeted and broadcast)
    const notificationsResult = await db
      .select({
        count: count()
      })
      .from(notificationsTable)
      .where(and(
        eq(notificationsTable.is_read, false),
        or(
          eq(notificationsTable.target_user_id, memberId),
          isNull(notificationsTable.target_user_id)
        )
      ))
      .execute();

    const unread_notifications_count = notificationsResult[0]?.count || 0;

    return {
      current_month_payment_status,
      total_organization_cash,
      latest_expense,
      unread_notifications_count
    };
  } catch (error) {
    console.error('Member dashboard summary failed:', error);
    throw error;
  }
}

export async function getTotalOrganizationCash(): Promise<number> {
  try {
    const result = await db
      .select({
        total: sum(usersTable.cash_balance)
      })
      .from(usersTable)
      .where(eq(usersTable.is_active, true))
      .execute();

    return parseFloat(result[0]?.total || '0');
  } catch (error) {
    console.error('Get total organization cash failed:', error);
    throw error;
  }
}
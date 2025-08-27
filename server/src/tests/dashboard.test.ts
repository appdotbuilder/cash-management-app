import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, paymentsTable, expensesTable, notificationsTable } from '../db/schema';
import { getAdminDashboardSummary, getMemberDashboardSummary, getTotalOrganizationCash } from '../handlers/dashboard';

describe('Dashboard Handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Test data setup
  const createTestUsers = async () => {
    const users = await db.insert(usersTable)
      .values([
        {
          email: 'admin@test.com',
          password_hash: 'hash123',
          name: 'Admin User',
          phone: '1234567890',
          is_admin: true,
          cash_balance: '1000.00',
          is_active: true
        },
        {
          email: 'member1@test.com',
          password_hash: 'hash123',
          name: 'Member One',
          phone: '1234567891',
          is_admin: false,
          cash_balance: '500.50',
          is_active: true
        },
        {
          email: 'member2@test.com',
          password_hash: 'hash123',
          name: 'Member Two',
          phone: '1234567892',
          is_admin: false,
          cash_balance: '750.25',
          is_active: true
        },
        {
          email: 'inactive@test.com',
          password_hash: 'hash123',
          name: 'Inactive Member',
          phone: '1234567893',
          is_admin: false,
          cash_balance: '200.00',
          is_active: false
        }
      ])
      .returning()
      .execute();

    return {
      admin: users[0],
      member1: users[1],
      member2: users[2],
      inactive: users[3]
    };
  };

  describe('getTotalOrganizationCash', () => {
    it('should calculate total cash from active users only', async () => {
      const users = await createTestUsers();

      const totalCash = await getTotalOrganizationCash();

      // Should sum: 1000.00 (admin) + 500.50 (member1) + 750.25 (member2) = 2250.75
      // Inactive member (200.00) should not be included
      expect(totalCash).toBe(2250.75);
    });

    it('should return 0 when no active users exist', async () => {
      const totalCash = await getTotalOrganizationCash();
      expect(totalCash).toBe(0);
    });

    it('should handle numeric precision correctly', async () => {
      await db.insert(usersTable)
        .values({
          email: 'test@test.com',
          password_hash: 'hash123',
          name: 'Test User',
          phone: '1234567890',
          is_admin: false,
          cash_balance: '123.45',
          is_active: true
        })
        .execute();

      const totalCash = await getTotalOrganizationCash();
      expect(totalCash).toBe(123.45);
      expect(typeof totalCash).toBe('number');
    });
  });

  describe('getAdminDashboardSummary', () => {
    it('should return comprehensive dashboard summary', async () => {
      const users = await createTestUsers();
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

      // Add current month payment for member1
      await db.insert(paymentsTable)
        .values({
          member_id: users.member1.id,
          amount: '100.00',
          payment_month: currentMonth,
          paid_at: new Date(),
          recorded_by: users.admin.id
        })
        .execute();

      // Add current month expense
      await db.insert(expensesTable)
        .values({
          category: 'operational',
          amount: '50.75',
          description: 'Test expense',
          expense_date: new Date(),
          recorded_by: users.admin.id
        })
        .execute();

      const summary = await getAdminDashboardSummary();

      expect(summary.total_cash_collected).toBe(2250.75); // Sum of active users
      expect(summary.active_members_count).toBe(2); // member1 and member2 (admin not counted)
      expect(summary.current_month_income).toBe(100.00); // Payment from member1
      expect(summary.current_month_expenses).toBe(50.75); // Expense added
      expect(summary.overdue_members_count).toBe(1); // member2 hasn't paid
    });

    it('should handle empty data correctly', async () => {
      const summary = await getAdminDashboardSummary();

      expect(summary.total_cash_collected).toBe(0);
      expect(summary.active_members_count).toBe(0);
      expect(summary.current_month_income).toBe(0);
      expect(summary.current_month_expenses).toBe(0);
      expect(summary.overdue_members_count).toBe(0);
    });

    it('should count all members as overdue when no payments exist', async () => {
      await createTestUsers();

      const summary = await getAdminDashboardSummary();
      expect(summary.overdue_members_count).toBe(2); // Both active members are overdue
    });

    it('should exclude inactive users from calculations', async () => {
      const users = await createTestUsers();
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

      // Add payment for inactive user (should not affect income)
      await db.insert(paymentsTable)
        .values({
          member_id: users.inactive.id,
          amount: '50.00',
          payment_month: currentMonth,
          paid_at: new Date(),
          recorded_by: users.admin.id
        })
        .execute();

      const summary = await getAdminDashboardSummary();

      expect(summary.total_cash_collected).toBe(2250.75); // Inactive user excluded
      expect(summary.active_members_count).toBe(2); // Inactive user excluded
      expect(summary.current_month_income).toBe(50.00); // Payment still counted in income
      expect(summary.overdue_members_count).toBe(2); // Both active members still overdue
    });
  });

  describe('getMemberDashboardSummary', () => {
    it('should return member dashboard with payment status', async () => {
      const users = await createTestUsers();
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

      // Add current month payment for member1
      await db.insert(paymentsTable)
        .values({
          member_id: users.member1.id,
          amount: '100.00',
          payment_month: currentMonth,
          paid_at: new Date(),
          recorded_by: users.admin.id
        })
        .execute();

      // Add latest expense
      await db.insert(expensesTable)
        .values({
          category: 'operational',
          amount: '75.50',
          description: 'Latest expense',
          expense_date: new Date(),
          recorded_by: users.admin.id
        })
        .execute();

      // Add unread notifications (broadcast and targeted)
      await db.insert(notificationsTable)
        .values([
          {
            type: 'news_announcement',
            title: 'Broadcast News',
            message: 'Test broadcast',
            target_user_id: null, // Broadcast
            created_by: users.admin.id,
            is_read: false
          },
          {
            type: 'payment_reminder',
            title: 'Payment Due',
            message: 'Your payment is due',
            target_user_id: users.member1.id,
            created_by: users.admin.id,
            is_read: false
          }
        ])
        .execute();

      const summary = await getMemberDashboardSummary(users.member1.id);

      expect(summary.current_month_payment_status).toBe(true); // Paid this month
      expect(summary.total_organization_cash).toBe(2250.75); // Total org cash
      expect(summary.latest_expense).toBeDefined();
      expect(summary.latest_expense?.amount).toBe(75.50);
      expect(summary.latest_expense?.description).toBe('Latest expense');
      expect(summary.unread_notifications_count).toBe(2); // 1 broadcast + 1 targeted
    });

    it('should handle member with no payments', async () => {
      const users = await createTestUsers();

      const summary = await getMemberDashboardSummary(users.member2.id);

      expect(summary.current_month_payment_status).toBe(false);
      expect(summary.total_organization_cash).toBe(2250.75);
      expect(summary.latest_expense).toBeNull();
      expect(summary.unread_notifications_count).toBe(0);
    });

    it('should count only unread notifications', async () => {
      const users = await createTestUsers();

      await db.insert(notificationsTable)
        .values([
          {
            type: 'news_announcement',
            title: 'Read News',
            message: 'Already read',
            target_user_id: users.member1.id,
            created_by: users.admin.id,
            is_read: true // Already read
          },
          {
            type: 'payment_reminder',
            title: 'Unread Reminder',
            message: 'Not read yet',
            target_user_id: users.member1.id,
            created_by: users.admin.id,
            is_read: false // Unread
          }
        ])
        .execute();

      const summary = await getMemberDashboardSummary(users.member1.id);
      expect(summary.unread_notifications_count).toBe(1); // Only unread notification
    });

    it('should include broadcast notifications for all members', async () => {
      const users = await createTestUsers();

      await db.insert(notificationsTable)
        .values([
          {
            type: 'news_announcement',
            title: 'Broadcast to All',
            message: 'Everyone should see this',
            target_user_id: null, // Broadcast
            created_by: users.admin.id,
            is_read: false
          },
          {
            type: 'payment_reminder',
            title: 'For Member 2',
            message: 'Only for member 2',
            target_user_id: users.member2.id, // Only for member2
            created_by: users.admin.id,
            is_read: false
          }
        ])
        .execute();

      const member1Summary = await getMemberDashboardSummary(users.member1.id);
      const member2Summary = await getMemberDashboardSummary(users.member2.id);

      expect(member1Summary.unread_notifications_count).toBe(1); // Only broadcast
      expect(member2Summary.unread_notifications_count).toBe(2); // Broadcast + targeted
    });

    it('should handle numeric conversions correctly', async () => {
      const users = await createTestUsers();

      await db.insert(expensesTable)
        .values({
          category: 'maintenance',
          amount: '123.45',
          description: 'Numeric test',
          expense_date: new Date(),
          recorded_by: users.admin.id
        })
        .execute();

      const summary = await getMemberDashboardSummary(users.member1.id);

      expect(typeof summary.latest_expense?.amount).toBe('number');
      expect(summary.latest_expense?.amount).toBe(123.45);
      expect(typeof summary.total_organization_cash).toBe('number');
    });
  });
});
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, paymentsTable, expensesTable } from '../db/schema';
import { type MonthlyReportInput } from '../schema';
import { 
  generateMonthlyReport, 
  getIncomeExpenseChartData, 
  getOverdueReport, 
  getExpensesByCategory 
} from '../handlers/reports';
// Simple hash function for testing
const testHash = (password: string) => `hashed_${password}`;

describe('Reports Handler', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Helper to create test data
  async function createTestData() {
    // Create admin user
    const adminResult = await db.insert(usersTable).values({
      email: 'admin@test.com',
      password_hash: testHash('password123'),
      name: 'Test Admin',
      is_admin: true,
      is_active: true
    }).returning().execute();
    const admin = adminResult[0];

    // Create test members
    const member1Result = await db.insert(usersTable).values({
      email: 'member1@test.com',
      password_hash: testHash('password123'),
      name: 'Member One',
      phone: '+1234567890',
      is_admin: false,
      is_active: true
    }).returning().execute();
    const member1 = member1Result[0];

    const member2Result = await db.insert(usersTable).values({
      email: 'member2@test.com',
      password_hash: testHash('password123'),
      name: 'Member Two',
      phone: '+1234567891',
      is_admin: false,
      is_active: true
    }).returning().execute();
    const member2 = member2Result[0];

    const member3Result = await db.insert(usersTable).values({
      email: 'member3@test.com',
      password_hash: testHash('password123'),
      name: 'Member Three',
      is_admin: false,
      is_active: false // Inactive member
    }).returning().execute();
    const member3 = member3Result[0];

    return { admin, member1, member2, member3 };
  }

  describe('generateMonthlyReport', () => {
    it('should generate monthly report with income, expenses, and overdue members', async () => {
      const { admin, member1, member2 } = await createTestData();
      
      // Create test payments for January 2024
      await db.insert(paymentsTable).values({
        member_id: member1.id,
        amount: '100.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-15'),
        recorded_by: admin.id
      }).execute();

      await db.insert(paymentsTable).values({
        member_id: member2.id,
        amount: '150.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-20'),
        recorded_by: admin.id
      }).execute();

      // Create test expenses for January 2024
      await db.insert(expensesTable).values({
        category: 'operational',
        amount: '50.00',
        description: 'Office supplies',
        expense_date: new Date('2024-01-10'),
        recorded_by: admin.id
      }).execute();

      await db.insert(expensesTable).values({
        category: 'maintenance',
        amount: '75.00',
        description: 'Equipment repair',
        expense_date: new Date('2024-01-25'),
        recorded_by: admin.id
      }).execute();

      const input: MonthlyReportInput = { year: 2024, month: 1 };
      const report = await generateMonthlyReport(input);

      expect(report.year).toBe(2024);
      expect(report.month).toBe(1);
      expect(report.total_income).toBe(250); // 100 + 150
      expect(report.total_expenses).toBe(125); // 50 + 75
      expect(report.net_cash_flow).toBe(125); // 250 - 125
      expect(report.payments_count).toBe(2);
      expect(report.expenses_count).toBe(2);
      expect(report.overdue_members).toHaveLength(0); // All active members paid
    });

    it('should identify overdue members correctly', async () => {
      const { admin, member1, member2 } = await createTestData();
      
      // Only member1 pays for January 2024
      await db.insert(paymentsTable).values({
        member_id: member1.id,
        amount: '100.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-15'),
        recorded_by: admin.id
      }).execute();

      const input: MonthlyReportInput = { year: 2024, month: 1 };
      const report = await generateMonthlyReport(input);

      expect(report.overdue_members).toHaveLength(1);
      expect(report.overdue_members[0].id).toBe(member2.id);
      expect(report.overdue_members[0].name).toBe('Member Two');
      expect(report.overdue_members[0].phone).toBe('+1234567891');
    });

    it('should handle months with no data', async () => {
      await createTestData();
      
      const input: MonthlyReportInput = { year: 2024, month: 6 };
      const report = await generateMonthlyReport(input);

      expect(report.year).toBe(2024);
      expect(report.month).toBe(6);
      expect(report.total_income).toBe(0);
      expect(report.total_expenses).toBe(0);
      expect(report.net_cash_flow).toBe(0);
      expect(report.payments_count).toBe(0);
      expect(report.expenses_count).toBe(0);
    });

    it('should exclude inactive members from overdue calculation', async () => {
      const { admin, member1, member3 } = await createTestData();
      
      // No payments for January 2024
      const input: MonthlyReportInput = { year: 2024, month: 1 };
      const report = await generateMonthlyReport(input);

      // Should only include active members (member1, member2), not member3 (inactive)
      expect(report.overdue_members).toHaveLength(2); // member1 and member2
      expect(report.overdue_members.find(m => m.id === member3.id)).toBeUndefined();
    });
  });

  describe('getIncomeExpenseChartData', () => {
    it('should generate chart data for specified number of months', async () => {
      const { admin, member1 } = await createTestData();
      
      // Create data for multiple months
      await db.insert(paymentsTable).values({
        member_id: member1.id,
        amount: '100.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-15'),
        recorded_by: admin.id
      }).execute();

      await db.insert(paymentsTable).values({
        member_id: member1.id,
        amount: '120.00',
        payment_month: '2024-02',
        paid_at: new Date('2024-02-15'),
        recorded_by: admin.id
      }).execute();

      await db.insert(expensesTable).values({
        category: 'operational',
        amount: '50.00',
        description: 'Supplies',
        expense_date: new Date('2024-01-10'),
        recorded_by: admin.id
      }).execute();

      await db.insert(expensesTable).values({
        category: 'maintenance',
        amount: '60.00',
        description: 'Repair',
        expense_date: new Date('2024-02-10'),
        recorded_by: admin.id
      }).execute();

      const chartData = await getIncomeExpenseChartData(3);

      expect(chartData.labels).toHaveLength(3);
      expect(chartData.income_data).toHaveLength(3);
      expect(chartData.expense_data).toHaveLength(3);
      
      // Check that labels are in YYYY-MM format
      chartData.labels.forEach(label => {
        expect(label).toMatch(/^\d{4}-\d{2}$/);
      });
      
      // All data should be numbers
      chartData.income_data.forEach(income => {
        expect(typeof income).toBe('number');
      });
      
      chartData.expense_data.forEach(expense => {
        expect(typeof expense).toBe('number');
      });
    });

    it('should handle default months parameter', async () => {
      await createTestData();
      
      const chartData = await getIncomeExpenseChartData();
      
      expect(chartData.labels).toHaveLength(6); // Default is 6 months
      expect(chartData.income_data).toHaveLength(6);
      expect(chartData.expense_data).toHaveLength(6);
    });

    it('should return zero values for months with no data', async () => {
      await createTestData();
      
      const chartData = await getIncomeExpenseChartData(2);
      
      // Should have data for 2 months, but with zero values
      expect(chartData.income_data.every(val => val === 0)).toBe(true);
      expect(chartData.expense_data.every(val => val === 0)).toBe(true);
    });
  });

  describe('getOverdueReport', () => {
    it('should calculate months overdue correctly', async () => {
      const { admin, member1, member2 } = await createTestData();
      
      const currentDate = new Date();
      const currentYear = currentDate.getFullYear();
      const currentMonth = currentDate.getMonth() + 1;
      
      // member1 paid current month but not previous month
      await db.insert(paymentsTable).values({
        member_id: member1.id,
        amount: '100.00',
        payment_month: `${currentYear}-${currentMonth.toString().padStart(2, '0')}`,
        paid_at: new Date(),
        recorded_by: admin.id
      }).execute();
      
      // member2 hasn't paid for 2 months
      const twoMonthsAgo = new Date(currentYear, currentMonth - 3, 1);
      const twoMonthsAgoStr = `${twoMonthsAgo.getFullYear()}-${(twoMonthsAgo.getMonth() + 1).toString().padStart(2, '0')}`;
      
      await db.insert(paymentsTable).values({
        member_id: member2.id,
        amount: '120.00',
        payment_month: twoMonthsAgoStr,
        paid_at: twoMonthsAgo,
        recorded_by: admin.id
      }).execute();

      const overdueReport = await getOverdueReport();

      // member1 should be 0 months overdue (paid current month)
      // member2 should be 2 months overdue
      expect(overdueReport).toHaveLength(1);
      expect(overdueReport[0].id).toBe(member2.id);
      expect(overdueReport[0].months_overdue).toBeGreaterThan(0);
    });

    it('should exclude active members who are up to date', async () => {
      const { admin, member1 } = await createTestData();
      
      const currentDate = new Date();
      const currentYear = currentDate.getFullYear();
      const currentMonth = currentDate.getMonth() + 1;
      
      // member1 paid current month
      await db.insert(paymentsTable).values({
        member_id: member1.id,
        amount: '100.00',
        payment_month: `${currentYear}-${currentMonth.toString().padStart(2, '0')}`,
        paid_at: new Date(),
        recorded_by: admin.id
      }).execute();

      const overdueReport = await getOverdueReport();

      // member1 should not appear in overdue report
      expect(overdueReport.find(m => m.id === member1.id)).toBeUndefined();
    });

    it('should exclude inactive members', async () => {
      const { member3 } = await createTestData();
      
      // member3 is inactive, so should not appear in overdue report even without payments
      const overdueReport = await getOverdueReport();

      expect(overdueReport.find(m => m.id === member3.id)).toBeUndefined();
    });

    it('should sort by most overdue first', async () => {
      const { admin, member1, member2 } = await createTestData();
      
      // Create a scenario where we can verify sorting
      const overdueReport = await getOverdueReport();

      // If we have overdue members, they should be sorted by months_overdue desc
      if (overdueReport.length > 1) {
        for (let i = 0; i < overdueReport.length - 1; i++) {
          expect(overdueReport[i].months_overdue).toBeGreaterThanOrEqual(overdueReport[i + 1].months_overdue);
        }
      }
    });
  });

  describe('getExpensesByCategory', () => {
    it('should group expenses by category for specified month', async () => {
      const { admin } = await createTestData();
      
      // Create expenses in different categories for January 2024
      await db.insert(expensesTable).values({
        category: 'operational',
        amount: '100.00',
        description: 'Office supplies',
        expense_date: new Date('2024-01-10'),
        recorded_by: admin.id
      }).execute();

      await db.insert(expensesTable).values({
        category: 'operational',
        amount: '50.00',
        description: 'Utilities',
        expense_date: new Date('2024-01-15'),
        recorded_by: admin.id
      }).execute();

      await db.insert(expensesTable).values({
        category: 'maintenance',
        amount: '200.00',
        description: 'Equipment repair',
        expense_date: new Date('2024-01-20'),
        recorded_by: admin.id
      }).execute();

      await db.insert(expensesTable).values({
        category: 'event',
        amount: '75.00',
        description: 'Team lunch',
        expense_date: new Date('2024-01-25'),
        recorded_by: admin.id
      }).execute();

      const expensesByCategory = await getExpensesByCategory(2024, 1);

      expect(expensesByCategory).toHaveLength(3);
      
      // Find operational expenses (should be 150 total)
      const operationalExpenses = expensesByCategory.find(e => e.category === 'operational');
      expect(operationalExpenses).toBeDefined();
      expect(operationalExpenses!.total).toBe(150);
      
      // Find maintenance expenses (should be 200)
      const maintenanceExpenses = expensesByCategory.find(e => e.category === 'maintenance');
      expect(maintenanceExpenses).toBeDefined();
      expect(maintenanceExpenses!.total).toBe(200);
      
      // Find event expenses (should be 75)
      const eventExpenses = expensesByCategory.find(e => e.category === 'event');
      expect(eventExpenses).toBeDefined();
      expect(eventExpenses!.total).toBe(75);
    });

    it('should return expenses sorted by total amount descending', async () => {
      const { admin } = await createTestData();
      
      await db.insert(expensesTable).values({
        category: 'operational',
        amount: '100.00',
        description: 'Small expense',
        expense_date: new Date('2024-01-10'),
        recorded_by: admin.id
      }).execute();

      await db.insert(expensesTable).values({
        category: 'maintenance',
        amount: '300.00',
        description: 'Large expense',
        expense_date: new Date('2024-01-15'),
        recorded_by: admin.id
      }).execute();

      const expensesByCategory = await getExpensesByCategory(2024, 1);

      // Should be sorted by total descending
      expect(expensesByCategory[0].category).toBe('maintenance');
      expect(expensesByCategory[0].total).toBe(300);
      expect(expensesByCategory[1].category).toBe('operational');
      expect(expensesByCategory[1].total).toBe(100);
    });

    it('should handle months with no expenses', async () => {
      await createTestData();
      
      const expensesByCategory = await getExpensesByCategory(2024, 6);

      expect(expensesByCategory).toHaveLength(0);
    });

    it('should only include expenses from specified month', async () => {
      const { admin } = await createTestData();
      
      // Create expense in January
      await db.insert(expensesTable).values({
        category: 'operational',
        amount: '100.00',
        description: 'January expense',
        expense_date: new Date('2024-01-10'),
        recorded_by: admin.id
      }).execute();

      // Create expense in February
      await db.insert(expensesTable).values({
        category: 'operational',
        amount: '200.00',
        description: 'February expense',
        expense_date: new Date('2024-02-10'),
        recorded_by: admin.id
      }).execute();

      // Query for January only
      const januaryExpenses = await getExpensesByCategory(2024, 1);

      expect(januaryExpenses).toHaveLength(1);
      expect(januaryExpenses[0].total).toBe(100); // Only January expense
    });

    it('should return proper numeric values for totals', async () => {
      const { admin } = await createTestData();
      
      await db.insert(expensesTable).values({
        category: 'operational',
        amount: '123.45',
        description: 'Decimal amount',
        expense_date: new Date('2024-01-10'),
        recorded_by: admin.id
      }).execute();

      const expensesByCategory = await getExpensesByCategory(2024, 1);

      expect(expensesByCategory).toHaveLength(1);
      expect(typeof expensesByCategory[0].total).toBe('number');
      expect(expensesByCategory[0].total).toBe(123.45);
    });
  });
});
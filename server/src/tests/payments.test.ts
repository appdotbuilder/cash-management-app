import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, paymentsTable } from '../db/schema';
import { type CreatePaymentInput } from '../schema';
import {
  createPayment,
  getPaymentsByMonth,
  getMemberPaymentHistory,
  getAllPayments,
  getMemberPaymentStatus,
  getOverdueMembers
} from '../handlers/payments';
import { eq } from 'drizzle-orm';

describe('Payment Handlers', () => {
  let adminUser: any;
  let memberUser: any;
  let memberUser2: any;

  beforeEach(async () => {
    await createDB();
    
    // Create admin user
    const adminResult = await db.insert(usersTable)
      .values({
        email: 'admin@test.com',
        password_hash: 'hashedpassword',
        name: 'Admin User',
        phone: '1234567890',
        is_admin: true,
        cash_balance: '0',
        is_active: true
      })
      .returning()
      .execute();
    adminUser = adminResult[0];

    // Create member users
    const memberResult = await db.insert(usersTable)
      .values({
        email: 'member@test.com',
        password_hash: 'hashedpassword',
        name: 'Member User',
        phone: '0987654321',
        is_admin: false,
        cash_balance: '100.50',
        is_active: true
      })
      .returning()
      .execute();
    memberUser = memberResult[0];

    const memberResult2 = await db.insert(usersTable)
      .values({
        email: 'member2@test.com',
        password_hash: 'hashedpassword',
        name: 'Member User 2',
        phone: '1122334455',
        is_admin: false,
        cash_balance: '200.75',
        is_active: true
      })
      .returning()
      .execute();
    memberUser2 = memberResult2[0];
  });

  afterEach(resetDB);

  describe('createPayment', () => {
    const validInput: CreatePaymentInput = {
      member_id: 0, // Will be set in tests
      amount: 50.00,
      payment_month: '2024-01',
      recorded_by: 0 // Will be set in tests
    };

    it('should create a payment successfully', async () => {
      const input = {
        ...validInput,
        member_id: memberUser.id,
        recorded_by: adminUser.id
      };

      const result = await createPayment(input);

      expect(result.member_id).toEqual(memberUser.id);
      expect(result.amount).toEqual(50.00);
      expect(typeof result.amount).toBe('number');
      expect(result.payment_month).toEqual('2024-01');
      expect(result.recorded_by).toEqual(adminUser.id);
      expect(result.id).toBeDefined();
      expect(result.paid_at).toBeInstanceOf(Date);
      expect(result.created_at).toBeInstanceOf(Date);
    });

    it('should save payment to database', async () => {
      const input = {
        ...validInput,
        member_id: memberUser.id,
        recorded_by: adminUser.id
      };

      const result = await createPayment(input);

      const savedPayment = await db.select()
        .from(paymentsTable)
        .where(eq(paymentsTable.id, result.id))
        .execute();

      expect(savedPayment).toHaveLength(1);
      expect(savedPayment[0].member_id).toEqual(memberUser.id);
      expect(parseFloat(savedPayment[0].amount)).toEqual(50.00);
      expect(savedPayment[0].payment_month).toEqual('2024-01');
    });

    it('should update member cash balance', async () => {
      const initialBalance = parseFloat(memberUser.cash_balance);
      const input = {
        ...validInput,
        member_id: memberUser.id,
        recorded_by: adminUser.id
      };

      await createPayment(input);

      const updatedMember = await db.select()
        .from(usersTable)
        .where(eq(usersTable.id, memberUser.id))
        .execute();

      const newBalance = parseFloat(updatedMember[0].cash_balance);
      expect(newBalance).toEqual(initialBalance + 50.00);
    });

    it('should throw error for non-existent member', async () => {
      const input = {
        ...validInput,
        member_id: 99999,
        recorded_by: adminUser.id
      };

      await expect(createPayment(input)).rejects.toThrow(/Member not found or inactive/i);
    });

    it('should throw error for non-admin recorder', async () => {
      const input = {
        ...validInput,
        member_id: memberUser.id,
        recorded_by: memberUser.id // Member trying to record
      };

      await expect(createPayment(input)).rejects.toThrow(/Recording admin not found or invalid/i);
    });

    it('should throw error for duplicate payment in same month', async () => {
      const input = {
        ...validInput,
        member_id: memberUser.id,
        recorded_by: adminUser.id
      };

      await createPayment(input);
      await expect(createPayment(input)).rejects.toThrow(/Payment already recorded for this month/i);
    });

    it('should throw error for inactive member', async () => {
      // Make member inactive
      await db.update(usersTable)
        .set({ is_active: false })
        .where(eq(usersTable.id, memberUser.id))
        .execute();

      const input = {
        ...validInput,
        member_id: memberUser.id,
        recorded_by: adminUser.id
      };

      await expect(createPayment(input)).rejects.toThrow(/Member not found or inactive/i);
    });

    it('should throw error when admin tries to pay for themselves', async () => {
      const input = {
        ...validInput,
        member_id: adminUser.id,
        recorded_by: adminUser.id
      };

      await expect(createPayment(input)).rejects.toThrow(/Member not found or inactive/i);
    });
  });

  describe('getPaymentsByMonth', () => {
    let payment1Id: number;
    let payment2Id: number;

    beforeEach(async () => {
      // Create test payments sequentially to ensure proper ordering
      const payment1Result = await db.insert(paymentsTable).values({
        member_id: memberUser.id,
        amount: '50.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-15'),
        recorded_by: adminUser.id
      }).returning().execute();
      payment1Id = payment1Result[0].id;

      // Add delay to ensure different created_at timestamps
      await new Promise(resolve => setTimeout(resolve, 10));

      const payment2Result = await db.insert(paymentsTable).values({
        member_id: memberUser2.id,
        amount: '75.50',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-20'),
        recorded_by: adminUser.id
      }).returning().execute();
      payment2Id = payment2Result[0].id;

      await db.insert(paymentsTable).values({
        member_id: memberUser.id,
        amount: '50.00',
        payment_month: '2024-02',
        paid_at: new Date('2024-02-15'),
        recorded_by: adminUser.id
      }).execute();
    });

    it('should return payments for specified month', async () => {
      const result = await getPaymentsByMonth('2024-01');

      expect(result).toHaveLength(2);
      expect(result.every(p => p.payment_month === '2024-01')).toBe(true);
      expect(result.every(p => typeof p.amount === 'number')).toBe(true);
    });

    it('should return empty array for month with no payments', async () => {
      const result = await getPaymentsByMonth('2024-12');
      expect(result).toHaveLength(0);
    });

    it('should return payments ordered by creation date descending', async () => {
      const result = await getPaymentsByMonth('2024-01');
      
      expect(result).toHaveLength(2);
      // The second payment (payment2Id) was created later and should come first
      expect(result[0].id).toEqual(payment2Id);
      expect(result[1].id).toEqual(payment1Id);
      expect(result[0].member_id).toEqual(memberUser2.id);
      expect(result[1].member_id).toEqual(memberUser.id);
    });
  });

  describe('getMemberPaymentHistory', () => {
    beforeEach(async () => {
      // Create payments for recent months (within last 12 months)
      const currentDate = new Date();
      const currentMonth = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
      const lastMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1);
      const lastMonthString = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}`;

      await db.insert(paymentsTable).values([
        {
          member_id: memberUser.id,
          amount: '50.00',
          payment_month: currentMonth,
          paid_at: new Date(),
          recorded_by: adminUser.id
        },
        {
          member_id: memberUser.id,
          amount: '50.00',
          payment_month: lastMonthString,
          paid_at: new Date(lastMonth),
          recorded_by: adminUser.id
        }
      ]).execute();
    });

    it('should return payment history for member', async () => {
      const result = await getMemberPaymentHistory(memberUser.id);

      expect(result).toHaveLength(12); // Last 12 months
      expect(result.every(h => typeof h.is_paid === 'boolean')).toBe(true);
      
      // Check that paid months have amount and paid_at
      const paidMonths = result.filter(h => h.is_paid);
      expect(paidMonths.length).toBeGreaterThan(0);
      paidMonths.forEach(month => {
        expect(month.amount).toBeTypeOf('number');
        expect(month.paid_at).toBeInstanceOf(Date);
      });

      // Check that unpaid months have null values
      const unpaidMonths = result.filter(h => !h.is_paid);
      unpaidMonths.forEach(month => {
        expect(month.amount).toBeNull();
        expect(month.paid_at).toBeNull();
      });
    });

    it('should throw error for non-existent member', async () => {
      await expect(getMemberPaymentHistory(99999)).rejects.toThrow(/Member not found/i);
    });

    it('should include months in correct format', async () => {
      const result = await getMemberPaymentHistory(memberUser.id);
      
      result.forEach(history => {
        expect(history.payment_month).toMatch(/^\d{4}-\d{2}$/);
      });
    });
  });

  describe('getAllPayments', () => {
    let payment1Id: number;
    let payment2Id: number;

    beforeEach(async () => {
      // Create payments sequentially to ensure proper ordering
      const payment1Result = await db.insert(paymentsTable).values({
        member_id: memberUser.id,
        amount: '50.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-15'),
        recorded_by: adminUser.id
      }).returning().execute();
      payment1Id = payment1Result[0].id;

      // Add delay to ensure different created_at timestamps
      await new Promise(resolve => setTimeout(resolve, 10));

      const payment2Result = await db.insert(paymentsTable).values({
        member_id: memberUser2.id,
        amount: '75.50',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-20'),
        recorded_by: adminUser.id
      }).returning().execute();
      payment2Id = payment2Result[0].id;
    });

    it('should return all payments', async () => {
      const result = await getAllPayments();

      expect(result).toHaveLength(2);
      expect(result.every(p => typeof p.amount === 'number')).toBe(true);
      expect(result.every(p => p.id)).toBeTruthy();
    });

    it('should return payments ordered by creation date descending', async () => {
      const result = await getAllPayments();
      
      expect(result).toHaveLength(2);
      // The second payment (payment2Id) was created later and should come first
      expect(result[0].id).toEqual(payment2Id);
      expect(result[1].id).toEqual(payment1Id);
      expect(result[0].member_id).toEqual(memberUser2.id);
      expect(result[1].member_id).toEqual(memberUser.id);
    });

    it('should return empty array when no payments exist', async () => {
      await db.delete(paymentsTable).execute();
      const result = await getAllPayments();
      expect(result).toHaveLength(0);
    });
  });

  describe('getMemberPaymentStatus', () => {
    beforeEach(async () => {
      await db.insert(paymentsTable).values({
        member_id: memberUser.id,
        amount: '50.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-15'),
        recorded_by: adminUser.id
      }).execute();
    });

    it('should return true for paid member', async () => {
      const result = await getMemberPaymentStatus(memberUser.id, '2024-01');
      expect(result).toBe(true);
    });

    it('should return false for unpaid member', async () => {
      const result = await getMemberPaymentStatus(memberUser.id, '2024-02');
      expect(result).toBe(false);
    });

    it('should return false for different member in same month', async () => {
      const result = await getMemberPaymentStatus(memberUser2.id, '2024-01');
      expect(result).toBe(false);
    });
  });

  describe('getOverdueMembers', () => {
    beforeEach(async () => {
      // Create payment for memberUser only
      await db.insert(paymentsTable).values({
        member_id: memberUser.id,
        amount: '50.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-15'),
        recorded_by: adminUser.id
      }).execute();
    });

    it('should return members who have not paid', async () => {
      const result = await getOverdueMembers('2024-01');

      expect(result).toHaveLength(1);
      expect(result[0].id).toEqual(memberUser2.id);
      expect(result[0].name).toEqual('Member User 2');
      expect(result[0].phone).toEqual('1122334455');
    });

    it('should return empty array when all members have paid', async () => {
      // Add payment for memberUser2
      await db.insert(paymentsTable).values({
        member_id: memberUser2.id,
        amount: '75.00',
        payment_month: '2024-01',
        paid_at: new Date('2024-01-20'),
        recorded_by: adminUser.id
      }).execute();

      const result = await getOverdueMembers('2024-01');
      expect(result).toHaveLength(0);
    });

    it('should not include admin users in overdue list', async () => {
      const result = await getOverdueMembers('2024-01');

      const adminInResult = result.find(member => member.id === adminUser.id);
      expect(adminInResult).toBeUndefined();
    });

    it('should not include inactive members in overdue list', async () => {
      // Make memberUser2 inactive
      await db.update(usersTable)
        .set({ is_active: false })
        .where(eq(usersTable.id, memberUser2.id))
        .execute();

      const result = await getOverdueMembers('2024-01');
      expect(result).toHaveLength(0);
    });

    it('should return all active members when no payments exist for month', async () => {
      const result = await getOverdueMembers('2024-02');

      expect(result).toHaveLength(2);
      const memberIds = result.map(m => m.id);
      expect(memberIds).toContain(memberUser.id);
      expect(memberIds).toContain(memberUser2.id);
    });
  });
});
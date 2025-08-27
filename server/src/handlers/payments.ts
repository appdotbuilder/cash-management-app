import { db } from '../db';
import { paymentsTable, usersTable } from '../db/schema';
import { type Payment, type CreatePaymentInput, type PaymentHistory } from '../schema';
import { eq, and, desc, sql } from 'drizzle-orm';

export async function createPayment(input: CreatePaymentInput): Promise<Payment> {
  try {
    // Verify member exists and is active
    const member = await db.select()
      .from(usersTable)
      .where(and(
        eq(usersTable.id, input.member_id),
        eq(usersTable.is_active, true),
        eq(usersTable.is_admin, false)
      ))
      .execute();

    if (member.length === 0) {
      throw new Error('Member not found or inactive');
    }

    // Verify admin exists
    const admin = await db.select()
      .from(usersTable)
      .where(and(
        eq(usersTable.id, input.recorded_by),
        eq(usersTable.is_admin, true),
        eq(usersTable.is_active, true)
      ))
      .execute();

    if (admin.length === 0) {
      throw new Error('Recording admin not found or invalid');
    }

    // Check if payment already exists for this member and month
    const existingPayment = await db.select()
      .from(paymentsTable)
      .where(and(
        eq(paymentsTable.member_id, input.member_id),
        eq(paymentsTable.payment_month, input.payment_month)
      ))
      .execute();

    if (existingPayment.length > 0) {
      throw new Error('Payment already recorded for this month');
    }

    // Insert payment record
    const result = await db.insert(paymentsTable)
      .values({
        member_id: input.member_id,
        amount: input.amount.toString(),
        payment_month: input.payment_month,
        paid_at: new Date(),
        recorded_by: input.recorded_by
      })
      .returning()
      .execute();

    // Update member's cash balance
    const currentBalance = parseFloat(member[0].cash_balance);
    const newBalance = currentBalance + input.amount;

    await db.update(usersTable)
      .set({
        cash_balance: newBalance.toString(),
        updated_at: new Date()
      })
      .where(eq(usersTable.id, input.member_id))
      .execute();

    const payment = result[0];
    return {
      ...payment,
      amount: parseFloat(payment.amount)
    };
  } catch (error) {
    console.error('Payment creation failed:', error);
    throw error;
  }
}

export async function getPaymentsByMonth(paymentMonth: string): Promise<Payment[]> {
  try {
    const results = await db.select()
      .from(paymentsTable)
      .where(eq(paymentsTable.payment_month, paymentMonth))
      .orderBy(desc(paymentsTable.created_at), desc(paymentsTable.id))
      .execute();

    return results.map(payment => ({
      ...payment,
      amount: parseFloat(payment.amount)
    }));
  } catch (error) {
    console.error('Failed to fetch payments by month:', error);
    throw error;
  }
}

export async function getMemberPaymentHistory(memberId: number): Promise<PaymentHistory[]> {
  try {
    // Verify member exists
    const member = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, memberId))
      .execute();

    if (member.length === 0) {
      throw new Error('Member not found');
    }

    // Get all payments for the member
    const payments = await db.select()
      .from(paymentsTable)
      .where(eq(paymentsTable.member_id, memberId))
      .orderBy(desc(paymentsTable.payment_month))
      .execute();

    // Generate history for last 12 months
    const history: PaymentHistory[] = [];
    const currentDate = new Date();
    
    for (let i = 0; i < 12; i++) {
      const date = new Date(currentDate.getFullYear(), currentDate.getMonth() - i, 1);
      const paymentMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      
      const payment = payments.find(p => p.payment_month === paymentMonth);
      
      history.push({
        payment_month: paymentMonth,
        amount: payment ? parseFloat(payment.amount) : null,
        paid_at: payment ? payment.paid_at : null,
        is_paid: !!payment
      });
    }

    return history;
  } catch (error) {
    console.error('Failed to fetch member payment history:', error);
    throw error;
  }
}

export async function getAllPayments(): Promise<Payment[]> {
  try {
    const results = await db.select()
      .from(paymentsTable)
      .orderBy(desc(paymentsTable.created_at), desc(paymentsTable.id))
      .execute();

    return results.map(payment => ({
      ...payment,
      amount: parseFloat(payment.amount)
    }));
  } catch (error) {
    console.error('Failed to fetch all payments:', error);
    throw error;
  }
}

export async function getMemberPaymentStatus(memberId: number, paymentMonth: string): Promise<boolean> {
  try {
    const result = await db.select()
      .from(paymentsTable)
      .where(and(
        eq(paymentsTable.member_id, memberId),
        eq(paymentsTable.payment_month, paymentMonth)
      ))
      .execute();

    return result.length > 0;
  } catch (error) {
    console.error('Failed to check member payment status:', error);
    throw error;
  }
}

export async function getOverdueMembers(currentMonth: string): Promise<{ id: number; name: string; phone: string | null }[]> {
  try {
    // Get all active, non-admin members
    const allMembers = await db.select({
      id: usersTable.id,
      name: usersTable.name,
      phone: usersTable.phone
    })
      .from(usersTable)
      .where(and(
        eq(usersTable.is_active, true),
        eq(usersTable.is_admin, false)
      ))
      .execute();

    // Get all payments for the current month
    const currentMonthPayments = await db.select({
      member_id: paymentsTable.member_id
    })
      .from(paymentsTable)
      .where(eq(paymentsTable.payment_month, currentMonth))
      .execute();

    const paidMemberIds = new Set(currentMonthPayments.map(p => p.member_id));

    // Filter out members who have already paid
    const overdueMembers = allMembers.filter(member => !paidMemberIds.has(member.id));

    return overdueMembers;
  } catch (error) {
    console.error('Failed to fetch overdue members:', error);
    throw error;
  }
}
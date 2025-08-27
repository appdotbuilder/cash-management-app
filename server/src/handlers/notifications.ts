import { db } from '../db';
import { notificationsTable, usersTable } from '../db/schema';
import { type Notification, type CreateNotificationInput } from '../schema';
import { eq, or, isNull, and } from 'drizzle-orm';

export async function createNotification(input: CreateNotificationInput): Promise<Notification> {
  try {
    const result = await db.insert(notificationsTable)
      .values({
        type: input.type,
        title: input.title,
        message: input.message,
        target_user_id: input.target_user_id,
        created_by: input.created_by,
        is_read: false
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Notification creation failed:', error);
    throw error;
  }
}

export async function getUserNotifications(userId: number): Promise<Notification[]> {
  try {
    // Get notifications targeted to specific user OR broadcast notifications (target_user_id is null)
    const notifications = await db.select()
      .from(notificationsTable)
      .where(
        or(
          eq(notificationsTable.target_user_id, userId),
          isNull(notificationsTable.target_user_id)
        )
      )
      .orderBy(notificationsTable.created_at)
      .execute();

    return notifications;
  } catch (error) {
    console.error('Failed to fetch user notifications:', error);
    throw error;
  }
}

export async function markNotificationAsRead(notificationId: number, userId: number): Promise<boolean> {
  try {
    // Only allow marking as read if user is the target or it's a broadcast notification
    const result = await db.update(notificationsTable)
      .set({ is_read: true })
      .where(
        and(
          eq(notificationsTable.id, notificationId),
          or(
            eq(notificationsTable.target_user_id, userId),
            isNull(notificationsTable.target_user_id)
          )
        )
      )
      .returning()
      .execute();

    return result.length > 0;
  } catch (error) {
    console.error('Failed to mark notification as read:', error);
    throw error;
  }
}

export async function getUnreadNotificationsCount(userId: number): Promise<number> {
  try {
    // Count unread notifications for specific user OR unread broadcast notifications
    const result = await db.select()
      .from(notificationsTable)
      .where(
        and(
          eq(notificationsTable.is_read, false),
          or(
            eq(notificationsTable.target_user_id, userId),
            isNull(notificationsTable.target_user_id)
          )
        )
      )
      .execute();

    return result.length;
  } catch (error) {
    console.error('Failed to count unread notifications:', error);
    throw error;
  }
}

export async function createPaymentReminders(overdueMembers: { id: number; name: string }[]): Promise<Notification[]> {
  try {
    if (overdueMembers.length === 0) {
      return [];
    }

    // Find the first admin user to use as creator
    const adminUser = await db.select()
      .from(usersTable)
      .where(eq(usersTable.is_admin, true))
      .limit(1)
      .execute();

    if (adminUser.length === 0) {
      throw new Error('No admin user found to create payment reminders');
    }

    const createdBy = adminUser[0].id;
    const notifications: Notification[] = [];

    // Create individual payment reminder notifications
    for (const member of overdueMembers) {
      const result = await db.insert(notificationsTable)
        .values({
          type: 'payment_reminder',
          title: 'Payment Reminder',
          message: `Hi ${member.name}, your monthly payment is overdue. Please make your payment as soon as possible.`,
          target_user_id: member.id,
          created_by: createdBy,
          is_read: false
        })
        .returning()
        .execute();

      notifications.push(result[0]);
    }

    return notifications;
  } catch (error) {
    console.error('Failed to create payment reminders:', error);
    throw error;
  }
}

export async function createCashBalanceNotification(totalCash: number, createdBy: number): Promise<Notification> {
  try {
    const result = await db.insert(notificationsTable)
      .values({
        type: 'cash_balance_info',
        title: 'Cash Balance Update',
        message: `Current organization cash balance: $${totalCash.toFixed(2)}`,
        target_user_id: null, // Broadcast to all users
        created_by: createdBy,
        is_read: false
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Failed to create cash balance notification:', error);
    throw error;
  }
}
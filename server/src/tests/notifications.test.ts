import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { notificationsTable, usersTable } from '../db/schema';
import { type CreateNotificationInput } from '../schema';
import {
  createNotification,
  getUserNotifications,
  markNotificationAsRead,
  getUnreadNotificationsCount,
  createPaymentReminders,
  createCashBalanceNotification
} from '../handlers/notifications';
import { eq, and } from 'drizzle-orm';


describe('Notifications Handlers', () => {
  let adminUserId: number;
  let memberUserId: number;
  let member2UserId: number;

  beforeEach(async () => {
    await createDB();

    // Create test users
    const hashedPassword = 'hashed_password_123';

    // Create admin user
    const adminResult = await db.insert(usersTable)
      .values({
        email: 'admin@test.com',
        password_hash: hashedPassword,
        name: 'Admin User',
        phone: '+1234567890',
        is_admin: true,
        cash_balance: '1000.00',
        is_active: true
      })
      .returning()
      .execute();

    adminUserId = adminResult[0].id;

    // Create member users
    const memberResult = await db.insert(usersTable)
      .values({
        email: 'member@test.com',
        password_hash: hashedPassword,
        name: 'Member User',
        phone: '+1234567891',
        is_admin: false,
        cash_balance: '50.00',
        is_active: true
      })
      .returning()
      .execute();

    memberUserId = memberResult[0].id;

    const member2Result = await db.insert(usersTable)
      .values({
        email: 'member2@test.com',
        password_hash: hashedPassword,
        name: 'Member Two',
        phone: '+1234567892',
        is_admin: false,
        cash_balance: '25.00',
        is_active: true
      })
      .returning()
      .execute();

    member2UserId = member2Result[0].id;
  });

  afterEach(resetDB);

  describe('createNotification', () => {
    it('should create a targeted notification', async () => {
      const input: CreateNotificationInput = {
        type: 'payment_reminder',
        title: 'Payment Due',
        message: 'Your monthly payment is due soon.',
        target_user_id: memberUserId,
        created_by: adminUserId
      };

      const result = await createNotification(input);

      expect(result.id).toBeDefined();
      expect(result.type).toBe('payment_reminder');
      expect(result.title).toBe('Payment Due');
      expect(result.message).toBe('Your monthly payment is due soon.');
      expect(result.target_user_id).toBe(memberUserId);
      expect(result.created_by).toBe(adminUserId);
      expect(result.is_read).toBe(false);
      expect(result.created_at).toBeInstanceOf(Date);
    });

    it('should create a broadcast notification', async () => {
      const input: CreateNotificationInput = {
        type: 'news_announcement',
        title: 'Important News',
        message: 'This is a broadcast message for all members.',
        target_user_id: null,
        created_by: adminUserId
      };

      const result = await createNotification(input);

      expect(result.id).toBeDefined();
      expect(result.type).toBe('news_announcement');
      expect(result.title).toBe('Important News');
      expect(result.message).toBe('This is a broadcast message for all members.');
      expect(result.target_user_id).toBeNull();
      expect(result.created_by).toBe(adminUserId);
      expect(result.is_read).toBe(false);
      expect(result.created_at).toBeInstanceOf(Date);
    });

    it('should save notification to database', async () => {
      const input: CreateNotificationInput = {
        type: 'event_announcement',
        title: 'New Event',
        message: 'Join us for the upcoming event.',
        target_user_id: memberUserId,
        created_by: adminUserId
      };

      const result = await createNotification(input);

      const notifications = await db.select()
        .from(notificationsTable)
        .where(eq(notificationsTable.id, result.id))
        .execute();

      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe('event_announcement');
      expect(notifications[0].title).toBe('New Event');
      expect(notifications[0].message).toBe('Join us for the upcoming event.');
      expect(notifications[0].target_user_id).toBe(memberUserId);
      expect(notifications[0].created_by).toBe(adminUserId);
      expect(notifications[0].is_read).toBe(false);
    });
  });

  describe('getUserNotifications', () => {
    it('should return targeted notifications for user', async () => {
      // Create targeted notification
      await createNotification({
        type: 'payment_reminder',
        title: 'Payment Due',
        message: 'Your payment is due.',
        target_user_id: memberUserId,
        created_by: adminUserId
      });

      // Create notification for different user
      await createNotification({
        type: 'payment_reminder',
        title: 'Other Payment Due',
        message: 'Other user payment is due.',
        target_user_id: member2UserId,
        created_by: adminUserId
      });

      const notifications = await getUserNotifications(memberUserId);

      expect(notifications).toHaveLength(1);
      expect(notifications[0].title).toBe('Payment Due');
      expect(notifications[0].target_user_id).toBe(memberUserId);
    });

    it('should return broadcast notifications for all users', async () => {
      // Create broadcast notification
      await createNotification({
        type: 'news_announcement',
        title: 'Broadcast News',
        message: 'This is for everyone.',
        target_user_id: null,
        created_by: adminUserId
      });

      const member1Notifications = await getUserNotifications(memberUserId);
      const member2Notifications = await getUserNotifications(member2UserId);

      expect(member1Notifications).toHaveLength(1);
      expect(member1Notifications[0].title).toBe('Broadcast News');
      expect(member1Notifications[0].target_user_id).toBeNull();

      expect(member2Notifications).toHaveLength(1);
      expect(member2Notifications[0].title).toBe('Broadcast News');
      expect(member2Notifications[0].target_user_id).toBeNull();
    });

    it('should return both targeted and broadcast notifications', async () => {
      // Create targeted notification
      await createNotification({
        type: 'payment_reminder',
        title: 'Personal Reminder',
        message: 'Your payment is due.',
        target_user_id: memberUserId,
        created_by: adminUserId
      });

      // Create broadcast notification
      await createNotification({
        type: 'news_announcement',
        title: 'Public News',
        message: 'This is for everyone.',
        target_user_id: null,
        created_by: adminUserId
      });

      const notifications = await getUserNotifications(memberUserId);

      expect(notifications).toHaveLength(2);
      const titles = notifications.map(n => n.title);
      expect(titles).toContain('Personal Reminder');
      expect(titles).toContain('Public News');
    });

    it('should return empty array when no notifications exist', async () => {
      const notifications = await getUserNotifications(memberUserId);
      expect(notifications).toHaveLength(0);
    });
  });

  describe('markNotificationAsRead', () => {
    it('should mark targeted notification as read', async () => {
      const notification = await createNotification({
        type: 'payment_reminder',
        title: 'Payment Due',
        message: 'Your payment is due.',
        target_user_id: memberUserId,
        created_by: adminUserId
      });

      const success = await markNotificationAsRead(notification.id, memberUserId);

      expect(success).toBe(true);

      const updatedNotification = await db.select()
        .from(notificationsTable)
        .where(eq(notificationsTable.id, notification.id))
        .execute();

      expect(updatedNotification[0].is_read).toBe(true);
    });

    it('should mark broadcast notification as read', async () => {
      const notification = await createNotification({
        type: 'news_announcement',
        title: 'Broadcast News',
        message: 'This is for everyone.',
        target_user_id: null,
        created_by: adminUserId
      });

      const success = await markNotificationAsRead(notification.id, memberUserId);

      expect(success).toBe(true);

      const updatedNotification = await db.select()
        .from(notificationsTable)
        .where(eq(notificationsTable.id, notification.id))
        .execute();

      expect(updatedNotification[0].is_read).toBe(true);
    });

    it('should not mark notification as read for wrong user', async () => {
      const notification = await createNotification({
        type: 'payment_reminder',
        title: 'Payment Due',
        message: 'Your payment is due.',
        target_user_id: memberUserId,
        created_by: adminUserId
      });

      const success = await markNotificationAsRead(notification.id, member2UserId);

      expect(success).toBe(false);

      const unchangedNotification = await db.select()
        .from(notificationsTable)
        .where(eq(notificationsTable.id, notification.id))
        .execute();

      expect(unchangedNotification[0].is_read).toBe(false);
    });

    it('should return false for non-existent notification', async () => {
      const success = await markNotificationAsRead(99999, memberUserId);
      expect(success).toBe(false);
    });
  });

  describe('getUnreadNotificationsCount', () => {
    it('should count unread targeted notifications', async () => {
      // Create unread targeted notification
      await createNotification({
        type: 'payment_reminder',
        title: 'Payment Due 1',
        message: 'Your payment is due.',
        target_user_id: memberUserId,
        created_by: adminUserId
      });

      // Create another unread targeted notification
      await createNotification({
        type: 'payment_reminder',
        title: 'Payment Due 2',
        message: 'Your payment is still due.',
        target_user_id: memberUserId,
        created_by: adminUserId
      });

      const count = await getUnreadNotificationsCount(memberUserId);
      expect(count).toBe(2);
    });

    it('should count unread broadcast notifications', async () => {
      // Create unread broadcast notification
      await createNotification({
        type: 'news_announcement',
        title: 'Broadcast News',
        message: 'This is for everyone.',
        target_user_id: null,
        created_by: adminUserId
      });

      const count = await getUnreadNotificationsCount(memberUserId);
      expect(count).toBe(1);
    });

    it('should not count read notifications', async () => {
      const notification = await createNotification({
        type: 'payment_reminder',
        title: 'Payment Due',
        message: 'Your payment is due.',
        target_user_id: memberUserId,
        created_by: adminUserId
      });

      // Mark as read
      await markNotificationAsRead(notification.id, memberUserId);

      const count = await getUnreadNotificationsCount(memberUserId);
      expect(count).toBe(0);
    });

    it('should not count notifications for other users', async () => {
      // Create notification for different user
      await createNotification({
        type: 'payment_reminder',
        title: 'Other Payment Due',
        message: 'Other user payment is due.',
        target_user_id: member2UserId,
        created_by: adminUserId
      });

      const count = await getUnreadNotificationsCount(memberUserId);
      expect(count).toBe(0);
    });

    it('should return zero when no notifications exist', async () => {
      const count = await getUnreadNotificationsCount(memberUserId);
      expect(count).toBe(0);
    });
  });

  describe('createPaymentReminders', () => {
    it('should create payment reminders for overdue members', async () => {
      const overdueMembers = [
        { id: memberUserId, name: 'Member User' },
        { id: member2UserId, name: 'Member Two' }
      ];

      const notifications = await createPaymentReminders(overdueMembers);

      expect(notifications).toHaveLength(2);
      
      // Check first notification
      expect(notifications[0].type).toBe('payment_reminder');
      expect(notifications[0].title).toBe('Payment Reminder');
      expect(notifications[0].message).toContain('Member User');
      expect(notifications[0].target_user_id).toBe(memberUserId);
      expect(notifications[0].created_by).toBe(adminUserId);
      expect(notifications[0].is_read).toBe(false);

      // Check second notification
      expect(notifications[1].type).toBe('payment_reminder');
      expect(notifications[1].title).toBe('Payment Reminder');
      expect(notifications[1].message).toContain('Member Two');
      expect(notifications[1].target_user_id).toBe(member2UserId);
      expect(notifications[1].created_by).toBe(adminUserId);
      expect(notifications[1].is_read).toBe(false);
    });

    it('should save payment reminders to database', async () => {
      const overdueMembers = [
        { id: memberUserId, name: 'Member User' }
      ];

      const notifications = await createPaymentReminders(overdueMembers);

      const savedNotifications = await db.select()
        .from(notificationsTable)
        .where(eq(notificationsTable.id, notifications[0].id))
        .execute();

      expect(savedNotifications).toHaveLength(1);
      expect(savedNotifications[0].type).toBe('payment_reminder');
      expect(savedNotifications[0].target_user_id).toBe(memberUserId);
    });

    it('should return empty array when no overdue members', async () => {
      const notifications = await createPaymentReminders([]);
      expect(notifications).toHaveLength(0);
    });
  });

  describe('createCashBalanceNotification', () => {
    it('should create cash balance broadcast notification', async () => {
      const totalCash = 1234.56;

      const notification = await createCashBalanceNotification(totalCash, adminUserId);

      expect(notification.id).toBeDefined();
      expect(notification.type).toBe('cash_balance_info');
      expect(notification.title).toBe('Cash Balance Update');
      expect(notification.message).toBe('Current organization cash balance: $1234.56');
      expect(notification.target_user_id).toBeNull(); // Broadcast
      expect(notification.created_by).toBe(adminUserId);
      expect(notification.is_read).toBe(false);
      expect(notification.created_at).toBeInstanceOf(Date);
    });

    it('should save cash balance notification to database', async () => {
      const totalCash = 500.00;

      const notification = await createCashBalanceNotification(totalCash, adminUserId);

      const savedNotifications = await db.select()
        .from(notificationsTable)
        .where(eq(notificationsTable.id, notification.id))
        .execute();

      expect(savedNotifications).toHaveLength(1);
      expect(savedNotifications[0].type).toBe('cash_balance_info');
      expect(savedNotifications[0].message).toBe('Current organization cash balance: $500.00');
      expect(savedNotifications[0].target_user_id).toBeNull();
    });

    it('should format cash amount correctly with decimals', async () => {
      const totalCash = 99.5;

      const notification = await createCashBalanceNotification(totalCash, adminUserId);

      expect(notification.message).toBe('Current organization cash balance: $99.50');
    });
  });
});
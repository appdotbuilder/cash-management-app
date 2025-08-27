import { serial, text, pgTable, timestamp, numeric, integer, boolean, pgEnum } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Enum for expense categories
export const expenseCategoryEnum = pgEnum('expense_category', [
  'operational',
  'maintenance',
  'event',
  'charity',
  'emergency',
  'other'
]);

// Enum for notification types
export const notificationTypeEnum = pgEnum('notification_type', [
  'payment_reminder',
  'cash_balance_info',
  'news_announcement',
  'event_announcement',
  'expense_update'
]);

// Users table (both admins and members)
export const usersTable = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  name: text('name').notNull(),
  phone: text('phone'), // Nullable
  is_admin: boolean('is_admin').notNull().default(false),
  profile_photo_url: text('profile_photo_url'), // Nullable
  cash_balance: numeric('cash_balance', { precision: 10, scale: 2 }).notNull().default('0'),
  is_active: boolean('is_active').notNull().default(true),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Payments table
export const paymentsTable = pgTable('payments', {
  id: serial('id').primaryKey(),
  member_id: integer('member_id').notNull().references(() => usersTable.id),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  payment_month: text('payment_month').notNull(), // Format: YYYY-MM
  paid_at: timestamp('paid_at').notNull(),
  recorded_by: integer('recorded_by').notNull().references(() => usersTable.id),
  created_at: timestamp('created_at').defaultNow().notNull()
});

// Expenses table
export const expensesTable = pgTable('expenses', {
  id: serial('id').primaryKey(),
  category: expenseCategoryEnum('category').notNull(),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  description: text('description').notNull(),
  expense_date: timestamp('expense_date').notNull(),
  recorded_by: integer('recorded_by').notNull().references(() => usersTable.id),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Notifications table
export const notificationsTable = pgTable('notifications', {
  id: serial('id').primaryKey(),
  type: notificationTypeEnum('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  target_user_id: integer('target_user_id').references(() => usersTable.id), // Nullable for broadcast
  created_by: integer('created_by').notNull().references(() => usersTable.id),
  is_read: boolean('is_read').notNull().default(false),
  created_at: timestamp('created_at').defaultNow().notNull()
});

// Relations
export const usersRelations = relations(usersTable, ({ many }) => ({
  payments: many(paymentsTable),
  recordedPayments: many(paymentsTable, { relationName: 'recorded_by' }),
  recordedExpenses: many(expensesTable),
  createdNotifications: many(notificationsTable, { relationName: 'created_by' }),
  receivedNotifications: many(notificationsTable, { relationName: 'target_user' })
}));

export const paymentsRelations = relations(paymentsTable, ({ one }) => ({
  member: one(usersTable, {
    fields: [paymentsTable.member_id],
    references: [usersTable.id]
  }),
  recorder: one(usersTable, {
    fields: [paymentsTable.recorded_by],
    references: [usersTable.id],
    relationName: 'recorded_by'
  })
}));

export const expensesRelations = relations(expensesTable, ({ one }) => ({
  recorder: one(usersTable, {
    fields: [expensesTable.recorded_by],
    references: [usersTable.id]
  })
}));

export const notificationsRelations = relations(notificationsTable, ({ one }) => ({
  creator: one(usersTable, {
    fields: [notificationsTable.created_by],
    references: [usersTable.id],
    relationName: 'created_by'
  }),
  targetUser: one(usersTable, {
    fields: [notificationsTable.target_user_id],
    references: [usersTable.id],
    relationName: 'target_user'
  })
}));

// TypeScript types for the table schemas
export type User = typeof usersTable.$inferSelect;
export type NewUser = typeof usersTable.$inferInsert;

export type Payment = typeof paymentsTable.$inferSelect;
export type NewPayment = typeof paymentsTable.$inferInsert;

export type Expense = typeof expensesTable.$inferSelect;
export type NewExpense = typeof expensesTable.$inferInsert;

export type Notification = typeof notificationsTable.$inferSelect;
export type NewNotification = typeof notificationsTable.$inferInsert;

// Export all tables for proper query building
export const tables = {
  users: usersTable,
  payments: paymentsTable,
  expenses: expensesTable,
  notifications: notificationsTable
};
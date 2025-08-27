import { z } from 'zod';

// User schema (both admins and members)
export const userSchema = z.object({
  id: z.number(),
  email: z.string(),
  password_hash: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  is_admin: z.boolean(),
  profile_photo_url: z.string().nullable(),
  cash_balance: z.number(),
  is_active: z.boolean(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type User = z.infer<typeof userSchema>;

// Input schema for user login
export const loginInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

export type LoginInput = z.infer<typeof loginInputSchema>;

// Input schema for creating users (admin only)
export const createUserInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string(),
  phone: z.string().nullable(),
  is_admin: z.boolean().default(false)
});

export type CreateUserInput = z.infer<typeof createUserInputSchema>;

// Input schema for updating users
export const updateUserInputSchema = z.object({
  id: z.number(),
  email: z.string().email().optional(),
  name: z.string().optional(),
  phone: z.string().nullable().optional(),
  is_admin: z.boolean().optional(),
  profile_photo_url: z.string().nullable().optional(),
  is_active: z.boolean().optional()
});

export type UpdateUserInput = z.infer<typeof updateUserInputSchema>;

// Input schema for member self-update (limited fields)
export const updateMemberProfileInputSchema = z.object({
  id: z.number(),
  name: z.string().optional(),
  phone: z.string().nullable().optional(),
  profile_photo_url: z.string().nullable().optional()
});

export type UpdateMemberProfileInput = z.infer<typeof updateMemberProfileInputSchema>;

// Payment schema
export const paymentSchema = z.object({
  id: z.number(),
  member_id: z.number(),
  amount: z.number(),
  payment_month: z.string(), // Format: YYYY-MM
  paid_at: z.coerce.date(),
  recorded_by: z.number(), // Admin user ID
  created_at: z.coerce.date()
});

export type Payment = z.infer<typeof paymentSchema>;

// Input schema for recording payments
export const createPaymentInputSchema = z.object({
  member_id: z.number(),
  amount: z.number().positive(),
  payment_month: z.string().regex(/^\d{4}-\d{2}$/), // YYYY-MM format
  recorded_by: z.number()
});

export type CreatePaymentInput = z.infer<typeof createPaymentInputSchema>;

// Expense category enum
export const expenseCategorySchema = z.enum([
  'operational',
  'maintenance',
  'event',
  'charity',
  'emergency',
  'other'
]);

export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;

// Expense schema
export const expenseSchema = z.object({
  id: z.number(),
  category: expenseCategorySchema,
  amount: z.number(),
  description: z.string(),
  expense_date: z.coerce.date(),
  recorded_by: z.number(), // Admin user ID
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Expense = z.infer<typeof expenseSchema>;

// Input schema for creating expenses
export const createExpenseInputSchema = z.object({
  category: expenseCategorySchema,
  amount: z.number().positive(),
  description: z.string().min(1),
  expense_date: z.coerce.date(),
  recorded_by: z.number()
});

export type CreateExpenseInput = z.infer<typeof createExpenseInputSchema>;

// Input schema for updating expenses
export const updateExpenseInputSchema = z.object({
  id: z.number(),
  category: expenseCategorySchema.optional(),
  amount: z.number().positive().optional(),
  description: z.string().min(1).optional(),
  expense_date: z.coerce.date().optional()
});

export type UpdateExpenseInput = z.infer<typeof updateExpenseInputSchema>;

// Notification type enum
export const notificationTypeSchema = z.enum([
  'payment_reminder',
  'cash_balance_info',
  'news_announcement',
  'event_announcement',
  'expense_update'
]);

export type NotificationType = z.infer<typeof notificationTypeSchema>;

// Notification schema
export const notificationSchema = z.object({
  id: z.number(),
  type: notificationTypeSchema,
  title: z.string(),
  message: z.string(),
  target_user_id: z.number().nullable(), // null means broadcast to all
  created_by: z.number(), // Admin user ID
  is_read: z.boolean(),
  created_at: z.coerce.date()
});

export type Notification = z.infer<typeof notificationSchema>;

// Input schema for creating notifications
export const createNotificationInputSchema = z.object({
  type: notificationTypeSchema,
  title: z.string().min(1),
  message: z.string().min(1),
  target_user_id: z.number().nullable(), // null for broadcast
  created_by: z.number()
});

export type CreateNotificationInput = z.infer<typeof createNotificationInputSchema>;

// Dashboard summary schema for admin
export const adminDashboardSummarySchema = z.object({
  total_cash_collected: z.number(),
  active_members_count: z.number(),
  current_month_income: z.number(),
  current_month_expenses: z.number(),
  overdue_members_count: z.number()
});

export type AdminDashboardSummary = z.infer<typeof adminDashboardSummarySchema>;

// Dashboard summary schema for members
export const memberDashboardSummarySchema = z.object({
  current_month_payment_status: z.boolean(),
  total_organization_cash: z.number(),
  latest_expense: expenseSchema.nullable(),
  unread_notifications_count: z.number()
});

export type MemberDashboardSummary = z.infer<typeof memberDashboardSummarySchema>;

// Payment history schema
export const paymentHistorySchema = z.object({
  payment_month: z.string(),
  amount: z.number().nullable(),
  paid_at: z.coerce.date().nullable(),
  is_paid: z.boolean()
});

export type PaymentHistory = z.infer<typeof paymentHistorySchema>;

// Report input schema
export const monthlyReportInputSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12)
});

export type MonthlyReportInput = z.infer<typeof monthlyReportInputSchema>;

// Monthly report schema
export const monthlyReportSchema = z.object({
  year: z.number(),
  month: z.number(),
  total_income: z.number(),
  total_expenses: z.number(),
  net_cash_flow: z.number(),
  payments_count: z.number(),
  expenses_count: z.number(),
  overdue_members: z.array(z.object({
    id: z.number(),
    name: z.string(),
    phone: z.string().nullable()
  }))
});

export type MonthlyReport = z.infer<typeof monthlyReportSchema>;

// Chart data schema
export const chartDataSchema = z.object({
  labels: z.array(z.string()),
  income_data: z.array(z.number()),
  expense_data: z.array(z.number())
});

export type ChartData = z.infer<typeof chartDataSchema>;

// Auth response schema
export const authResponseSchema = z.object({
  user: userSchema,
  token: z.string()
});

export type AuthResponse = z.infer<typeof authResponseSchema>;
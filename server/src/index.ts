import { initTRPC } from '@trpc/server';
import { createHTTPServer } from '@trpc/server/adapters/standalone';
import 'dotenv/config';
import cors from 'cors';
import superjson from 'superjson';
import { z } from 'zod';

// Import schemas
import {
  loginInputSchema,
  createUserInputSchema,
  updateUserInputSchema,
  updateMemberProfileInputSchema,
  createPaymentInputSchema,
  createExpenseInputSchema,
  updateExpenseInputSchema,
  createNotificationInputSchema,
  monthlyReportInputSchema
} from './schema';

// Import handlers
import { login, verifyToken } from './handlers/auth';
import {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  updateMemberProfile,
  deleteUser,
  getActiveMembers
} from './handlers/users';
import {
  createPayment,
  getPaymentsByMonth,
  getMemberPaymentHistory,
  getAllPayments,
  getMemberPaymentStatus,
  getOverdueMembers
} from './handlers/payments';
import {
  createExpense,
  getAllExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
  getExpensesByMonth,
  getLatestExpense
} from './handlers/expenses';
import {
  createNotification,
  getUserNotifications,
  markNotificationAsRead,
  getUnreadNotificationsCount,
  createPaymentReminders,
  createCashBalanceNotification
} from './handlers/notifications';
import {
  getAdminDashboardSummary,
  getMemberDashboardSummary,
  getTotalOrganizationCash
} from './handlers/dashboard';
import {
  generateMonthlyReport,
  getIncomeExpenseChartData,
  getOverdueReport,
  getExpensesByCategory
} from './handlers/reports';

const t = initTRPC.create({
  transformer: superjson,
});

const publicProcedure = t.procedure;
const router = t.router;

const appRouter = router({
  // Health check
  healthcheck: publicProcedure.query(() => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }),

  // Authentication
  login: publicProcedure
    .input(loginInputSchema)
    .mutation(({ input }) => login(input)),

  verifyToken: publicProcedure
    .input(z.string())
    .query(({ input }) => verifyToken(input)),

  // User management
  getAllUsers: publicProcedure
    .query(() => getAllUsers()),

  getUserById: publicProcedure
    .input(z.number())
    .query(({ input }) => getUserById(input)),

  createUser: publicProcedure
    .input(createUserInputSchema)
    .mutation(({ input }) => createUser(input)),

  updateUser: publicProcedure
    .input(updateUserInputSchema)
    .mutation(({ input }) => updateUser(input)),

  updateMemberProfile: publicProcedure
    .input(updateMemberProfileInputSchema)
    .mutation(({ input }) => updateMemberProfile(input)),

  deleteUser: publicProcedure
    .input(z.number())
    .mutation(({ input }) => deleteUser(input)),

  getActiveMembers: publicProcedure
    .query(() => getActiveMembers()),

  // Payment management
  createPayment: publicProcedure
    .input(createPaymentInputSchema)
    .mutation(({ input }) => createPayment(input)),

  getPaymentsByMonth: publicProcedure
    .input(z.string())
    .query(({ input }) => getPaymentsByMonth(input)),

  getMemberPaymentHistory: publicProcedure
    .input(z.number())
    .query(({ input }) => getMemberPaymentHistory(input)),

  getAllPayments: publicProcedure
    .query(() => getAllPayments()),

  getMemberPaymentStatus: publicProcedure
    .input(z.object({ memberId: z.number(), paymentMonth: z.string() }))
    .query(({ input }) => getMemberPaymentStatus(input.memberId, input.paymentMonth)),

  getOverdueMembers: publicProcedure
    .input(z.string())
    .query(({ input }) => getOverdueMembers(input)),

  // Expense management
  createExpense: publicProcedure
    .input(createExpenseInputSchema)
    .mutation(({ input }) => createExpense(input)),

  getAllExpenses: publicProcedure
    .query(() => getAllExpenses()),

  getExpenseById: publicProcedure
    .input(z.number())
    .query(({ input }) => getExpenseById(input)),

  updateExpense: publicProcedure
    .input(updateExpenseInputSchema)
    .mutation(({ input }) => updateExpense(input)),

  deleteExpense: publicProcedure
    .input(z.number())
    .mutation(({ input }) => deleteExpense(input)),

  getExpensesByMonth: publicProcedure
    .input(z.object({ year: z.number(), month: z.number() }))
    .query(({ input }) => getExpensesByMonth(input.year, input.month)),

  getLatestExpense: publicProcedure
    .query(() => getLatestExpense()),

  // Notification management
  createNotification: publicProcedure
    .input(createNotificationInputSchema)
    .mutation(({ input }) => createNotification(input)),

  getUserNotifications: publicProcedure
    .input(z.number())
    .query(({ input }) => getUserNotifications(input)),

  markNotificationAsRead: publicProcedure
    .input(z.object({ notificationId: z.number(), userId: z.number() }))
    .mutation(({ input }) => markNotificationAsRead(input.notificationId, input.userId)),

  getUnreadNotificationsCount: publicProcedure
    .input(z.number())
    .query(({ input }) => getUnreadNotificationsCount(input)),

  createPaymentReminders: publicProcedure
    .input(z.array(z.object({ id: z.number(), name: z.string() })))
    .mutation(({ input }) => createPaymentReminders(input)),

  createCashBalanceNotification: publicProcedure
    .input(z.object({ totalCash: z.number(), createdBy: z.number() }))
    .mutation(({ input }) => createCashBalanceNotification(input.totalCash, input.createdBy)),

  // Dashboard
  getAdminDashboardSummary: publicProcedure
    .query(() => getAdminDashboardSummary()),

  getMemberDashboardSummary: publicProcedure
    .input(z.number())
    .query(({ input }) => getMemberDashboardSummary(input)),

  getTotalOrganizationCash: publicProcedure
    .query(() => getTotalOrganizationCash()),

  // Reports and analytics
  generateMonthlyReport: publicProcedure
    .input(monthlyReportInputSchema)
    .query(({ input }) => generateMonthlyReport(input)),

  getIncomeExpenseChartData: publicProcedure
    .input(z.number().optional())
    .query(({ input }) => getIncomeExpenseChartData(input)),

  getOverdueReport: publicProcedure
    .query(() => getOverdueReport()),

  getExpensesByCategory: publicProcedure
    .input(z.object({ year: z.number(), month: z.number() }))
    .query(({ input }) => getExpensesByCategory(input.year, input.month))
});

export type AppRouter = typeof appRouter;

async function start() {
  const port = process.env['SERVER_PORT'] || 2022;
  const server = createHTTPServer({
    middleware: (req, res, next) => {
      cors()(req, res, next);
    },
    router: appRouter,
    createContext() {
      return {};
    },
  });
  server.listen(port);
  console.log(`TRPC server listening at port: ${port}`);
}

start();
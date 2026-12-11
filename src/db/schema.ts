import { pgTable, serial, varchar, integer, boolean, text, timestamp, index } from "drizzle-orm/pg-core";

// ─────────────────────────────────────────────────────────────────────────────
// STUDENTS (roster)
// ─────────────────────────────────────────────────────────────────────────────
export const students = pgTable("students", {
  id: serial("id").primaryKey(),
  rollNumber: varchar("roll_number", { length: 50 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull(),
  block: varchar("block", { length: 1 }).notNull(), // A, B, C, D
  roomNumber: varchar("room_number", { length: 20 }).notNull(),
  course: varchar("course", { length: 100 }).notNull(),
  yearOfJoining: integer("year_of_joining").notNull(),
  phone: varchar("phone", { length: 10 }), // 10-digit mobile; nullable, set at first canteen checkout
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// COMPLAINTS
// Stores snapshots of student data at submission time so later roster
// changes do not alter historical complaints.
// ─────────────────────────────────────────────────────────────────────────────
export const complaints = pgTable("complaints", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").references(() => students.id),
  rollNumber: varchar("roll_number", { length: 50 }).notNull(),
  // Immutable snapshot fields
  nameSnapshot: varchar("name_snapshot", { length: 255 }).notNull(),
  courseSnapshot: varchar("course_snapshot", { length: 100 }).notNull(),
  yearOfStudySnapshot: varchar("year_of_study_snapshot", { length: 20 }).notNull(), // e.g. "3rd Year"
  blockRoomSnapshot: varchar("block_room_snapshot", { length: 20 }).notNull(), // e.g. "A-214"
  // Complaint data
  meal: varchar("meal", { length: 20 }).notNull(), // 'breakfast' | 'lunch' | 'dinner' | 'gala_dinner'
  complaintText: text("complaint_text").notNull(),
  // Soft delete
  isDeleted: boolean("is_deleted").notNull().default(false),
  deletedAt: timestamp("deleted_at"),
  deletedBy: varchar("deleted_by", { length: 100 }),
  deletedReason: text("deleted_reason"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// SMC USERS
// ─────────────────────────────────────────────────────────────────────────────
export const smcUsers = pgTable("smc_users", {
  id: serial("id").primaryKey(),
  rollNumber: varchar("roll_number", { length: 50 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// ADMINS
// ─────────────────────────────────────────────────────────────────────────────
export const admins = pgTable("admins", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 100 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// GALA DINNER DATES
// Admin-configured dates when Gala Dinner replaces Dinner.
// Stored as 'YYYY-MM-DD' strings in IST.
// ─────────────────────────────────────────────────────────────────────────────
export const galaDates = pgTable("gala_dates", {
  id: serial("id").primaryKey(),
  galaDate: varchar("gala_date", { length: 10 }).notNull().unique(), // 'YYYY-MM-DD' IST
  description: text("description"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// LOGIN ATTEMPTS
// Immutable audit log of all authentication attempts (boarder, SMC, admin).
// Used for rate limiting and lockout enforcement.
// ─────────────────────────────────────────────────────────────────────────────
export const loginAttempts = pgTable("login_attempts", {
  id: serial("id").primaryKey(),
  identifier: varchar("identifier", { length: 100 }).notNull(), // roll_number or username
  ipAddress: varchar("ip_address", { length: 45 }).notNull(),   // supports IPv6
  userAgent: text("user_agent"),
  outcome: varchar("outcome", { length: 20 }).notNull(),        // 'success' | 'failure' | 'lockout'
  userType: varchar("user_type", { length: 20 }).notNull().default("boarder"), // 'boarder' | 'smc' | 'admin'
  attemptedAt: timestamp("attempted_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// SUBMISSION LOG
// Log of all complaint submission attempts with outcome.
// ─────────────────────────────────────────────────────────────────────────────
export const submissionLog = pgTable("submission_log", {
  id: serial("id").primaryKey(),
  rollNumber: varchar("roll_number", { length: 50 }).notNull(),
  ipAddress: varchar("ip_address", { length: 45 }).notNull(),
  userAgent: text("user_agent"),
  meal: varchar("meal", { length: 20 }),
  outcome: varchar("outcome", { length: 50 }).notNull(), // 'success' | 'rate_limit_meal' | 'rate_limit_day' | 'rate_limit_ip' | 'duplicate' | 'honeypot' | 'validation_error'
  attemptedAt: timestamp("attempted_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// LOCKOUTS
// Active lockout records for roll numbers and IPs.
// A lockout exists if locked_until > NOW().
// ─────────────────────────────────────────────────────────────────────────────
export const lockouts = pgTable("lockouts", {
  id: serial("id").primaryKey(),
  keyType: varchar("key_type", { length: 20 }).notNull(), // 'roll_number' | 'ip'
  keyValue: varchar("key_value", { length: 100 }).notNull(),
  lockedUntil: timestamp("locked_until").notNull(),
  reason: varchar("reason", { length: 50 }).notNull().default("login_failures"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT LOG
// Immutable record of all administrative actions.
// ─────────────────────────────────────────────────────────────────────────────
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  actorType: varchar("actor_type", { length: 20 }).notNull(), // 'admin' | 'system'
  actorId: varchar("actor_id", { length: 100 }).notNull(),    // username
  action: varchar("action", { length: 100 }).notNull(),       // e.g. 'delete_complaint', 'create_smc_user'
  targetType: varchar("target_type", { length: 50 }),         // e.g. 'complaint', 'smc_user', 'roster'
  targetId: varchar("target_id", { length: 100 }),
  details: text("details"),                                    // JSON string with additional context
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// CANTEEN USERS
// Canteen staff accounts, created by admins. Usernames are stored lowercase.
// ─────────────────────────────────────────────────────────────────────────────
export const canteenUsers = pgTable("canteen_users", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 50 }).notNull().unique(), // stored lowercase
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// MENU ITEMS
// Editable by canteen staff and admins. Items are soft-hidden (isHidden) rather
// than deleted so past orders keep their snapshots intact.
// ─────────────────────────────────────────────────────────────────────────────
export const menuItems = pgTable("menu_items", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  category: varchar("category", { length: 50 }).notNull(),
  price: integer("price").notNull(), // full-portion price, whole INR
  halfPrice: integer("half_price"), // optional half-portion price, whole INR; null = no half portion
  inStock: boolean("in_stock").notNull().default(true),
  isHidden: boolean("is_hidden").notNull().default(false), // soft-hide
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ─────────────────────────────────────────────────────────────────────────────
// CANTEEN SETTINGS
// Single-row table (row id 1) holding the canteen Open/Closed toggle.
// ─────────────────────────────────────────────────────────────────────────────
export const canteenSettings = pgTable("canteen_settings", {
  id: serial("id").primaryKey(),
  isOpen: boolean("is_open").notNull().default(false),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  updatedBy: varchar("updated_by", { length: 100 }), // username of last toggler
});

// ─────────────────────────────────────────────────────────────────────────────
// CANTEEN ORDER STATUSES
// Allowed transitions:
//   placed   → accepted   (canteen)
//   accepted → delivered  (canteen)
//   placed | accepted → rejected  (canteen)
//   placed   → cancelled  (student, only while still placed)
// Terminal: delivered, rejected, cancelled.
// ─────────────────────────────────────────────────────────────────────────────
export const ORDER_STATUSES = ["placed", "accepted", "delivered", "rejected", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// CANTEEN ORDERS
// Snapshots of student details at order time. Pay on Delivery only.
// ─────────────────────────────────────────────────────────────────────────────
export const canteenOrders = pgTable(
  "canteen_orders",
  {
    id: serial("id").primaryKey(),
    studentId: integer("student_id").notNull().references(() => students.id),
    rollNumber: varchar("roll_number", { length: 50 }).notNull(),
    nameSnapshot: varchar("name_snapshot", { length: 255 }).notNull(),
    blockRoomSnapshot: varchar("block_room_snapshot", { length: 20 }).notNull(), // e.g. "A-214"
    phone: varchar("phone", { length: 10 }).notNull(),
    deliveryNote: varchar("delivery_note", { length: 200 }),
    status: varchar("status", { length: 20 }).notNull().default("placed"), // OrderStatus
    totalAmount: integer("total_amount").notNull(), // whole INR
    rejectReason: text("reject_reason"),
    placedAt: timestamp("placed_at").notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at"),
    deliveredAt: timestamp("delivered_at"),
    rejectedAt: timestamp("rejected_at"),
    cancelledAt: timestamp("cancelled_at"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("canteen_orders_status_placed_at_idx").on(table.status, table.placedAt),
    index("canteen_orders_student_id_idx").on(table.studentId),
  ]
);

// ─────────────────────────────────────────────────────────────────────────────
// CANTEEN ORDER ITEMS
// Line items with name/price snapshots. Each line also snapshots the portion
// (half/full) chosen at order time. menuItemId is nullable so hiding or
// removing a menu item never breaks order history.
// ─────────────────────────────────────────────────────────────────────────────
export const canteenOrderItems = pgTable("canteen_order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => canteenOrders.id),
  menuItemId: integer("menu_item_id").references(() => menuItems.id),
  itemNameSnapshot: varchar("item_name_snapshot", { length: 100 }).notNull(),
  portion: varchar("portion", { length: 4 }).notNull().default("full"), // 'full' | 'half' (see PORTIONS in src/lib/canteen-orders-shared.ts)
  unitPrice: integer("unit_price").notNull(), // whole INR at order time
  quantity: integer("quantity").notNull(),
});

// Export all table types for use in queries
export type Student = typeof students.$inferSelect;
export type NewStudent = typeof students.$inferInsert;
export type Complaint = typeof complaints.$inferSelect;
export type NewComplaint = typeof complaints.$inferInsert;
export type SmcUser = typeof smcUsers.$inferSelect;
export type Admin = typeof admins.$inferSelect;
export type GalaDate = typeof galaDates.$inferSelect;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type SubmissionLogEntry = typeof submissionLog.$inferSelect;
export type Lockout = typeof lockouts.$inferSelect;
export type AuditLogEntry = typeof auditLog.$inferSelect;
export type CanteenUser = typeof canteenUsers.$inferSelect;
export type NewCanteenUser = typeof canteenUsers.$inferInsert;
export type MenuItem = typeof menuItems.$inferSelect;
export type NewMenuItem = typeof menuItems.$inferInsert;
export type CanteenSettings = typeof canteenSettings.$inferSelect;
export type CanteenOrder = typeof canteenOrders.$inferSelect;
export type NewCanteenOrder = typeof canteenOrders.$inferInsert;
export type CanteenOrderItem = typeof canteenOrderItems.$inferSelect;
export type NewCanteenOrderItem = typeof canteenOrderItems.$inferInsert;

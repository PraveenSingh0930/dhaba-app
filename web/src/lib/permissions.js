// Mirrors the database rules. The database is the real enforcement; this only controls what the UI shows.
// Platform owner is shown as admin inside every shop (see ShopApp), so these checks only need the shop roles.
export const ROLE_LABELS = {
  admin: 'Admin',
  manager: 'Manager',
  employee: 'Employee',
}

export const ROLES = ['admin', 'manager', 'employee']

export const canManageUsers = (role) => role === 'admin'

// Admin and Manager can change the menu and stock; Employees only view it
export const canManageMenu = (role) => role === 'admin' || role === 'manager'

// Reports and the Dashboard show the shop's income and profit: Admin only
export const canSeeReports = (role) => role === 'admin'
export const canSeeIncome = (role) => role === 'admin'

// Discount on a bill, in percent: Admin any amount, Manager up to 10, others none.
// The database enforces the same cap in create_bill.
export const maxDiscountPct = (role) => (role === 'admin' ? 100 : role === 'manager' ? 10 : 0)

// Only the shop Admin can cancel bills
export const canCancelBills = (role) => role === 'admin'

// Per-shop feature switches, set by the platform owner. A switch that is not set means the feature is on.
export const featureOn = (tenant, key) => tenant?.features?.[key] !== false

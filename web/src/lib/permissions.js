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

// Reports show food cost and cash: Admin and Manager only
export const canSeeReports = (role) => role === 'admin' || role === 'manager'

// Only the shop Admin can cancel bills
export const canCancelBills = (role) => role === 'admin'

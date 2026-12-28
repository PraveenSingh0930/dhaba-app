// Mirrors the database rules in supabase migrations. The database is the real enforcement; this only controls what the UI shows.
export const ROLE_LABELS = {
  superadmin: 'SuperAdmin',
  admin: 'Admin',
  manager: 'Manager',
  employee: 'Employee',
}

export const canManageUsers = (role) => role === 'superadmin' || role === 'admin'

// Roles a user may assign to others
export function assignableRoles(role) {
  if (role === 'superadmin') return ['superadmin', 'admin', 'manager', 'employee']
  if (role === 'admin') return ['manager', 'employee']
  return []
}

// Whether the signed-in user may change a given profile
export function canEditProfile(me, target) {
  if (me.role === 'superadmin') return true
  if (me.role === 'admin') return ['manager', 'employee'].includes(target.role)
  return false
}

// SuperAdmin, Admin and Manager can change the menu; Employees only view it
export const canManageMenu = (role) => ['superadmin', 'admin', 'manager'].includes(role)

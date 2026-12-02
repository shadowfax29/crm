import { APP_MODULES, emptyPrivileges, fullPrivileges } from '../constants/modules'
import { roleService } from '../services/roleService'

export const sanitizeUser = (record) => {
  if (!record) return null
  const { password: _pw, ...safe } = record
  const role = roleService.get(record.roleId)
  return {
    ...safe,
    role: role?.name || record.role || 'Unassigned',
    roleStatus: role?.status || 'Active',
  }
}

export const canUser = (user, moduleKey, action = 'view') => {
  if (!user || user.status === 'Inactive') return false
  if (user.isRoot) return true
  const role = roleService.get(user.roleId)
  if (!role || role.status === 'Inactive') return false
  if (action !== 'view' && !role.privileges?.[moduleKey]?.view) return false
  return !!role.privileges?.[moduleKey]?.[action]
}

export const privilegesForUser = (user) => {
  if (!user) return emptyPrivileges()
  if (user.isRoot) return fullPrivileges()
  const role = roleService.get(user.roleId)
  return role?.privileges || emptyPrivileges()
}

export const visibleModules = (user, group) =>
  APP_MODULES.filter((m) => (!group || m.group === group) && canUser(user, m.key, 'view'))

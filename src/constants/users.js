import { userService } from '../services/userService'

export const findUserByEmail = (email) => userService.findByEmail(email)
export const findUserById = (id) => userService.get(id)

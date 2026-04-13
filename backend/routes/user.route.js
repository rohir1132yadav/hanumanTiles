import {Router} from 'express'
import {
  approveAdminRequestController,
  getPendingAdminRequestsController,
  loginController,
  registerUserController,
  rejectAdminRequestController
} from '../controllers/user.controller.js'
import { auth, isAdmin } from '../middleware/auth.js'

const userRouter =Router()

userRouter.post('/register', registerUserController)
userRouter.post('/login', loginController)
userRouter.get('/admin/pending', auth, isAdmin, getPendingAdminRequestsController)
userRouter.post('/admin/approve/:id', auth, isAdmin, approveAdminRequestController)
userRouter.post('/admin/reject/:id', auth, isAdmin, rejectAdminRequestController)

export default userRouter

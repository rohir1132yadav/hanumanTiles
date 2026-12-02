import { Router } from 'express'
import {
  approveAdminRequestController,
  getPendingAdminRequestsController,
  loginController,
  logoutController,
  registerUserController,
  rejectAdminRequestController,
  verifyEmailController,
  forgotPasswordController,
  verifyForgotPasswordOtp,
  resetpassword,
  refreshToken,
  userDetails,
  updateUserDetails,
  uploadAvatar,
} from '../controllers/user.controller.js'
import { auth, isAdmin } from '../middleware/auth.js'
import upload from '../middleware/upload.js'

const userRouter = Router()

// ── Public Routes ──
userRouter.post('/register', registerUserController)
userRouter.post('/login', loginController)
userRouter.post('/verify-email', verifyEmailController)
userRouter.post('/forgot-password', forgotPasswordController)
userRouter.post('/verify-forgot-password-otp', verifyForgotPasswordOtp)
userRouter.post('/reset-password', resetpassword)
userRouter.post('/refresh-token', refreshToken)

// ── Authenticated Routes ──
userRouter.post('/logout', auth, logoutController)
userRouter.get('/user-details', auth, userDetails)
userRouter.put('/update-user', auth, updateUserDetails)
userRouter.put('/upload-avatar', auth, upload.single('avatar'), uploadAvatar)

// ── Admin Routes ──
userRouter.get('/admin/pending', auth, isAdmin, getPendingAdminRequestsController)
userRouter.post('/admin/approve/:id', auth, isAdmin, approveAdminRequestController)
userRouter.post('/admin/reject/:id', auth, isAdmin, rejectAdminRequestController)

export default userRouter

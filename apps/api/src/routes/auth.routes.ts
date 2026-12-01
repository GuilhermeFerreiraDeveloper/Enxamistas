import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import { rateLimit } from '../middlewares/rateLimit.middleware';

const router = Router();
const authController = new AuthController();

router.post(
  '/register',
  rateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'auth_register' }),
  authController.register
);
router.post(
  '/login',
  rateLimit({ windowMs: 60_000, max: 15, keyPrefix: 'auth_login', passportField: 'passport' }),
  authController.login
);
router.get(
  '/google',
  rateLimit({ windowMs: 60_000, max: 20, keyPrefix: 'auth_google_start' }),
  authController.googleStart
);
router.get('/google/callback', authController.googleCallback);
router.post(
  '/google/link',
  rateLimit({ windowMs: 60_000, max: 10, keyPrefix: 'auth_google_link' }),
  authMiddleware,
  authController.googleLinkStart
);
router.get('/google/status', authMiddleware, authController.googleStatus);
router.post(
  '/google/register',
  rateLimit({ windowMs: 60_000, max: 5, keyPrefix: 'auth_google_register' }),
  authController.registerGoogle
);
router.post('/logout', authController.logout);
router.put('/password', authMiddleware, authController.changePassword);
router.get('/me', authMiddleware, authController.me);

export default router;

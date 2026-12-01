import { NextFunction, Request, Response } from 'express';
import { AuthService } from '../services/auth.service';
import { changePasswordSchema, registerSchema, loginSchema } from '@enxamistas/shared';
import { env } from '../config/env';
import { GoogleAuthService } from '../services/google-auth.service';
import jwt from 'jsonwebtoken';

const authService = new AuthService();
const googleAuthService = new GoogleAuthService();

function getCookieOptions() {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export class AuthController {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const validatedData = registerSchema.parse(req.body);
      const token = await authService.register(validatedData);

      res.cookie('token', token, getCookieOptions());
      res.status(201).json({ message: 'Usuário criado com sucesso' });
    } catch (error) {
      next(error);
    }
  }

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const validatedData = loginSchema.parse(req.body);
      const token = await authService.login(validatedData);

      res.cookie('token', token, getCookieOptions());
      res.status(200).json({ message: 'Login realizado com sucesso' });
    } catch (error) {
      next(error);
    }
  }

  async googleStart(req: Request, res: Response, next: NextFunction) {
    try {
      const intent = req.query.intent === 'signup' ? 'signup' : 'login';
      const { state, authorizationUrl } = googleAuthService.beginAuthorization(intent);
      res.cookie('google_oauth_state', state, {
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: 10 * 60 * 1000,
        path: '/',
      });
      res.redirect(302, authorizationUrl);
    } catch (error) {
      next(error);
    }
  }

  async googleLinkStart(req: any, res: Response, next: NextFunction) {
    try {
      const { state, authorizationUrl } = googleAuthService.beginAuthorization('link', req.user.id);
      res.cookie('google_oauth_state', state, {
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: 10 * 60 * 1000,
        path: '/',
      });
      res.status(200).json({ authorizationUrl });
    } catch (error) {
      next(error);
    }
  }

  async googleCallback(req: Request, res: Response) {
    const frontend = env.FRONTEND_URL.split(',')[0].trim().replace(/\/$/, '');
    const clearOAuthCookies = () => {
      const options = {
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: env.NODE_ENV === 'production' ? 'none' as const : 'lax' as const,
        path: '/',
      };
      res.clearCookie('google_oauth_state', options);
    };

    try {
      if (typeof req.query.error === 'string') {
        throw new Error('GOOGLE_AUTH_CANCELLED');
      }
      if (typeof req.query.code !== 'string' || typeof req.query.state !== 'string') {
        throw new Error('GOOGLE_RESPONSE_INVALID');
      }

      const result = await googleAuthService.completeAuthorization(
        req.query.code,
        req.query.state,
        req.cookies?.google_oauth_state
      );
      clearOAuthCookies();

      if (result.type === 'signup') {
        res.cookie('google_signup_ticket', result.ticket, {
          httpOnly: true,
          secure: env.NODE_ENV === 'production',
          sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
          maxAge: 15 * 60 * 1000,
          path: '/',
        });
        return res.redirect(302, `${frontend}/cadastro?google=ready`);
      }
      if (result.type === 'linked') {
        return res.redirect(302, `${frontend}/perfil?google=linked`);
      }

      res.cookie('token', result.token, getCookieOptions());
      return res.redirect(302, `${frontend}/dashboard`);
    } catch (error: any) {
      clearOAuthCookies();
      res.clearCookie('google_signup_ticket', {
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: env.NODE_ENV === 'production' ? 'none' as const : 'lax' as const,
        path: '/',
      });
      const code = error?.code;
      let intent: string | undefined;
      try {
        intent = typeof req.query.state === 'string'
          ? (jwt.verify(req.query.state, env.JWT_SECRET) as jwt.JwtPayload).intent as string | undefined
          : undefined;
      } catch {
        intent = undefined;
      }
      if (intent === 'link') {
        return res.redirect(302, `${frontend}/perfil?google=error`);
      }
      if (intent === 'signup') {
        return res.redirect(302, `${frontend}/cadastro?google=error`);
      }
      const destination = code === 'REGISTRATION_PENDING'
        ? 'pending'
        : code === 'REGISTRATION_REJECTED'
          ? 'rejected'
          : code === 'GOOGLE_ACCOUNT_NOT_LINKED'
            ? 'unlinked'
            : 'error';
      return res.redirect(302, `${frontend}/login?google=${destination}`);
    }
  }

  async registerGoogle(req: Request, res: Response, next: NextFunction) {
    try {
      const validatedData = registerSchema.parse(req.body);
      const result = await googleAuthService.registerWithGoogle(validatedData, req.cookies?.google_signup_ticket);
      res.clearCookie('google_signup_ticket', {
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
        path: '/',
      });
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  async googleStatus(req: any, res: Response, next: NextFunction) {
    try {
      res.status(200).json(await googleAuthService.getGoogleLinkStatus(req.user.id));
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req: any, res: Response, next: NextFunction) {
    try {
      const data = changePasswordSchema.parse(req.body);
      const token = await authService.changePassword(req.user.id, data.currentPassword, data.newPassword);
      res.cookie('token', token, getCookieOptions());
      res.status(200).json({ message: 'Senha alterada com sucesso.' });
    } catch (error) {
      next(error);
    }
  }

  async logout(_req: Request, res: Response) {
    const isProd = env.NODE_ENV === 'production';
    res.clearCookie('token', {
      httpOnly: true,
      secure: isProd,
      sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    });
    res.status(200).json({ message: 'Logout realizado com sucesso' });
  }

  async me(req: any, res: Response) {
    res.status(200).json({ user: req.user });
  }
}

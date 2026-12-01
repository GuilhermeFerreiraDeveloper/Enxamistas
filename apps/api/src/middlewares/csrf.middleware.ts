import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfMiddleware(req: Request, res: Response, next: NextFunction) {
  const hasSessionCookie = Boolean(req.cookies?.token);
  const hasGoogleSignupCookie = Boolean(req.cookies?.google_signup_ticket);
  if (env.NODE_ENV !== 'production' || !MUTATING_METHODS.has(req.method) || (!hasSessionCookie && !hasGoogleSignupCookie)) {
    return next();
  }

  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');
  let requestOrigin: string;
  try {
    const source = originHeader || refererHeader;
    if (!source) throw new Error('Missing request origin');
    requestOrigin = new URL(source).origin;
  } catch {
    return res.status(403).json({ error: 'Origem da requisição não autorizada.', code: 'CSRF_FORBIDDEN' });
  }

  const allowedOrigins = env.FRONTEND_URL.split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      try {
        return new URL(value).origin;
      } catch {
        return null;
      }
    })
    .filter((origin): origin is string => origin !== null);

  if (!allowedOrigins.includes(requestOrigin)) {
    return res.status(403).json({ error: 'Origem da requisição não autorizada.', code: 'CSRF_FORBIDDEN' });
  }

  return next();
}

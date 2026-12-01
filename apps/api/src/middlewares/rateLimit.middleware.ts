import { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const store = new Map<string, Bucket>();

// Cleanup expired entries periodically so memory stays bounded on free tiers
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of store.entries()) {
    if (bucket.resetAt <= now) {
      store.delete(key);
    }
  }
}, 60_000).unref();

export function rateLimit(options: { windowMs: number; max: number; keyPrefix: string; passportField?: string }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const userId = (req as any).user?.id || '';
    const keys = [`${options.keyPrefix}:${ip}:${userId}`];
    if (options.passportField) {
      const passport = (req.body as Record<string, unknown> | undefined)?.[options.passportField];
      if (typeof passport === 'string' && passport.trim()) {
        keys.push(`${options.keyPrefix}:passport:${passport.trim().toLowerCase()}`);
      }
    }
    const now = Date.now();

    for (const key of keys) {
      const bucket = store.get(key);
      if (bucket && bucket.resetAt > now && bucket.count >= options.max) {
        const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
        res.setHeader('Retry-After', String(retryAfterSec));
        return res.status(429).json({
          error: 'Muitas tentativas. Aguarde alguns instantes antes de tentar novamente.',
          code: 'RATE_LIMITED',
        });
      }
    }

    for (const key of keys) {
      const bucket = store.get(key);
      if (!bucket || bucket.resetAt <= now) {
        store.set(key, { count: 1, resetAt: now + options.windowMs });
      } else {
        bucket.count += 1;
      }
    }
    return next();
  };
}

import { Request, Response, NextFunction } from 'express';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

export function createRateLimiter(maxRequests: number, windowMs: number = 60000) {
  const store = new Map<string, RateLimitRecord>();

  return (req: Request, res: Response, next: NextFunction): void => {
    // Clean expired entries periodically
    const now = Date.now();
    const identifier = req.user?.id || req.ip || req.socket.remoteAddress || 'unknown';

    let record = store.get(identifier);
    if (!record || record.resetAt <= now) {
      record = { count: 1, resetAt: now + windowMs };
      store.set(identifier, record);
      return next();
    }

    if (record.count >= maxRequests) {
      const retryAfter = Math.ceil((record.resetAt - now) / 1000);
      res.setHeader('Retry-After', retryAfter);
      res.status(429).json({
        error: 'Too Many Requests',
        message: `Rate limit exceeded. Please retry in ${retryAfter} seconds.`,
      });
      return;
    }

    record.count++;
    next();
  };
}

export const authRateLimiter = createRateLimiter(15, 60000); // 15 requests per minute
export const apiRateLimiter = createRateLimiter(100, 60000); // 100 requests per minute

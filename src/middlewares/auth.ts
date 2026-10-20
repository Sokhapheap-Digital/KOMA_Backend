import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt.js';

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required (Bearer).' });
    return;
  }

  const token = authHeader.split(' ')[1];
  const { valid, payload, error } = verifyAccessToken(token);

  if (!valid || !payload || payload.type !== 'access') {
    res.status(401).json({ error: error || 'Invalid or expired access token.' });
    return;
  }

  req.user = {
    id: payload.sub,
    telegramId: payload.telegramId,
    preferredLanguage: payload.preferredLanguage || 'kh',
  };

  next();
}

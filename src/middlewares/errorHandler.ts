import { Request, Response, NextFunction } from 'express';

// PostgreSQL error codes caused by bad client input rather than server faults.
const PG_CLIENT_ERRORS: Record<string, { status: number; message: string }> = {
  '22P02': { status: 400, message: 'Invalid identifier or value format.' },
  '22001': { status: 400, message: 'A submitted value is too long.' },
  '22007': { status: 400, message: 'Invalid date value.' },
  '22008': { status: 400, message: 'Invalid date value.' },
  '23505': { status: 409, message: 'This record already exists.' },
};

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const pgError = typeof err?.code === 'string' ? PG_CLIENT_ERRORS[err.code] : undefined;

  let statusCode = typeof err?.statusCode === 'number' ? err.statusCode : typeof err?.status === 'number' ? err.status : 500;
  let message: string = err?.message || 'Internal Server Error';

  if (pgError) {
    statusCode = pgError.status;
    message = pgError.message;
  } else if (err?.name === 'MulterError') {
    statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
  }

  if (statusCode >= 500) {
    console.error('Unhandled server error:', err);
    if (process.env.NODE_ENV === 'production') {
      message = 'Internal Server Error';
    }
  } else {
    console.warn(`Request error ${statusCode} on ${req.method} ${req.originalUrl}: ${err?.message}`);
  }

  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === 'development' && statusCode >= 500 ? { stack: err?.stack } : {}),
  });
}

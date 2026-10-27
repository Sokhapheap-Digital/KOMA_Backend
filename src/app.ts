import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'node:path';
import { env } from './config/env.js';
import { errorHandler } from './middlewares/errorHandler.js';

// Route imports
import authRoutes from './routes/auth.routes.js';
import parentRoutes from './routes/parent.routes.js';
import childrenRoutes from './routes/children.routes.js';
import vaccineRoutes from './routes/vaccines.routes.js';
import growthRoutes from './routes/growth.routes.js';
import reminderRoutes from './routes/reminders.routes.js';
import referenceRoutes from './routes/reference.routes.js';
import mediaRoutes from './routes/media.routes.js';
import docsRoutes from './routes/docs.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import { telegramBotService } from './services/telegramBotService.js';

export const app: Express = express();

// Security and utility middleware
app.use(helmet({ crossOriginResourcePolicy: false }));

const allowedOrigins = env.CORS_ORIGINS === '*'
  ? '*'
  : env.CORS_ORIGINS.split(',').map((o) => o.trim());

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

app.use(morgan(env.NODE_ENV === 'development' ? 'dev' : 'combined'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static uploads serving
app.use('/uploads', express.static(path.resolve(env.UPLOAD_DIR)));

// Health check
app.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'healthy',
    product: 'KOMA (Cambodian Child Health & Vaccination Companion)',
    version: '1.0.0',
    environment: env.NODE_ENV,
    demoMode: env.DEMO_MODE,
  });
});

// API Routes (v1)
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/parent', parentRoutes);
app.use('/api/v1/children', childrenRoutes);
app.use('/api/v1/children/:childId/vaccines', vaccineRoutes);
app.use('/api/v1/children/:childId/growth', growthRoutes);
app.use('/api/v1/reminders', reminderRoutes);
app.use('/api/v1/reference', referenceRoutes);
app.use('/api/v1/media', mediaRoutes);

// Telegram Bot Webhook endpoint
app.post('/api/v1/telegram/webhook', async (req: Request, res: Response) => {
  try {
    await telegramBotService.handleUpdate(req.body);
  } catch (err) {
    console.error('Error handling Telegram webhook:', err);
  }
  res.status(200).send({ ok: true });
});

// Interactive Developer Playground & Dashboard
app.use('/dashboard', dashboardRoutes);
app.get('/', (_req: Request, res: Response) => {
  res.redirect('/dashboard');
});

// Swagger UI
app.use('/api-docs', docsRoutes);

// Centralized error handler
app.use(errorHandler);

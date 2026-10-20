import { Router, Request, Response } from 'express';
import { CAMBODIAN_HOSPITALS } from '../data/cambodiaVaccineSchedule.js';
import { WHO_GROWTH_STANDARDS } from '../data/growthStandards.js';

const router = Router();

router.get('/hospitals', (req: Request, res: Response): void => {
  res.status(200).json({ hospitals: CAMBODIAN_HOSPITALS });
});

router.get('/who-growth-standards', (req: Request, res: Response): void => {
  res.status(200).json({ whoStandards: WHO_GROWTH_STANDARDS });
});

export default router;

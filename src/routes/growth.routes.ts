import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { growthService } from '../services/growthService.js';
import { authenticate } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isoDateSchema } from '../utils/validation.js';

const router = Router({ mergeParams: true });

const logGrowthSchema = z.object({
  date: isoDateSchema,
  weightKg: z.number().positive().max(100.0, 'weightKg must be between 0 and 100 kg'),
  heightCm: z.number().positive().max(250.0, 'heightCm must be between 0 and 250 cm'),
  headCircumferenceCm: z.number().positive().max(100.0).optional(),
  notes: z.string().max(500).optional(),
});

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId } = req.params;

  const records = await growthService.getGrowthRecords(parentId, childId);
  if (!records) {
    res.status(404).json({ error: 'Child record not found.' });
    return;
  }
  res.status(200).json({ growthRecords: records });
}));

router.post(
  '/',
  authenticate,
  validateBody(logGrowthSchema),
  asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { childId } = req.params;

    const record = await growthService.logGrowth(parentId, childId, req.body);
    if (!record) {
      res.status(404).json({ error: 'Child record not found.' });
      return;
    }
    res.status(201).json(record);
  })
);

router.delete('/:growthRecordId', authenticate, asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId, growthRecordId } = req.params;

  const deleted = await growthService.deleteGrowthRecord(parentId, childId, growthRecordId);
  if (!deleted) {
    res.status(404).json({ error: 'Growth measurement record not found.' });
    return;
  }
  res.status(200).json({ success: true, message: 'Growth measurement record deleted.' });
}));

export default router;

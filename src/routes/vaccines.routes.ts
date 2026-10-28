import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { vaccineService } from '../services/vaccineService.js';
import { authenticate } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isoDateSchema } from '../utils/validation.js';

const router = Router({ mergeParams: true });

const completeVaccineSchema = z.object({
  completedDate: isoDateSchema,
  hospital: z.string().min(1, 'Hospital name is required').max(255),
  lotNumber: z.string().max(50).optional(),
  notes: z.string().max(500).optional(),
});

const updateDueDateSchema = z.object({
  dueDate: isoDateSchema,
});

const addCustomVaccineSchema = z.object({
  nameEn: z.string().min(1).max(100),
  nameKh: z.string().max(100).optional(),
  category: z.enum(['BCG', 'OPV', 'HIB', 'PCV', 'OTHER']).default('OTHER'),
  doseNumber: z.number().int().min(1).default(1),
  totalDoses: z.number().int().min(1).default(1),
  dueDate: isoDateSchema,
  isCompleted: z.boolean().default(false),
  completedDate: isoDateSchema.optional(),
  hospital: z.string().max(255).optional(),
  lotNumber: z.string().max(50).optional(),
  notes: z.string().optional(),
});

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId } = req.params;
  const filter = req.query.filter as string | undefined;

  const vaccines = await vaccineService.getVaccines(parentId, childId, filter);
  if (!vaccines) {
    res.status(404).json({ error: 'Child record not found.' });
    return;
  }
  res.status(200).json({ vaccines });
}));

router.put(
  '/:vaccineId/complete',
  authenticate,
  validateBody(completeVaccineSchema),
  asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { childId, vaccineId } = req.params;

    const updated = await vaccineService.completeVaccine(parentId, childId, vaccineId, req.body);
    if (!updated) {
      res.status(404).json({ error: 'Vaccine record or child not found.' });
      return;
    }
    res.status(200).json(updated);
  })
);

router.put('/:vaccineId/uncomplete', authenticate, asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId, vaccineId } = req.params;

  const updated = await vaccineService.uncompleteVaccine(parentId, childId, vaccineId);
  if (!updated) {
    res.status(404).json({ error: 'Vaccine record or child not found.' });
    return;
  }
  res.status(200).json(updated);
}));

// Modify or set own Vaccination Due Date (Parent custom schedule control). PATCH and PUT are equivalent.
const updateDueDateHandler = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId, vaccineId } = req.params;
  const { dueDate } = req.body;

  const updated = await vaccineService.updateVaccineDueDate(parentId, childId, vaccineId, dueDate);
  if (!updated) {
    res.status(404).json({ error: 'Vaccine record or child not found.' });
    return;
  }
  res.status(200).json(updated);
});

router.patch('/:vaccineId/due-date', authenticate, validateBody(updateDueDateSchema), updateDueDateHandler);
router.put('/:vaccineId/due-date', authenticate, validateBody(updateDueDateSchema), updateDueDateHandler);

router.post(
  '/custom',
  authenticate,
  validateBody(addCustomVaccineSchema),
  asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { childId } = req.params;

    const custom = await vaccineService.addCustomVaccine(parentId, childId, req.body);
    if (!custom) {
      res.status(404).json({ error: 'Child record not found.' });
      return;
    }
    res.status(201).json(custom);
  })
);

router.delete('/:vaccineId', authenticate, asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId, vaccineId } = req.params;

  const result = await vaccineService.deleteCustomVaccine(parentId, childId, vaccineId);
  if (!result.success) {
    res.status(result.status || 400).json({ error: result.error });
    return;
  }
  res.status(200).json({ success: true, message: 'Custom vaccine dose removed successfully.' });
}));

export default router;

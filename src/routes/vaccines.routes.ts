import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { vaccineService } from '../services/vaccineService.js';
import { authenticate } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const router = Router({ mergeParams: true });

const completeVaccineSchema = z.object({
  completedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'completedDate must be YYYY-MM-DD'),
  hospital: z.string().min(1, 'Hospital name is required'),
  lotNumber: z.string().max(50).optional(),
  notes: z.string().max(500).optional(),
});

const updateDueDateSchema = z.object({
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dueDate must be YYYY-MM-DD'),
});

const addCustomVaccineSchema = z.object({
  nameEn: z.string().min(1).max(100),
  nameKh: z.string().max(100).optional(),
  category: z.enum(['BCG', 'OPV', 'HIB', 'PCV', 'OTHER']).default('OTHER'),
  doseNumber: z.number().int().min(1).default(1),
  totalDoses: z.number().int().min(1).default(1),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dueDate must be YYYY-MM-DD'),
  isCompleted: z.boolean().default(false),
  completedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  hospital: z.string().optional(),
  lotNumber: z.string().optional(),
  notes: z.string().optional(),
});

router.get('/', authenticate, async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId } = req.params;
  const filter = req.query.filter as string | undefined;

  const vaccines = await vaccineService.getVaccines(parentId, childId, filter);
  if (!vaccines) {
    res.status(404).json({ error: 'Child record not found.' });
    return;
  }
  res.status(200).json({ vaccines });
});

router.put(
  '/:vaccineId/complete',
  authenticate,
  validateBody(completeVaccineSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { childId, vaccineId } = req.params;

    const updated = await vaccineService.completeVaccine(parentId, childId, vaccineId, req.body);
    if (!updated) {
      res.status(404).json({ error: 'Vaccine record or child not found.' });
      return;
    }
    res.status(200).json(updated);
  }
);

router.put('/:vaccineId/uncomplete', authenticate, async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId, vaccineId } = req.params;

  const updated = await vaccineService.uncompleteVaccine(parentId, childId, vaccineId);
  if (!updated) {
    res.status(404).json({ error: 'Vaccine record or child not found.' });
    return;
  }
  res.status(200).json(updated);
});

// Modify or set own Vaccination Due Date (Parent custom schedule control)
router.patch(
  '/:vaccineId/due-date',
  authenticate,
  validateBody(updateDueDateSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { childId, vaccineId } = req.params;
    const { dueDate } = req.body;

    const updated = await vaccineService.updateVaccineDueDate(parentId, childId, vaccineId, dueDate);
    if (!updated) {
      res.status(404).json({ error: 'Vaccine record or child not found.' });
      return;
    }
    res.status(200).json(updated);
  }
);

router.put(
  '/:vaccineId/due-date',
  authenticate,
  validateBody(updateDueDateSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { childId, vaccineId } = req.params;
    const { dueDate } = req.body;

    const updated = await vaccineService.updateVaccineDueDate(parentId, childId, vaccineId, dueDate);
    if (!updated) {
      res.status(404).json({ error: 'Vaccine record or child not found.' });
      return;
    }
    res.status(200).json(updated);
  }
);

router.post(
  '/custom',
  authenticate,
  validateBody(addCustomVaccineSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const { childId } = req.params;

    const custom = await vaccineService.addCustomVaccine(parentId, childId, req.body);
    if (!custom) {
      res.status(404).json({ error: 'Child record not found.' });
      return;
    }
    res.status(201).json(custom);
  }
);

router.delete('/:vaccineId', authenticate, async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const { childId, vaccineId } = req.params;

  const result = await vaccineService.deleteCustomVaccine(parentId, childId, vaccineId);
  if (!result.success) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(200).json({ success: true, message: 'Custom vaccine dose removed successfully.' });
});

export default router;

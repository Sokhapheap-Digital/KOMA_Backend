import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { childService } from '../services/childService.js';
import { authenticate } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';

const router = Router();

const customVaccineSchema = z.object({
  nameEn: z.string().min(1).max(100),
  nameKh: z.string().max(100).optional(),
  category: z.string().default('OTHER'),
  doseNumber: z.number().int().min(1).default(1),
  totalDoses: z.number().int().min(1).default(1),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dueDate must be YYYY-MM-DD'),
  isCompleted: z.boolean().default(false),
  completedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  hospital: z.string().optional(),
  lotNumber: z.string().optional(),
  notes: z.string().optional(),
});

const createChildSchema = z.object({
  name: z.string().min(1).max(100),
  nameKh: z.string().max(100).optional(),
  gender: z.enum(['male', 'female']),
  photoUrl: z.string().url().or(z.literal('')).optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'birthDate must be YYYY-MM-DD').optional(),
  ageDays: z.number().nonnegative().optional(),
  ageMonths: z.number().nonnegative().optional(),
  ageYears: z.number().nonnegative().optional(),
  ageText: z.string().optional(),
  ageInput: z.object({
    value: z.number().nonnegative(),
    unit: z.enum(['days', 'months', 'years']),
  }).optional(),
  birthTime: z.string().regex(/^\d{2}:\d{2}$/, 'birthTime must be HH:mm').optional(),
  birthLocation: z.string().min(1).max(150),
  bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']).optional(),
  allergies: z.string().optional(),
  colorTheme: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'colorTheme must be a hex color code like #36B37E').optional(),
  hasReceivedBirthVaccines: z.boolean().optional(),
  customVaccines: z.array(customVaccineSchema).optional(),
}).refine(
  (data) => data.birthDate || data.ageDays !== undefined || data.ageMonths !== undefined || data.ageYears !== undefined || data.ageInput || data.ageText,
  { message: 'Either birthDate or an age value (ageDays, ageMonths, ageYears, ageInput, or ageText) must be provided.' }
);

const updateChildSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  nameKh: z.string().max(100).optional(),
  gender: z.enum(['male', 'female']).optional(),
  photoUrl: z.string().url().or(z.literal('')).optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'birthDate must be YYYY-MM-DD').optional(),
  ageDays: z.number().nonnegative().optional(),
  ageMonths: z.number().nonnegative().optional(),
  ageYears: z.number().nonnegative().optional(),
  ageText: z.string().optional(),
  ageInput: z.object({
    value: z.number().nonnegative(),
    unit: z.enum(['days', 'months', 'years']),
  }).optional(),
  birthTime: z.string().regex(/^\d{2}:\d{2}$/, 'birthTime must be HH:mm').optional(),
  birthLocation: z.string().min(1).max(150).optional(),
  bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown']).optional(),
  allergies: z.string().optional(),
  colorTheme: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'colorTheme must be a hex color code').optional(),
});

router.get('/', authenticate, async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
  const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : undefined;
  const children = await childService.getChildren(parentId, limit, offset);
  res.status(200).json({ children });
});

router.post(
  '/',
  authenticate,
  validateBody(createChildSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const child = await childService.createChild(parentId, req.body);
    res.status(201).json(child);
  }
);

router.get('/:childId', authenticate, async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const child = await childService.getChildById(parentId, req.params.childId);
  if (!child) {
    res.status(404).json({ error: 'Child record not found.' });
    return;
  }
  res.status(200).json(child);
});

router.put(
  '/:childId',
  authenticate,
  validateBody(updateChildSchema),
  async (req: Request, res: Response): Promise<void> => {
    const parentId = req.user!.id;
    const updated = await childService.updateChild(parentId, req.params.childId, req.body);
    if (!updated) {
      res.status(404).json({ error: 'Child record not found.' });
      return;
    }
    res.status(200).json(updated);
  }
);

router.delete('/:childId', authenticate, async (req: Request, res: Response): Promise<void> => {
  const parentId = req.user!.id;
  const deleted = await childService.deleteChild(parentId, req.params.childId);
  if (!deleted) {
    res.status(404).json({ error: 'Child record not found.' });
    return;
  }
  res.status(200).json({ success: true, message: 'Child and associated health records deleted successfully.' });
});

export default router;

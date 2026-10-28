import { z } from 'zod';

// The frontend stores photos as compressed (max 300x300 JPEG) base64 data URLs, typically 20-80 KB.
// Files written by /media/upload live on the container disk, which Render wipes on every deploy.
export const MAX_PHOTO_URL_LENGTH = 1_500_000;

const HTTP_URL = /^https?:\/\/\S+$/i;
const IMAGE_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;

export const photoUrlSchema = z
  .string()
  .max(MAX_PHOTO_URL_LENGTH, 'Photo is too large. Please choose a smaller image.')
  .refine((value) => value === '' || HTTP_URL.test(value) || IMAGE_DATA_URL.test(value), {
    message: 'photoUrl must be an http(s) URL, a base64 image data URL, or empty',
  })
  .nullable()
  .optional();

export const birthTimeSchema = z
  .string()
  .regex(/^(\d{2}:\d{2})?$/, 'birthTime must be HH:mm or empty')
  .nullable()
  .optional();

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

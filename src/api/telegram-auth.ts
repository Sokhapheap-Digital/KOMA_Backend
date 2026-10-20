import type { Request as ApiRequest, Response as ApiResponse } from 'express';

/**
 * Minimal Telegram authentication handler.
 *
 * The core authentication logic lives in `src/routes/auth.routes.ts`.
 * This file exists to expose a lightweight API endpoint that can be
 * called directly (e.g., from a server‑less environment) and includes
 * explicit CORS handling.
 */
export default function handler(req: ApiRequest, res: ApiResponse): void {
  // CORS handling – allow any origin (adjust for production as needed)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');

  // Respond to pre‑flight OPTIONS requests
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  // Preserve existing Cache‑Control header (optional)
  res.setHeader('Cache-Control', 'no-store');

  // Placeholder response – real implementation should delegate to the
  // existing auth route or verify the Telegram payload.
  res.status(200).json({ success: true, message: 'Telegram auth endpoint ready.' });
}

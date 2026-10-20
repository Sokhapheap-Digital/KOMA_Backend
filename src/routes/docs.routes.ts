import { Router, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import swaggerJsdoc from 'swagger-jsdoc';
import { env } from '../config/env.js';

const router = Router();

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'KOMA Backend API',
      version: '1.0.0',
      description: 'RESTful API for KOMA (Cambodian Child Health & Vaccination Companion)',
    },
    servers: [{ url: `${env.NODE_ENV === 'development' ? 'http' : 'https'}://localhost:${env.PORT}/api/v1` }],
  },
  // Paths to the API specs – we use JSDoc comments in route files.
  apis: ['./src/routes/*.ts'],
};

const specs = swaggerJsdoc(options);

router.use('/', swaggerUi.serve, swaggerUi.setup(specs));

export default router;

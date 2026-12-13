require('dotenv').config();
const { z } = require('zod');

const isProduction = process.env.NODE_ENV === 'production';

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  JWT_SECRET: isProduction
    ? z
        .string()
        .min(32, 'JWT_SECRET debe tener al menos 32 caracteres en producción')
    : z.string().min(1, 'JWT_SECRET es obligatorio'),
  JWT_EXPIRES_IN: z.string().min(1).default('8h'),
  CORS_ORIGIN: isProduction
    ? z.string().min(1, 'CORS_ORIGIN es obligatorio en producción')
    : z.string().min(1).default('http://localhost:5173'),
  REDIS_URL: z.string().trim().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = (parsed.error.issues ?? [])
    .map((i) => `- ${i.path.join('.')}: ${i.message}`)
    .join('\n');
  console.error(`[ENV ERROR] Variables de entorno inválidas:\n${details}`);
  if (isProduction) {
    process.exit(1);
  }
  throw new Error(`Variables de entorno inválidas:\n${details}`);
}

const env = parsed.data;
const allowedCorsOrigins = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

module.exports = {
  ...env,
  isProduction,
  allowedCorsOrigins,
};


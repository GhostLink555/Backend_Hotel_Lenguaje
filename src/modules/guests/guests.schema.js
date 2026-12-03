const { z } = require('zod');

const documentTypeEnum = z.enum(['CI', 'PASSPORT']);
const priorityEnum = z.enum(['URGENT', 'HIGH', 'MEDIUM', 'LOW']);

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(40, 'El correo no puede superar los 40 caracteres')
  .email('Correo electrónico inválido');

const registerSchema = z.object({
  body: z.object({
    first_name: z.string().trim().min(1, 'El nombre es obligatorio').max(60),
    last_name: z.string().trim().min(1, 'El apellido es obligatorio').max(60),
    email: emailSchema,
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres')
      .max(72),
    phone: z.string().trim().max(24).optional(),
    document_type: documentTypeEnum,
    document_number: z
      .string()
      .trim()
      .min(3, 'El número de documento es obligatorio')
      .max(20),
    preferences: z.string().trim().max(1000).optional(),
  }),
});

const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z.string().min(1, 'La contraseña es obligatoria').max(72),
  }),
});

const updateProfileSchema = z.object({
  body: z
    .object({
      first_name: z.string().trim().min(1).max(60).optional(),
      last_name: z.string().trim().min(1).max(60).optional(),
      phone: z.string().trim().max(24).nullish(),
      preferences: z.string().trim().max(1000).nullish(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Debes enviar al menos un campo para actualizar',
    }),
});

const startOfTodayUTC = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const createReservationSchema = z.object({
  body: z
    .object({
      room_id: z.coerce.number().int().positive('room_id inválido'),
      scheduled_checkin: z.coerce.date({ message: 'Fecha de check-in inválida' }),
      scheduled_checkout: z.coerce.date({ message: 'Fecha de check-out inválida' }),
    })
    .refine((data) => data.scheduled_checkin >= startOfTodayUTC(), {
      message: 'La fecha de check-in no puede estar en el pasado',
      path: ['scheduled_checkin'],
    })
    .refine((data) => data.scheduled_checkin < data.scheduled_checkout, {
      message: 'La fecha de check-in debe ser anterior al check-out',
      path: ['scheduled_checkin'],
    }),
});

const createRequestSchema = z.object({
  body: z.object({
    reservation_id: z.coerce.number().int().positive('reservation_id inválido'),
    description: z
      .string()
      .trim()
      .min(3, 'La descripción de la solicitud es obligatoria')
      .max(1000),
    priority: priorityEnum.default('MEDIUM'),
  }),
});

module.exports = {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  createReservationSchema,
  createRequestSchema,
};


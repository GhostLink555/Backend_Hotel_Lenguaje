const { z } = require('zod');
const { paginationQueryFields } = require('../../utils/pagination');

const shiftEnum = z.enum(['MORNING', 'AFTERNOON', 'NIGHT']);
const userStatusEnum = z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']);

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(40, 'El correo no puede superar los 40 caracteres')
  .email('Correo electrónico inválido');

const idParamSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
});

const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z.string().min(1, 'La contraseña es obligatoria').max(72),
  }),
});

const createUserSchema = z.object({
  body: z.object({
    first_name: z.string().trim().min(1, 'El nombre es obligatorio').max(60),
    last_name: z.string().trim().min(1, 'El apellido es obligatorio').max(60),
    email: emailSchema,
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres')
      .max(72),
    phone: z.string().trim().max(24).optional(),
    role_id: z.coerce.number().int().positive('El role_id debe ser un entero positivo'),
    shift: shiftEnum.nullish(),
  }),
});

const updateUserSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
  body: z
    .object({
      shift: shiftEnum.nullish(),
      role_id: z.coerce.number().int().positive().optional(),
      status: userStatusEnum.optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Debes enviar al menos un campo para actualizar',
    }),
});

const listUsersSchema = z.object({
  query: z.object({
    role_id: z.coerce.number().int().positive().optional(),
    status: userStatusEnum.optional(),
    ...paginationQueryFields,
  }),
});

const updatePriceSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
  body: z.object({
    base_price: z.coerce
      .number()
      .positive('El precio base debe ser mayor que cero'),
  }),
});

const reportQuerySchema = z.object({
  query: z
    .object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
    })
    .refine((data) => !data.from || !data.to || data.from <= data.to, {
      message: 'La fecha "from" no puede ser posterior a "to"',
      path: ['from'],
    }),
});

module.exports = {
  idParamSchema,
  loginSchema,
  createUserSchema,
  updateUserSchema,
  listUsersSchema,
  updatePriceSchema,
  reportQuerySchema,
};

const { z } = require('zod');
const { paginationQueryFields } = require('../../utils/pagination');

const documentTypeEnum = z.enum(['CI', 'PASSPORT']);
const paymentMethodEnum = z.enum(['CARD', 'CASH', 'TRANSFER']);
const moduleOriginEnum = z.enum(['ROOM', 'ROOM_SERVICE', 'FRONT_DESK', 'WEB']);

const idParamSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
});

const listClientsSchema = z.object({
  query: z.object({
    search: z.string().trim().max(100).optional(),
    ...paginationQueryFields,
  }),
});

const createClientSchema = z.object({
  body: z.object({
    first_name: z.string().trim().min(1, 'El nombre es obligatorio').max(60),
    last_name: z.string().trim().min(1, 'El apellido es obligatorio').max(60),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(40, 'El correo no puede superar los 40 caracteres')
      .email('Correo electrónico inválido'),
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

const updateClientSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
  body: z
    .object({
      first_name: z.string().trim().min(1).max(60).optional(),
      last_name: z.string().trim().min(1).max(60).optional(),
      email: z.string().trim().toLowerCase().max(40).email().optional(),
      phone: z.string().trim().max(24).nullish(),
      document_type: documentTypeEnum.optional(),
      document_number: z.string().trim().min(3).max(20).optional(),
      preferences: z.string().trim().max(1000).nullish(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Debes enviar al menos un campo para actualizar',
    }),
});

const availableRoomsSchema = z.object({
  query: z
    .object({
      from: z.coerce.date({ message: 'La fecha "from" es obligatoria y válida' }),
      to: z.coerce.date({ message: 'La fecha "to" es obligatoria y válida' }),
      capacity: z.coerce.number().int().positive().optional(),
    })
    .refine((data) => data.from < data.to, {
      message: 'La fecha "from" debe ser anterior a "to"',
      path: ['from'],
    }),
});

const startOfTodayUTC = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const createReservationSchema = z.object({
  body: z
    .object({
      client_id: z.coerce.number().int().positive('client_id inválido'),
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

const createChargeSchema = z.object({
  body: z.object({
    reservation_id: z.coerce.number().int().positive('reservation_id inválido'),
    concept: z.string().trim().min(2, 'El concepto es obligatorio').max(200),
    amount: z.coerce.number().positive('El monto debe ser mayor que cero'),
    module_origin: moduleOriginEnum.default('FRONT_DESK'),
  }),
});

const createPaymentSchema = z.object({
  body: z.object({
    reservation_id: z.coerce.number().int().positive('reservation_id inválido'),
    amount: z.coerce.number().positive('El monto debe ser mayor que cero'),
    payment_method: paymentMethodEnum,
    reference: z.string().trim().max(120).optional(),
  }),
});

module.exports = {
  idParamSchema,
  listClientsSchema,
  createClientSchema,
  updateClientSchema,
  availableRoomsSchema,
  createReservationSchema,
  createChargeSchema,
  createPaymentSchema,
};


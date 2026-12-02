const { z } = require('zod');
const { paginationQueryFields } = require('../../utils/pagination');

const orderStatusEnum = z.enum([
  'SENT_TO_KITCHEN',
  'PREPARING',
  'ON_THE_WAY',
  'DELIVERED',
  'CANCELLED',
]);

const listMenuSchema = z.object({
  query: z.object({
    category: z.string().trim().max(30).optional(),
    available: z.enum(['true', 'false']).optional(),
  }),
});

const createMenuItemSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'El nombre es obligatorio').max(120),
    category: z.string().trim().min(2, 'La categoría es obligatoria').max(30),
    price: z.coerce.number().positive('El precio debe ser mayor que cero'),
    stock: z.coerce
      .number()
      .int()
      .min(0, 'El stock no puede ser negativo')
      .default(0),
  }),
});

const updateMenuItemSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
  body: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      category: z.string().trim().min(2).max(30).optional(),
      price: z.coerce.number().positive().optional(),
      stock: z.coerce.number().int().min(0).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Debes enviar al menos un campo para actualizar',
    }),
});

const listOrdersSchema = z.object({
  query: z.object({
    status: orderStatusEnum.optional(),
    room_id: z.coerce.number().int().positive().optional(),
    reservation_id: z.coerce.number().int().positive().optional(),
    ...paginationQueryFields,
  }),
});

const createOrderSchema = z.object({
  body: z.object({
    reservation_id: z.coerce.number().int().positive('reservation_id inválido'),
    items: z
      .array(
        z.object({
          menu_item_id: z.coerce
            .number()
            .int()
            .positive('menu_item_id inválido'),
          quantity: z.coerce
            .number()
            .int()
            .positive('La cantidad debe ser al menos 1'),
        })
      )
      .min(1, 'El pedido debe incluir al menos un ítem'),
  }),
});

const updateOrderStatusSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
  body: z.object({
    status: z.enum(['PREPARING', 'ON_THE_WAY', 'DELIVERED', 'CANCELLED']),
  }),
});

module.exports = {
  listMenuSchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  listOrdersSchema,
  createOrderSchema,
  updateOrderStatusSchema,
};

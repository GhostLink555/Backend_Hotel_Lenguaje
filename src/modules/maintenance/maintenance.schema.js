const { z } = require('zod');
const { paginationQueryFields } = require('../../utils/pagination');

const priorityEnum = z.enum(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'PREVENTIVE']);
const maintenanceStatusEnum = z.enum([
  'PENDING',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
]);

const listTasksSchema = z.object({
  query: z.object({
    status: maintenanceStatusEnum.optional(),
    priority: priorityEnum.optional(),
    room_id: z.coerce.number().int().positive().optional(),
    ...paginationQueryFields,
  }),
});

const createTaskSchema = z.object({
  body: z.object({
    room_id: z.coerce.number().int().positive('room_id inválido').optional(),
    assigned_staff_id: z.coerce.number().int().positive().optional(),
    priority: priorityEnum.default('MEDIUM'),
    description: z.string().trim().min(3, 'La descripción es obligatoria').max(2000),
    checklist: z.array(z.any()).optional(),
    photo_url: z.string().trim().max(500).optional(),
  }),
});

const updateTaskStatusSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
  body: z.object({
    status: z.enum(['IN_PROGRESS', 'RESOLVED', 'CLOSED']),
    checklist: z.array(z.any()).optional(),
    assigned_staff_id: z.coerce.number().int().positive().optional(),
  }),
});

module.exports = {
  listTasksSchema,
  createTaskSchema,
  updateTaskStatusSchema,
};


const { z } = require('zod');
const { paginationQueryFields } = require('../../utils/pagination');

const housekeepingStatusEnum = z.enum([
  'DIRTY',
  'IN_PROGRESS',
  'CLEAN',
  'INSPECTED',
]);

const taskStatusEnum = z.enum([
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'INSPECTED',
]);

const priorityEnum = z.enum(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'PREVENTIVE']);

const listRoomsSchema = z.object({
  query: z.object({
    housekeeping_status: housekeepingStatusEnum.optional(),
    floor: z.coerce.number().int().optional(),
  }),
});

const updateRoomStatusSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
  body: z.object({
    housekeeping_status: z.enum(['IN_PROGRESS', 'CLEAN', 'INSPECTED']),
  }),
});

const listTasksSchema = z.object({
  query: z.object({
    status: taskStatusEnum.optional(),
    assigned_staff_id: z.coerce.number().int().positive().optional(),
    room_id: z.coerce.number().int().positive().optional(),
    ...paginationQueryFields,
  }),
});

const createTaskSchema = z.object({
  body: z.object({
    room_id: z.coerce.number().int().positive('room_id inválido'),
    assigned_staff_id: z.coerce.number().int().positive().optional(),
    priority: priorityEnum.default('MEDIUM'),
    description: z.string().trim().min(2).max(1000).optional(),
    checklist: z.array(z.any()).optional(),
  }),
});

const updateTaskStatusSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('El id debe ser un entero positivo'),
  }),
  body: z.object({
    status: z.enum(['IN_PROGRESS', 'COMPLETED', 'INSPECTED']),
    checklist: z.array(z.any()).optional(),
  }),
});

module.exports = {
  listRoomsSchema,
  updateRoomStatusSchema,
  listTasksSchema,
  createTaskSchema,
  updateTaskStatusSchema,
};


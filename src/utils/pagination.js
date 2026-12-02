const { z } = require('zod');

const paginationQueryFields = {
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

const paginationQuerySchema = z.object({
  query: z.object(paginationQueryFields),
});

const buildPagination = ({ page = 1, limit = 20 } = {}) => ({
  page,
  limit,
  skip: (page - 1) * limit,
  take: limit,
});

const buildPaginationMeta = (total, { page = 1, limit = 20 } = {}) => ({
  pagination: {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  },
});

module.exports = {
  paginationQueryFields,
  paginationQuerySchema,
  buildPagination,
  buildPaginationMeta,
};


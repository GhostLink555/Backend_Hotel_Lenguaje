/**
 * Calcula el total de cargos, pagos aplicados y saldo pendiente de una reserva.
 * @param {import('@prisma/client').PrismaClient} prisma - Cliente o transacción Prisma.
 * @param {number} reservationId - ID de la reserva.
 * @returns {Promise<{ totalCargos: number, totalPagos: number, saldo: number }>}
 */
const calcularSaldo = async (prisma, reservationId) => {
  const cargos = await prisma.account_charges.aggregate({
    where: { reservation_id: reservationId },
    _sum: { amount: true },
  });

  const pagos = await prisma.payments.aggregate({
    where: { reservation_id: reservationId, status: 'APPLIED' },
    _sum: { amount: true },
  });

  const totalCargos = Number(cargos._sum.amount ?? 0);
  const totalPagos = Number(pagos._sum.amount ?? 0);

  return {
    totalCargos,
    totalPagos,
    saldo: Number((totalCargos - totalPagos).toFixed(2)),
  };
};

module.exports = { calcularSaldo };


const { Prisma } = require('@prisma/client');

/**
 * Calcula el total de cargos, pagos aplicados y saldo pendiente de una reserva
 * usando aritmética decimal exacta (Prisma.Decimal) y consultas en paralelo.
 * @param {import('@prisma/client').PrismaClient} prisma - Cliente o transacción Prisma.
 * @param {number} reservationId - ID de la reserva.
 */
const calcularSaldo = async (prisma, reservationId) => {
  const [cargos, pagos] = await Promise.all([
    prisma.account_charges.aggregate({
      where: { reservation_id: reservationId },
      _sum: { amount: true },
    }),
    prisma.payments.aggregate({
      where: { reservation_id: reservationId, status: 'APPLIED' },
      _sum: { amount: true },
    }),
  ]);

  const totalCargosDec = new Prisma.Decimal(cargos._sum.amount ?? 0);
  const totalPagosDec = new Prisma.Decimal(pagos._sum.amount ?? 0);
  const saldoDec = totalCargosDec.minus(totalPagosDec);

  return {
    totalCargos: totalCargosDec.toFixed(2),
    totalPagos: totalPagosDec.toFixed(2),
    saldo: saldoDec.toFixed(2),
    saldoDecimal: saldoDec,
  };
};

module.exports = { calcularSaldo };

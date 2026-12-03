const { Prisma } = require('@prisma/client');

/**
 * Calcula saldo exacto en memoria a partir de listas de cargos y pagos ya cargadas.
 * Evita queries N+1 cuando una consulta ya incluyó account_charges y payments.
 */
const calcularSaldoDesdeRegistros = (charges = [], payments = []) => {
  const totalCargosDec = charges.reduce(
    (acc, c) => acc.plus(new Prisma.Decimal(c.amount ?? 0)),
    new Prisma.Decimal(0)
  );
  const totalPagosDec = payments
    .filter((p) => p.status === 'APPLIED')
    .reduce(
      (acc, p) => acc.plus(new Prisma.Decimal(p.amount ?? 0)),
      new Prisma.Decimal(0)
    );
  const saldoDec = totalCargosDec.minus(totalPagosDec);

  return {
    totalCargos: totalCargosDec.toFixed(2),
    totalPagos: totalPagosDec.toFixed(2),
    saldo: saldoDec.toFixed(2),
    saldoDecimal: saldoDec,
  };
};

/**
 * Calcula el total de cargos, pagos aplicados y saldo pendiente de una reserva
 * usando aritmética decimal exacta (Prisma.Decimal).
 * Ejecuta las agregaciones secuencialmente para ser seguro dentro de `prisma.$transaction(tx)`
 * (evita consultas concurrentes sobre un único pg.PoolClient).
 * @param {import('@prisma/client').PrismaClient} prisma - Cliente o transacción Prisma.
 * @param {number} reservationId - ID de la reserva.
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

module.exports = { calcularSaldo, calcularSaldoDesdeRegistros };

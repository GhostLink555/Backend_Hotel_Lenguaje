require('dotenv').config();
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const prisma = require('../src/config/prisma');
const { pool } = require('../src/config/db');

const BCRYPT_ROUNDS = 12;

async function main() {
  const passwordHash = await bcrypt.hash('Hotel1234!', BCRYPT_ROUNDS);

  // 1. Asegurar los 6 roles
  const roleNames = [
    { name: 'ADMIN', description: 'Gerente / Administrador del hotel' },
    { name: 'RECEPTIONIST', description: 'Recepción y Front Desk' },
    { name: 'HOUSEKEEPING', description: 'Camarera / Ama de llaves' },
    { name: 'WAITER', description: 'Mesero / Room Service' },
    { name: 'MAINTENANCE', description: 'Técnico de mantenimiento' },
    { name: 'GUEST', description: 'Huésped del portal web' },
  ];

  const rolesMap = {};
  for (const r of roleNames) {
    const role = await prisma.roles.upsert({
      where: { name: r.name },
      update: {},
      create: r,
    });
    rolesMap[r.name] = role.id;
  }

  // 2. Usuarios de prueba (sin tocar admin@hotel.com si ya existe)
  const testUsers = [
    {
      first_name: 'Sofía',
      last_name: 'Ramírez',
      email: 'gerente@hotel.com',
      role_id: rolesMap.ADMIN,
      shift: 'MORNING',
    },
    {
      first_name: 'Mateo',
      last_name: 'Vargas',
      email: 'recepcion@hotel.com',
      role_id: rolesMap.RECEPTIONIST,
      shift: 'MORNING',
    },
    {
      first_name: 'Elena',
      last_name: 'Torres',
      email: 'camarera@hotel.com',
      role_id: rolesMap.HOUSEKEEPING,
      shift: 'MORNING',
    },
    {
      first_name: 'Diego',
      last_name: 'Morales',
      email: 'mesero@hotel.com',
      role_id: rolesMap.WAITER,
      shift: 'AFTERNOON',
    },
    {
      first_name: 'Luis',
      last_name: 'Castillo',
      email: 'tecnico@hotel.com',
      role_id: rolesMap.MAINTENANCE,
      shift: 'MORNING',
    },
    {
      first_name: 'Carlos',
      last_name: 'Mendoza',
      email: 'huesped@hotel.com',
      role_id: rolesMap.GUEST,
      shift: null,
    },
  ];

  const usersMap = {};
  for (const u of testUsers) {
    const user = await prisma.users.upsert({
      where: { email: u.email },
      update: {},
      create: {
        ...u,
        password_hash: passwordHash,
        status: 'ACTIVE',
      },
    });
    usersMap[u.email] = user;
  }

  // 3. Habitaciones
  const roomsData = [
    {
      number: '101',
      floor: 1,
      category_name: 'Standard',
      max_capacity: 2,
      description: 'Habitación estándar con cama matrimonial',
      occupancy_status: 'FREE',
      housekeeping_status: 'INSPECTED',
      base_price: 80.0,
    },
    {
      number: '102',
      floor: 1,
      category_name: 'Standard',
      max_capacity: 2,
      description: 'Habitación estándar vista jardín',
      occupancy_status: 'FREE',
      housekeeping_status: 'CLEAN',
      base_price: 80.0,
    },
    {
      number: '103',
      floor: 1,
      category_name: 'Double',
      max_capacity: 4,
      description: 'Habitación doble con dos camas queen',
      occupancy_status: 'FREE',
      housekeeping_status: 'DIRTY',
      base_price: 120.0,
    },
    {
      number: '201',
      floor: 2,
      category_name: 'Suite',
      max_capacity: 4,
      description: 'Suite ejecutiva con balcón',
      occupancy_status: 'OCCUPIED',
      housekeeping_status: 'CLEAN',
      base_price: 200.0,
    },
    {
      number: '202',
      floor: 2,
      category_name: 'Suite',
      max_capacity: 4,
      description: 'Suite panorámica',
      occupancy_status: 'FREE',
      housekeeping_status: 'INSPECTED',
      base_price: 200.0,
    },
    {
      number: '203',
      floor: 2,
      category_name: 'Double',
      max_capacity: 3,
      description: 'Habitación doble en revisión de aire acondicionado',
      occupancy_status: 'MAINTENANCE',
      housekeeping_status: 'DIRTY',
      base_price: 130.0,
    },
  ];

  const roomsMap = {};
  for (const r of roomsData) {
    const room = await prisma.rooms.upsert({
      where: { number: r.number },
      update: {},
      create: r,
    });
    roomsMap[r.number] = room;
  }

  // 4. Clientes (Huéspedes)
  const clientsData = [
    {
      user_id: usersMap['huesped@hotel.com'].id,
      first_name: 'Carlos',
      last_name: 'Mendoza',
      email: 'huesped@hotel.com',
      phone: '+58-412-5550101',
      document_type: 'CI',
      document_number: 'V-20123456',
      preferences: 'Almohadas extra, piso alto',
    },
    {
      first_name: 'Laura',
      last_name: 'Gómez',
      email: 'laura.gomez@correo.com',
      phone: '+1-305-5550199',
      document_type: 'PASSPORT',
      document_number: 'P-998877',
      preferences: 'Habitación silenciosa',
    },
  ];

  const clientsMap = {};
  for (const c of clientsData) {
    const client = await prisma.clients.upsert({
      where: { email: c.email },
      update: {},
      create: c,
    });
    clientsMap[c.email] = client;
  }

  // 5. Reservas de prueba
  const now = new Date();
  const inTwoDays = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  const inFiveDays = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
  const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  let resCheckin = await prisma.reservations.findUnique({
    where: { reservation_code: 'RES-TEST-001' },
  });
  if (!resCheckin) {
    resCheckin = await prisma.reservations.create({
      data: {
        reservation_code: 'RES-TEST-001',
        client_id: clientsMap['huesped@hotel.com'].id,
        room_id: roomsMap['201'].id,
        attended_by: usersMap['recepcion@hotel.com'].id,
        nightly_rate_applied: 200.0,
        scheduled_checkin: now,
        scheduled_checkout: inTwoDays,
        actual_checkin: now,
        status: 'CHECKED_IN',
        digital_key_code: crypto.randomUUID(),
        account_status: 'OPEN',
      },
    });

    await prisma.account_charges.create({
      data: {
        reservation_id: resCheckin.id,
        registered_by: usersMap['recepcion@hotel.com'].id,
        concept: 'Hospedaje habitación 201 (2 noches)',
        amount: 400.0,
        module_origin: 'ROOM',
      },
    });

    await prisma.payments.create({
      data: {
        reservation_id: resCheckin.id,
        registered_by: usersMap['recepcion@hotel.com'].id,
        amount: 150.0,
        payment_method: 'CARD',
        reference: 'TXN-SEED-001',
        status: 'APPLIED',
      },
    });
  }

  const resConfirmed = await prisma.reservations.upsert({
    where: { reservation_code: 'RES-TEST-002' },
    update: {},
    create: {
      reservation_code: 'RES-TEST-002',
      client_id: clientsMap['laura.gomez@correo.com'].id,
      room_id: roomsMap['101'].id,
      attended_by: usersMap['recepcion@hotel.com'].id,
      nightly_rate_applied: 80.0,
      scheduled_checkin: inFiveDays,
      scheduled_checkout: inSevenDays,
      status: 'CONFIRMED',
      digital_key_code: crypto.randomUUID(),
      account_status: 'OPEN',
    },
  });

  // 6. Menú de Alimentos y Bebidas
  const menuData = [
    { name: 'Club Sandwich', category: 'Comida', price: 14.5, stock: 20 },
    { name: 'Pasta Alfredo', category: 'Comida', price: 18.0, stock: 15 },
    { name: 'Jugo de Naranja', category: 'Bebida', price: 5.0, stock: 30 },
    { name: 'Café Espresso', category: 'Bebida', price: 3.5, stock: 40 },
  ];

  const menuIds = [];
  for (const item of menuData) {
    let existing = await prisma.menu_items.findFirst({
      where: { name: item.name },
    });
    if (!existing) {
      existing = await prisma.menu_items.create({ data: item });
    }
    menuIds.push(existing.id);
  }

  // 7. Tareas operativas iniciales (Housekeeping y Mantenimiento)
  const existingTasks = await prisma.operational_tasks.count();
  if (existingTasks === 0) {
    await prisma.operational_tasks.createMany({
      data: [
        {
          module_type: 'HOUSEKEEPING',
          room_id: roomsMap['103'].id,
          assigned_staff_id: usersMap['camarera@hotel.com'].id,
          reported_by: usersMap['recepcion@hotel.com'].id,
          priority: 'HIGH',
          status: 'PENDING',
          description: 'Limpieza general habitación 103',
        },
        {
          module_type: 'MAINTENANCE',
          room_id: roomsMap['203'].id,
          assigned_staff_id: usersMap['tecnico@hotel.com'].id,
          reported_by: usersMap['recepcion@hotel.com'].id,
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          description: 'Revisión de compresor de aire acondicionado',
          checklist: ['Revisar filtro', 'Medir gas refrigerante', 'Probar termostato'],
        },
      ],
    });
  }

  console.log('Seed completado con éxito:', {
    roles: Object.keys(rolesMap).length,
    rooms: Object.values(roomsMap).map((r) => ({ id: r.id, number: r.number, status: r.occupancy_status, hk: r.housekeeping_status })),
    clients: Object.values(clientsMap).map((c) => ({ id: c.id, email: c.email })),
    reservations: { checkinId: resCheckin.id, confirmedId: resConfirmed.id },
    menuIds,
  });
}

main()
  .catch((err) => {
    console.error('Error en seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });


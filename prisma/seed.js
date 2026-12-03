require('dotenv').config();
const prisma = require('../src/config/prisma');
const { pool } = require('../src/config/db');
const { hashPassword } = require('../src/utils/password');

const DEFAULT_ROLES = [
  { name: 'ADMIN', description: 'System administrator with full access' },
  { name: 'RECEPTIONIST', description: 'Front desk check-in, check-out, and reservations' },
  { name: 'HOUSEKEEPING', description: 'Room cleaning and inspection staff' },
  { name: 'WAITER', description: 'Room service orders and restaurant delivery' },
  { name: 'MAINTENANCE', description: 'Facility maintenance and repairs' },
];

async function seed() {
  for (const role of DEFAULT_ROLES) {
    await prisma.roles.upsert({
      where: { name: role.name },
      update: { description: role.description },
      create: role,
    });
  }

  const adminRole = await prisma.roles.findUnique({ where: { name: 'ADMIN' } });
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@hotel.com').trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin1234!';

  const existingAdmin = await prisma.users.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    const password_hash = await hashPassword(adminPassword);
    await prisma.users.create({
      data: {
        first_name: 'Hotel',
        last_name: 'Admin',
        email: adminEmail,
        password_hash,
        role_id: adminRole.id,
        status: 'ACTIVE',
      },
    });
    console.log(`Seeded admin user: ${adminEmail}`);
  } else {
    console.log(`Admin user already exists: ${adminEmail}`);
  }

  console.log('Seed completed successfully.');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });

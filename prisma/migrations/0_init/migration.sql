-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "account_status_enum" AS ENUM ('OPEN', 'CLOSED_PAID');

-- CreateEnum
CREATE TYPE "document_type_enum" AS ENUM ('CI', 'PASSPORT');

-- CreateEnum
CREATE TYPE "housekeeping_status_enum" AS ENUM ('DIRTY', 'IN_PROGRESS', 'CLEAN', 'INSPECTED');

-- CreateEnum
CREATE TYPE "module_origin_enum" AS ENUM ('ROOM', 'ROOM_SERVICE', 'FRONT_DESK', 'WEB');

-- CreateEnum
CREATE TYPE "payment_method_enum" AS ENUM ('CARD', 'CASH', 'TRANSFER');

-- CreateEnum
CREATE TYPE "payment_status_enum" AS ENUM ('APPLIED', 'REJECTED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "priority_enum" AS ENUM ('URGENT', 'HIGH', 'MEDIUM', 'LOW', 'PREVENTIVE');

-- CreateEnum
CREATE TYPE "reservation_status_enum" AS ENUM ('PENDING', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "room_service_status_enum" AS ENUM ('SENT_TO_KITCHEN', 'PREPARING', 'ON_THE_WAY', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "room_status_enum" AS ENUM ('FREE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "shift_enum" AS ENUM ('MORNING', 'AFTERNOON', 'NIGHT');

-- CreateEnum
CREATE TYPE "task_module_enum" AS ENUM ('HOUSEKEEPING', 'MAINTENANCE', 'GUEST_REQUEST');

-- CreateEnum
CREATE TYPE "task_status_enum" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'INSPECTED', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "user_status_enum" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateTable
CREATE TABLE "account_charges" (
    "id" SERIAL NOT NULL,
    "reservation_id" INTEGER NOT NULL,
    "registered_by" INTEGER,
    "concept" VARCHAR(200) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "module_origin" "module_origin_enum" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" SERIAL NOT NULL,
    "first_name" VARCHAR(60) NOT NULL,
    "last_name" VARCHAR(60) NOT NULL,
    "email" VARCHAR(40) NOT NULL,
    "phone" VARCHAR(24),
    "document_type" "document_type_enum" NOT NULL,
    "document_number" VARCHAR(20) NOT NULL,
    "preferences" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" INTEGER,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_items" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "category" VARCHAR(30) NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "menu_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operational_tasks" (
    "id" SERIAL NOT NULL,
    "module_type" "task_module_enum" NOT NULL,
    "room_id" INTEGER,
    "reservation_id" INTEGER,
    "assigned_staff_id" INTEGER,
    "reported_by" INTEGER,
    "priority" "priority_enum" NOT NULL DEFAULT 'MEDIUM',
    "description" TEXT,
    "photo_url" VARCHAR(500),
    "status" "task_status_enum" NOT NULL DEFAULT 'PENDING',
    "checklist" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operational_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" SERIAL NOT NULL,
    "reservation_id" INTEGER NOT NULL,
    "registered_by" INTEGER,
    "amount" DECIMAL(12,2) NOT NULL,
    "payment_method" "payment_method_enum" NOT NULL,
    "reference" VARCHAR(120),
    "status" "payment_status_enum" NOT NULL DEFAULT 'APPLIED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservations" (
    "id" SERIAL NOT NULL,
    "reservation_code" VARCHAR(30) NOT NULL,
    "client_id" INTEGER NOT NULL,
    "room_id" INTEGER NOT NULL,
    "attended_by" INTEGER,
    "nightly_rate_applied" DECIMAL(10,2) NOT NULL,
    "scheduled_checkin" TIMESTAMPTZ(6) NOT NULL,
    "scheduled_checkout" TIMESTAMPTZ(6) NOT NULL,
    "actual_checkin" TIMESTAMPTZ(6),
    "actual_checkout" TIMESTAMPTZ(6),
    "status" "reservation_status_enum" NOT NULL DEFAULT 'PENDING',
    "digital_key_code" VARCHAR(120),
    "account_status" "account_status_enum" NOT NULL DEFAULT 'OPEN',
    "invoice_uuid" VARCHAR(120),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6),

    CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_service_items" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "menu_item_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(10,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_service_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_service_orders" (
    "id" SERIAL NOT NULL,
    "room_id" INTEGER NOT NULL,
    "waiter_id" INTEGER NOT NULL,
    "reservation_id" INTEGER NOT NULL,
    "status" "room_service_status_enum" NOT NULL DEFAULT 'SENT_TO_KITCHEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_service_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" SERIAL NOT NULL,
    "number" VARCHAR(10) NOT NULL,
    "floor" SMALLINT NOT NULL,
    "category_name" VARCHAR(60) NOT NULL,
    "max_capacity" SMALLINT NOT NULL,
    "description" TEXT,
    "occupancy_status" "room_status_enum" NOT NULL DEFAULT 'FREE',
    "housekeeping_status" "housekeeping_status_enum" NOT NULL DEFAULT 'CLEAN',
    "base_price" DECIMAL(10,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "first_name" VARCHAR(60) NOT NULL,
    "last_name" VARCHAR(60) NOT NULL,
    "email" VARCHAR(40) NOT NULL,
    "password_hash" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(24),
    "role_id" INTEGER NOT NULL,
    "shift" "shift_enum",
    "status" "user_status_enum" NOT NULL DEFAULT 'ACTIVE',
    "last_login" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_account_charges_origin_created" ON "account_charges"("module_origin", "created_at");

-- CreateIndex
CREATE INDEX "idx_account_charges_reservation" ON "account_charges"("reservation_id");

-- CreateIndex
CREATE UNIQUE INDEX "clients_email_key" ON "clients"("email");

-- CreateIndex
CREATE UNIQUE INDEX "clients_document_number_key" ON "clients"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "clients_user_id_unique" ON "clients"("user_id") WHERE (user_id IS NOT NULL);

-- CreateIndex
CREATE INDEX "idx_operational_tasks_module_status_room" ON "operational_tasks"("module_type", "status", "room_id");

-- CreateIndex
CREATE INDEX "idx_payments_reservation_status" ON "payments"("reservation_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "reservations_reservation_code_key" ON "reservations"("reservation_code");

-- CreateIndex
CREATE INDEX "idx_reservations_pending_expires" ON "reservations"("status", "expires_at") WHERE (status = 'PENDING'::reservation_status_enum);

-- CreateIndex
CREATE INDEX "idx_reservations_room_status_dates" ON "reservations"("room_id", "status", "scheduled_checkin", "scheduled_checkout");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_number_key" ON "rooms"("number");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- AddForeignKey
ALTER TABLE "account_charges" ADD CONSTRAINT "account_charges_registered_by_fkey" FOREIGN KEY ("registered_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "account_charges" ADD CONSTRAINT "account_charges_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "operational_tasks" ADD CONSTRAINT "operational_tasks_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "operational_tasks" ADD CONSTRAINT "operational_tasks_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "operational_tasks" ADD CONSTRAINT "operational_tasks_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "operational_tasks" ADD CONSTRAINT "operational_tasks_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_registered_by_fkey" FOREIGN KEY ("registered_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_attended_by_fkey" FOREIGN KEY ("attended_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "room_service_items" ADD CONSTRAINT "room_service_items_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_items"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "room_service_items" ADD CONSTRAINT "room_service_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "room_service_orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "room_service_orders" ADD CONSTRAINT "room_service_orders_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "room_service_orders" ADD CONSTRAINT "room_service_orders_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "room_service_orders" ADD CONSTRAINT "room_service_orders_waiter_id_fkey" FOREIGN KEY ("waiter_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Generar y validar el cliente no requiere una conexión a PostgreSQL.
  datasource: { url: process.env.AUDIT_DATABASE_URL },
});

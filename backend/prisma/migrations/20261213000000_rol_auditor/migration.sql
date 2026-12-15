-- Rol lector independiente; no modifica usuarios ni roles históricos de eventos v1.
ALTER TYPE "profile_role" ADD VALUE IF NOT EXISTS 'auditor';

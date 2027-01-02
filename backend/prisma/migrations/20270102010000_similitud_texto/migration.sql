-- Comparación de textos para sugerir incidencias duplicadas (#339). No modifica datos.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

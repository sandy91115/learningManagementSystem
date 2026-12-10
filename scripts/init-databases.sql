-- Creates one isolated PostgreSQL database per NestJS microservice.
-- Executed automatically on first Docker Postgres boot, or manually against local PostgreSQL 18:
--   psql -U postgres -f scripts/init-databases.sql

SELECT 'CREATE DATABASE lms_auth'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lms_auth')\gexec

SELECT 'CREATE DATABASE lms_course'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lms_course')\gexec

SELECT 'CREATE DATABASE lms_learning'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lms_learning')\gexec

SELECT 'CREATE DATABASE lms_commerce'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lms_commerce')\gexec

SELECT 'CREATE DATABASE lms_engagement'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lms_engagement')\gexec

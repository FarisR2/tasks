-- 1. Drop triggers
DROP TRIGGER IF EXISTS update_tasks_updated_at ON tasks;
DROP TRIGGER IF EXISTS update_task_notes_updated_at ON task_notes;

-- 2. Drop tables (CASCADE will handle indexes and constraints)
DROP TABLE IF EXISTS task_notes CASCADE;
DROP TABLE IF EXISTS tasks CASCADE;
DROP TABLE IF EXISTS task_statuses CASCADE;
DROP TABLE IF EXISTS invitations CASCADE;
DROP TABLE IF EXISTS category_shares CASCADE;
DROP TABLE IF EXISTS categories CASCADE;

-- 3. Drop types
DROP TYPE IF EXISTS task_priority CASCADE;

-- 4. Drop functions
DROP FUNCTION IF EXISTS update_updated_at_column CASCADE;
DROP FUNCTION IF EXISTS current_app_user_id CASCADE;
DROP FUNCTION IF EXISTS has_category_access CASCADE;

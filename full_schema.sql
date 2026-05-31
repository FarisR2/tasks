-- TaskForge Database Schema
-- InsForge-adapted: uses gen_random_uuid(), TEXT user_id, no FK to auth.users

-- ==============================================================================
-- 1. CORE TABLES
-- ==============================================================================

-- Categories (areas, courses, sub-areas, etc.)
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT,
  parent_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'list' CHECK (type IN ('folder', 'list')),
  deleted_at TIMESTAMPTZ,
  deleted_root_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  deleted_as TEXT CHECK (deleted_as IN ('tree', 'folder', 'list')),
  deleted_original_parent_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_categories_user_id ON categories(user_id);
CREATE INDEX idx_categories_parent_id ON categories(parent_id);

-- Task statuses (Kanban columns)
CREATE TABLE task_statuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INT NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#6366f1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(category_id, position)
);

CREATE INDEX idx_task_statuses_user_id ON task_statuses(user_id);

-- Tasks
CREATE TYPE task_priority AS ENUM ('low', 'medium', 'high', 'urgent');

CREATE TABLE tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  status_id UUID NOT NULL REFERENCES task_statuses(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT,
  priority task_priority NOT NULL DEFAULT 'medium',
  due_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tasks_user_id ON tasks(user_id);

-- Task notes
CREATE TABLE task_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 2. SHARING SYSTEM TABLES
-- ==============================================================================

CREATE TABLE invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE category_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  invited_by TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('viewer', 'editor', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(category_id, user_id)
);

CREATE INDEX idx_invitations_token ON invitations(token);
CREATE INDEX idx_category_shares_user_id ON category_shares(user_id);

-- ==============================================================================
-- 3. FUNCTIONS & TRIGGERS
-- ==============================================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_tasks_updated_at
  BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_task_notes_updated_at
  BEFORE UPDATE ON task_notes
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE FUNCTION current_app_user_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), ''),
    NULLIF(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', ''),
    NULLIF(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'user_id', '')
  )
$$;

CREATE OR REPLACE FUNCTION has_category_access(_category_id UUID, _user_id TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    WITH RECURSIVE category_path AS (
      SELECT id, parent_id FROM categories WHERE id = _category_id
      UNION ALL
      SELECT c.id, c.parent_id
      FROM categories c
      JOIN category_path cp ON c.id = cp.parent_id
    )
    SELECT 1 FROM category_shares cs
    WHERE cs.user_id = _user_id
    AND cs.category_id IN (SELECT id FROM category_path)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ==============================================================================
-- 4. ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE category_shares ENABLE ROW LEVEL SECURITY;

-- Dueños
CREATE POLICY categories_user_isolation ON categories FOR ALL USING (user_id = current_app_user_id()) WITH CHECK (user_id = current_app_user_id());
CREATE POLICY task_statuses_user_isolation ON task_statuses FOR ALL USING (user_id = current_app_user_id()) WITH CHECK (user_id = current_app_user_id());
CREATE POLICY tasks_user_isolation ON tasks FOR ALL USING (user_id = current_app_user_id()) WITH CHECK (user_id = current_app_user_id());
CREATE POLICY task_notes_user_isolation ON task_notes FOR ALL USING (user_id = current_app_user_id()) WITH CHECK (user_id = current_app_user_id());

-- Compartidos
CREATE POLICY categories_shared_select ON categories FOR SELECT USING (has_category_access(id, current_app_user_id()));
CREATE POLICY tasks_shared_select ON tasks FOR SELECT USING (has_category_access(category_id, current_app_user_id()));
CREATE POLICY tasks_shared_insert ON tasks FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM category_shares WHERE category_id = tasks.category_id AND user_id = current_app_user_id() AND role IN ('editor', 'admin')));
CREATE POLICY task_statuses_shared_select ON task_statuses FOR SELECT USING (category_id IS NULL OR has_category_access(category_id, current_app_user_id()));

-- Invitaciones
CREATE POLICY invitations_insert_owner ON invitations FOR INSERT WITH CHECK (invited_by = current_app_user_id());
CREATE POLICY invitations_select_delete_owner ON invitations FOR ALL USING (invited_by = current_app_user_id());
CREATE POLICY invitations_select_guest ON invitations FOR SELECT USING (status = 'pending' OR status = 'accepted');
CREATE POLICY invitations_update_guest ON invitations FOR UPDATE USING (status = 'pending') WITH CHECK (status = 'accepted');

-- Permisos (Shares)
CREATE POLICY category_shares_select_all ON category_shares FOR SELECT USING (invited_by = current_app_user_id() OR user_id = current_app_user_id());
CREATE POLICY category_shares_insert_via_invite ON category_shares FOR INSERT WITH CHECK (user_id = current_app_user_id());
CREATE POLICY category_shares_update_self ON category_shares FOR UPDATE USING (user_id = current_app_user_id()) WITH CHECK (user_id = current_app_user_id());

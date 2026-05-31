-- Sharing System Extension for TaskForge
-- This file extends schema.sql with invitations and shared access

-- Invitations table: Stores pending invites sent via token
CREATE TABLE invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Category Shares table: Stores actual access granted to users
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

-- Recursive function to check if a user has access to a category (directly or via parent)
CREATE OR REPLACE FUNCTION has_category_access(_category_id UUID, _user_id TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    WITH RECURSIVE category_path AS (
      -- Start from the target category
      SELECT id, parent_id FROM categories WHERE id = _category_id
      UNION ALL
      -- Go UP the tree to find if any parent is shared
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

-- Add RLS Policies for Shared Access
-- Note: schema.sql already has owner-isolation policies. 
-- These new policies are ADDITIVE (Postgres allows access if ANY permissive policy matches).

-- 1. Categories Shared Access
CREATE POLICY categories_shared_select ON categories
  FOR SELECT
  USING (has_category_access(id, current_app_user_id()));

-- 2. Tasks Shared Access
CREATE POLICY tasks_shared_select ON tasks
  FOR SELECT
  USING (has_category_access(category_id, current_app_user_id()));

CREATE POLICY tasks_shared_insert ON tasks
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM category_shares 
      WHERE category_id = tasks.category_id 
      AND user_id = current_app_user_id() 
      AND role IN ('editor', 'admin')
    )
  );

-- 3. Task Statuses Shared Access
CREATE POLICY task_statuses_shared_select ON task_statuses
  FOR SELECT
  USING (
    category_id IS NULL OR 
    has_category_access(category_id, current_app_user_id())
  );

-- 4. Invitations Policies
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;

-- El creador tiene control total
CREATE POLICY invitations_owner_all ON invitations
  FOR ALL
  USING (invited_by = current_app_user_id())
  WITH CHECK (invited_by = current_app_user_id());

-- El invitado (o cualquiera con el token) puede VER la invitación para aceptarla
CREATE POLICY invitations_public_read ON invitations
  FOR SELECT
  USING (status = 'pending'); 

-- 5. Category Shares Policies (Owner or Recipient)
ALTER TABLE category_shares ENABLE ROW LEVEL SECURITY;
CREATE POLICY category_shares_isolation ON category_shares
  FOR SELECT
  USING (
    invited_by = current_app_user_id() OR 
    user_id = current_app_user_id()
  );

ALTER TYPE public.integration_status ADD VALUE IF NOT EXISTS 'expired';

ALTER TABLE public.integration_connections
  ADD COLUMN IF NOT EXISTS connected_at timestamptz,
  ADD COLUMN IF NOT EXISTS config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

ALTER TABLE public.external_entity_mappings
  ADD COLUMN IF NOT EXISTS sync_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS external_entity_mappings_external_uniq
  ON public.external_entity_mappings (integration_connection_id, entity_type, external_id);

CREATE UNIQUE INDEX IF NOT EXISTS external_entity_mappings_internal_uniq
  ON public.external_entity_mappings (integration_connection_id, entity_type, internal_entity_id);

CREATE INDEX IF NOT EXISTS external_entity_mappings_external_id_idx
  ON public.external_entity_mappings (external_id);

CREATE INDEX IF NOT EXISTS external_entity_mappings_connection_idx
  ON public.external_entity_mappings (integration_connection_id);

CREATE INDEX IF NOT EXISTS integration_connections_org_workspace_idx
  ON public.integration_connections (organization_id, workspace_id);
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS split_group_id uuid,
  ADD COLUMN IF NOT EXISTS split_percent numeric(6,3);

CREATE INDEX IF NOT EXISTS expenses_split_group_id_idx ON public.expenses (split_group_id) WHERE split_group_id IS NOT NULL;
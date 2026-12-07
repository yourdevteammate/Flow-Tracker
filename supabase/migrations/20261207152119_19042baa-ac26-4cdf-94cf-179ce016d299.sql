UPDATE public.team_members SET team_role = 'member' WHERE team_role = 'lead';
UPDATE public.projects SET lead_membership_id = NULL WHERE lead_membership_id IS NOT NULL;
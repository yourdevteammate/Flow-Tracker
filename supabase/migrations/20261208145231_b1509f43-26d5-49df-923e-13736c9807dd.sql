alter table public.client_status_email_settings drop constraint if exists client_status_email_settings_cadence_check;
update public.client_status_email_settings set cadence = 'daily_ai' where cadence = 'feature';
alter table public.client_status_email_settings add constraint client_status_email_settings_cadence_check check (cadence in ('daily_ai','weekly','twice_weekly','off'));
alter table public.client_status_email_settings alter column cadence set default 'daily_ai';
alter table public.client_status_email_settings add column last_ai_check_at timestamptz;
alter table public.client_status_emails drop constraint if exists client_status_emails_trigger_check;
update public.client_status_emails set trigger = 'daily_ai' where trigger = 'feature';
alter table public.client_status_emails add constraint client_status_emails_trigger_check check (trigger in ('manual','daily_ai','schedule'));
alter table public.client_status_emails add column reason text;
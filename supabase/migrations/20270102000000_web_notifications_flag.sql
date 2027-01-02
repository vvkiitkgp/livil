-- Feature flag for the notification bell in the web studio, switched off.
--
-- The bell adds no new kind of write: it lists with activity_list_v2 and marks the signed-in
-- person's own rows read under activity_notifications_update_own, as shipped apps already may.
-- So nothing here needs a public.feature_on('web_notifications') check, and older apps are
-- unaffected: they never ask for this key.
insert into public.app_switches (key) values ('web_notifications') on conflict (key) do nothing;

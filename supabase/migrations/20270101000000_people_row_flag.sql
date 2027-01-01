-- Feature flag for the sideways "People you may know" row in Home and Search, switched off.
--
-- The row adds no writes of its own: it reads search_discover_people, and its buttons use
-- send_friend_request / accept_friend_request and suggestion_dismissals exactly as shipped apps
-- already do. So nothing here needs a public.feature_on('people_row') check, and older apps are
-- unaffected: they never ask for this key.
insert into public.app_switches (key) values ('people_row') on conflict (key) do nothing;

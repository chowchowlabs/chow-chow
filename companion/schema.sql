REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE TABLE households (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL);
CREATE TABLE identities (provider text, subject text, account_id uuid NOT NULL REFERENCES accounts, PRIMARY KEY(provider,subject));
CREATE TABLE sessions (digest text PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts, expires timestamptz NOT NULL);
CREATE TABLE memberships (household_id uuid REFERENCES households, account_id uuid REFERENCES accounts, PRIMARY KEY(household_id,account_id));
CREATE TABLE profiles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), household_id uuid NOT NULL REFERENCES households,
  name text NOT NULL, audience text NOT NULL CHECK(audience IN ('child','adult','unspecified')),
  conditions text[] NOT NULL, interval_hours numeric CHECK(interval_hours BETWEEN 0.05 AND 720),
  revision bigint NOT NULL DEFAULT 0, UNIQUE(household_id,id));
CREATE TABLE grants (household_id uuid, profile_id uuid, account_id uuid, permission text NOT NULL CHECK(permission IN ('manager','editor','viewer')),
  PRIMARY KEY(profile_id,account_id), FOREIGN KEY(household_id,account_id) REFERENCES memberships,
  FOREIGN KEY(household_id,profile_id) REFERENCES profiles(household_id,id));
CREATE TABLE entries (id uuid PRIMARY KEY, profile_id uuid NOT NULL REFERENCES profiles, author uuid NOT NULL REFERENCES accounts,
  kind text NOT NULL CHECK(kind IN ('meal','symptom','activity','sleep','measurement','note')),
  body text NOT NULL, occurred_at timestamptz NOT NULL, source text NOT NULL, food jsonb, updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX entries_timeline ON entries(profile_id,occurred_at DESC);
CREATE TABLE articles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL, version int NOT NULL,
  title text NOT NULL, publisher text NOT NULL, url text NOT NULL, passage text NOT NULL, condition text NOT NULL, audience text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','withdrawn')),
  reviewer text, reviewed_at timestamptz, UNIQUE(slug,version));
CREATE UNIQUE INDEX one_approved ON articles(slug) WHERE status='approved';
CREATE TABLE schedules (profile_id uuid PRIMARY KEY REFERENCES profiles, due timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz, fingerprint text, lease_id uuid, leased_until timestamptz, failures int NOT NULL DEFAULT 0);
CREATE TABLE reports (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES profiles,
  fingerprint text NOT NULL, payload jsonb NOT NULL, generated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(profile_id,fingerprint));
CREATE TABLE questions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES profiles,
  author uuid NOT NULL REFERENCES accounts, prompt text NOT NULL, payload jsonb NOT NULL, created_at timestamptz DEFAULT now());

CREATE FUNCTION actor() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.actor',true),'')::uuid $$;
CREATE FUNCTION worker_profile() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.profile',true),'')::uuid $$;
CREATE FUNCTION allowed(pid uuid, perms text[] DEFAULT ARRAY['manager','editor','viewer']) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT FROM grants WHERE profile_id=pid AND account_id=actor() AND permission=ANY(perms)) $$;
CREATE FUNCTION start_session(credential text, token text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE aid uuid; BEGIN
 SELECT account_id INTO aid FROM identities WHERE provider='access_id' AND subject=credential;
 IF aid IS NOT NULL THEN INSERT INTO sessions VALUES(token,aid,now()+interval '14 days'); END IF;
 RETURN aid; END $$;
CREATE FUNCTION session_actor(token text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT account_id FROM sessions WHERE digest=token AND expires>now() $$;
CREATE FUNCTION end_session(token text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 DELETE FROM sessions WHERE digest=token $$;
CREATE FUNCTION new_profile(hid uuid, label text, age_group text, focus text[]) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE pid uuid; BEGIN
 IF NOT EXISTS(SELECT FROM memberships WHERE household_id=hid AND account_id=actor()) THEN RETURN NULL; END IF;
 INSERT INTO profiles(household_id,name,audience,conditions) VALUES(hid,label,age_group,focus) RETURNING id INTO pid;
 INSERT INTO grants VALUES(hid,pid,actor(),'manager'); INSERT INTO schedules(profile_id) VALUES(pid); RETURN pid; END $$;
CREATE FUNCTION share_profile(pid uuid, target uuid, perm text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE hid uuid; BEGIN
 IF NOT allowed(pid,ARRAY['manager']) OR perm NOT IN ('editor','viewer','remove') OR target=actor() THEN RETURN false; END IF;
 SELECT household_id INTO hid FROM profiles WHERE id=pid;
 IF NOT EXISTS(SELECT FROM memberships WHERE household_id=hid AND account_id=target) THEN RETURN false; END IF;
 IF perm='remove' THEN DELETE FROM grants WHERE profile_id=pid AND account_id=target AND permission<>'manager';
 ELSE INSERT INTO grants VALUES(hid,pid,target,perm) ON CONFLICT(profile_id,account_id) DO UPDATE SET permission=excluded.permission WHERE grants.permission<>'manager'; END IF;
 RETURN FOUND; END $$;
CREATE FUNCTION entry_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 BEGIN UPDATE profiles SET revision=revision+1 WHERE id=coalesce(NEW.profile_id,OLD.profile_id); RETURN NULL; END $$;
CREATE TRIGGER journal_revision AFTER INSERT OR UPDATE OR DELETE ON entries FOR EACH ROW EXECUTE FUNCTION entry_changed();
CREATE FUNCTION claim_profile() RETURNS TABLE(pid uuid, lease uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 UPDATE schedules SET lease_id=gen_random_uuid(),leased_until=now()+interval '3 minutes'
 WHERE profile_id=(SELECT profile_id FROM schedules WHERE due<=now() AND (leased_until IS NULL OR leased_until<now())
 ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING profile_id,lease_id $$;
CREATE FUNCTION schedule_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 BEGIN UPDATE schedules SET due=now() WHERE profile_id=NEW.id; RETURN NULL; END $$;
CREATE TRIGGER reschedule AFTER UPDATE OF interval_hours,conditions,audience ON profiles FOR EACH ROW EXECUTE FUNCTION schedule_changed();

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_membership ON memberships FOR SELECT TO companion_web USING(account_id=actor());
ALTER TABLE households ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_household ON households FOR SELECT TO companion_web USING(id IN (SELECT household_id FROM memberships));
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible_profile ON profiles FOR SELECT TO companion_web USING(allowed(id));
CREATE POLICY manage_profile ON profiles FOR UPDATE TO companion_web USING(allowed(id,ARRAY['manager']));
ALTER TABLE grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_grants ON grants FOR SELECT TO companion_web USING(account_id=actor() OR allowed(profile_id,ARRAY['manager']));
ALTER TABLE entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_entry ON entries FOR SELECT TO companion_web USING(allowed(profile_id));
CREATE POLICY create_entry ON entries FOR INSERT TO companion_web WITH CHECK(allowed(profile_id,ARRAY['editor','manager']) AND author=actor());
CREATE POLICY edit_entry ON entries FOR UPDATE TO companion_web USING(allowed(profile_id,ARRAY['editor','manager']));
CREATE POLICY delete_entry ON entries FOR DELETE TO companion_web USING(allowed(profile_id,ARRAY['editor','manager']));
ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_question ON questions FOR SELECT TO companion_web USING(allowed(profile_id));
CREATE POLICY add_question ON questions FOR INSERT TO companion_web WITH CHECK(author=actor() AND allowed(profile_id));
ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_report ON reports FOR SELECT TO companion_web USING(allowed(profile_id));
ALTER TABLE schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_schedule ON schedules FOR SELECT TO companion_web USING(allowed(profile_id));
ALTER TABLE articles ENABLE ROW LEVEL SECURITY;
CREATE POLICY reviewed ON articles FOR SELECT TO companion_web,companion_worker USING(status='approved');

CREATE POLICY worker_profiles ON profiles FOR SELECT TO companion_worker USING(id=worker_profile());
CREATE POLICY worker_entries ON entries FOR SELECT TO companion_worker USING(profile_id=worker_profile());
CREATE POLICY worker_schedule ON schedules TO companion_worker USING(profile_id=worker_profile()) WITH CHECK(profile_id=worker_profile());
CREATE POLICY worker_reports ON reports TO companion_worker USING(profile_id=worker_profile()) WITH CHECK(profile_id=worker_profile());
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT EXECUTE ON FUNCTION actor(),allowed(uuid,text[]),start_session(text,text),session_actor(text),end_session(text),new_profile(uuid,text,text,text[]),share_profile(uuid,uuid,text) TO companion_web;
GRANT EXECUTE ON FUNCTION worker_profile(),claim_profile() TO companion_worker;
GRANT SELECT ON memberships,households,profiles,grants,entries,schedules,reports,questions,articles TO companion_web;
GRANT UPDATE(interval_hours,conditions,audience,name) ON profiles TO companion_web;
GRANT INSERT,DELETE ON entries TO companion_web;
GRANT UPDATE(kind,body,occurred_at,food,updated_at) ON entries TO companion_web;
GRANT INSERT ON questions TO companion_web;
GRANT SELECT ON profiles,entries,schedules,reports,articles TO companion_worker;
GRANT UPDATE ON schedules TO companion_worker;
GRANT INSERT ON reports TO companion_worker;

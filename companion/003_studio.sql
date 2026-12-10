-- Rich Studio records follow the same profile grants as the journal.
ALTER TABLE profiles ADD COLUMN studio_key text;
CREATE UNIQUE INDEX studio_profile_key ON profiles(studio_key) WHERE studio_key IS NOT NULL;
ALTER TABLE profiles ADD COLUMN archived boolean NOT NULL DEFAULT false;
GRANT UPDATE(studio_key,archived) ON profiles TO companion_web;
CREATE TABLE studio_sections (
    profile_id uuid PRIMARY KEY REFERENCES profiles,
    content jsonb NOT NULL
);
ALTER TABLE studio_sections ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_section ON studio_sections FOR SELECT USING (allowed(profile_id));
CREATE POLICY add_section ON studio_sections FOR INSERT WITH CHECK (allowed(profile_id,ARRAY['manager','editor']));
CREATE POLICY update_section ON studio_sections FOR UPDATE USING (allowed(profile_id,ARRAY['manager','editor']));
GRANT SELECT,INSERT,UPDATE ON studio_sections TO companion_web;
ALTER TABLE entries ADD COLUMN studio_record jsonb;
GRANT UPDATE(studio_record) ON entries TO companion_web;
CREATE TABLE studio_preferences (
    account_id uuid PRIMARY KEY REFERENCES accounts,
    active_profile text, display_name text
);
ALTER TABLE studio_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_preferences ON studio_preferences USING(account_id=actor()) WITH CHECK(account_id=actor());
GRANT SELECT,INSERT,UPDATE ON studio_preferences TO companion_web;
CREATE TABLE studio_feedback(id uuid PRIMARY KEY, account_id uuid REFERENCES accounts, content jsonb NOT NULL);
ALTER TABLE studio_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY send_feedback ON studio_feedback FOR INSERT WITH CHECK(account_id=actor());
GRANT INSERT ON studio_feedback TO companion_web;

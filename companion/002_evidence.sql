ALTER TABLE profiles ADD COLUMN evidence_revision bigint NOT NULL DEFAULT 0;
CREATE OR REPLACE FUNCTION entry_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 BEGIN UPDATE profiles SET revision=revision+1, evidence_revision=evidence_revision+(TG_OP<>'INSERT')::int
 WHERE id=coalesce(NEW.profile_id,OLD.profile_id); RETURN NULL; END $$;
CREATE INDEX report_history ON reports(profile_id,generated_at DESC);
CREATE INDEX question_history ON questions(profile_id,created_at DESC);
ALTER POLICY add_question ON questions WITH CHECK(author=actor() AND allowed(profile_id,ARRAY['editor','manager']));

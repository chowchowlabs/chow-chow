-- An archived journal keeps its history for recovery and leaves the review queue.
CREATE FUNCTION stop_archived_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public AS $$
BEGIN
    IF NEW.archived AND NOT OLD.archived THEN
        DELETE FROM schedules WHERE profile_id=NEW.id;
    END IF;
    RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION stop_archived_review() FROM PUBLIC;
CREATE TRIGGER archived_review AFTER UPDATE OF archived ON profiles
FOR EACH ROW EXECUTE FUNCTION stop_archived_review();

-- Attaching an original UI record to a migrated entry keeps the same evidence.
CREATE OR REPLACE FUNCTION entry_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
    IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'studio_record')=(to_jsonb(OLD)-'studio_record') THEN RETURN NULL; END IF;
    UPDATE profiles SET revision=revision+1, evidence_revision=evidence_revision+(TG_OP<>'INSERT')::int
        WHERE id=coalesce(NEW.profile_id,OLD.profile_id);
    RETURN NULL;
END $$;

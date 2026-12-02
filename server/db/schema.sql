-- AHMA database schema (PostgreSQL 16).
-- One table for each entity class of the DataStore. Primary keys are UUIDs.
-- npm run db:reset drops and recreates these tables, then loads db/sample-data.json.

DROP TABLE IF EXISTS service_record CASCADE;
DROP TABLE IF EXISTS ai_diagnosis CASCADE;
DROP TABLE IF EXISTS maintenance_task CASCADE;
DROP TABLE IF EXISTS appliance CASCADE;
DROP TABLE IF EXISTS session CASCADE;
DROP TABLE IF EXISTS homeowner CASCADE;

CREATE TABLE homeowner (
  user_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name          varchar(70)  NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 70),
  email              varchar(254) NOT NULL CHECK (email = lower(email)),
  password_hash      text         NOT NULL,
  two_factor_enabled boolean      NOT NULL DEFAULT false,
  failed_login_count integer      NOT NULL DEFAULT 0 CHECK (failed_login_count BETWEEN 0 AND 5),
  locked_until       timestamptz  NULL,
  last_login_at      timestamptz  NULL
);
-- Emails are compared without regard to case: they are stored in lower case and unique.
CREATE UNIQUE INDEX homeowner_email_unique ON homeowner (lower(email));

CREATE TABLE session (
  session_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL REFERENCES homeowner (user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  state      varchar(6)  NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'ended')),
  CHECK (expires_at > created_at)
);
CREATE INDEX session_user_idx ON session (user_id);

CREATE TABLE appliance (
  appliance_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid        NOT NULL REFERENCES homeowner (user_id) ON DELETE CASCADE,
  name            varchar(70) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 70),
  type            varchar(70) NULL,
  brand           varchar(70) NULL,
  model           varchar(70) NULL,
  date_acquired   date        NULL,
  warranty_months integer     NOT NULL DEFAULT 0 CHECK (warranty_months BETWEEN 0 AND 600),
  photo_url       text        NULL,
  status          varchar(20) NOT NULL DEFAULT 'Active'
);
CREATE INDEX appliance_user_idx ON appliance (user_id);

CREATE TABLE ai_diagnosis (
  diagnosis_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appliance_id     uuid          NOT NULL REFERENCES appliance (appliance_id) ON DELETE CASCADE,
  symptom          varchar(1000) NOT NULL CHECK (char_length(btrim(symptom)) >= 1),
  probable_cause   text          NOT NULL CHECK (char_length(btrim(probable_cause)) >= 1),
  recommended_step text          NOT NULL,
  safety_critical  boolean       NOT NULL,
  created_at       timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX ai_diagnosis_appliance_idx ON ai_diagnosis (appliance_id);

CREATE TABLE maintenance_task (
  task_id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appliance_id   uuid         NOT NULL REFERENCES appliance (appliance_id) ON DELETE CASCADE,
  description    varchar(200) NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 200),
  frequency_days integer      NOT NULL CHECK (frequency_days > 0 AND frequency_days <= 3650),
  next_due_date  date         NOT NULL,
  priority       varchar(6)   NOT NULL CHECK (priority IN ('High', 'Medium', 'Low')),
  status         varchar(20)  NOT NULL DEFAULT 'Active'
);
CREATE INDEX maintenance_task_appliance_idx ON maintenance_task (appliance_id);

CREATE TABLE service_record (
  service_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id         uuid          NULL REFERENCES maintenance_task (task_id) ON DELETE CASCADE,
  appliance_id    uuid          NOT NULL REFERENCES appliance (appliance_id) ON DELETE CASCADE,
  completion_date date          NOT NULL,
  performed_by    varchar(16)   NOT NULL CHECK (performed_by IN ('Self', 'Service Provider')),
  provider_name   varchar(70)   NULL,
  cost            numeric(7, 2) NULL CHECK (cost >= 0 AND cost <= 99999.99),
  notes           varchar(500)  NULL,
  attachment_url  text          NULL,
  -- A provider name is given exactly when a service provider did the work.
  CHECK ((performed_by = 'Service Provider') = (provider_name IS NOT NULL))
);
CREATE INDEX service_record_appliance_idx ON service_record (appliance_id);
CREATE INDEX service_record_task_idx ON service_record (task_id);

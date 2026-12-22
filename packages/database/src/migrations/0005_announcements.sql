-- The site's announcements, each with when it shows. Before this there was one, a setting (`site_settings`'
-- `announcement`): the server moves it here as it starts.

-- up

CREATE TYPE announcement_tone AS ENUM ('info', 'success', 'warning');
CREATE TYPE announcement_repeat AS ENUM ('daily', 'weekly', 'monthly', 'yearly');

-- `starts_at` and `ends_at` are wall-clock times in `time_zone`, not moments: one that repeats at 9:00 stays at 9:00
-- when the clocks change. No start shows it at once; no end keeps it until it's deleted. One that repeats has both,
-- its first showing's.
CREATE TABLE announcements (
    id            uuid                PRIMARY KEY DEFAULT uuidv7(),
    created_at    timestamptz         NOT NULL DEFAULT NOW(),
    updated_at    timestamptz         NOT NULL DEFAULT NOW(),
    updated_by    citext              NOT NULL,
    text          text                NOT NULL CHECK (length(text) BETWEEN 1 AND 200),
    tone          announcement_tone   NOT NULL,
    href          text                CHECK (length(href) BETWEEN 1 AND 500),
    link_text     text                CHECK (length(link_text) <= 40),
    starts_at     timestamp,
    ends_at       timestamp           CHECK (ends_at > starts_at),
    repeat        announcement_repeat,
    repeat_days   smallint[]          NOT NULL DEFAULT '{}' CHECK (repeat_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
    repeat_until  date,
    time_zone     text                NOT NULL CHECK (length(time_zone) BETWEEN 1 AND 64),
    CHECK (repeat IS NULL OR (starts_at IS NOT NULL AND ends_at IS NOT NULL)),
    CHECK ((repeat IS NOT DISTINCT FROM 'weekly') = (cardinality(repeat_days) > 0)),
    CHECK (repeat IS NOT NULL OR repeat_until IS NULL)
);
SELECT core.attach_updated_at_trigger('public', 'announcements');
-- The server writes them, changes what they say and when they show, and deletes them.
GRANT SELECT, INSERT, DELETE ON TABLE announcements TO raineworks_server;
GRANT UPDATE (updated_by, text, tone, href, link_text, starts_at, ends_at, repeat, repeat_days, repeat_until, time_zone)
    ON TABLE announcements TO raineworks_server;

-- down

DROP TABLE announcements;
DROP TYPE announcement_repeat;
DROP TYPE announcement_tone;

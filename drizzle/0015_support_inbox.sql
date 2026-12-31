CREATE TABLE support_inbox (
 id serial PRIMARY KEY, email text NOT NULL, message text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), archived boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE support_answers (
 id serial PRIMARY KEY, ticket integer NOT NULL REFERENCES support_inbox(id) ON DELETE CASCADE,
 body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'sending' CHECK (state IN ('sending','sent','failed'))
);
CREATE INDEX support_answers_ticket ON support_answers(ticket,id);
--> statement-breakpoint
-- Keep the original number for the first occurrence and allocate fresh numbers for duplicates.
WITH old AS (
 SELECT t, (t->>'id')::int n, ord FROM platform_store s,
 jsonb_array_elements(s.data->'tickets') WITH ORDINALITY AS source(t,ord) WHERE s.id='shared'
), ranked AS (
 SELECT *, row_number() OVER (PARTITION BY n ORDER BY ord) occurrence,
 max(n) OVER () largest FROM old
)
INSERT INTO support_inbox(id,email,message,created_at)
SELECT CASE WHEN occurrence=1 AND n>0 THEN n ELSE greatest(largest,0)+ord END,
 coalesce(t->>'email',''), coalesce(t->>'message',''), coalesce((t->>'createdAt')::timestamptz,now()) FROM ranked;
SELECT setval('support_inbox_id_seq',greatest(1,(SELECT max(id) FROM support_inbox),(SELECT (data->>'ticketSeq')::int FROM platform_store WHERE id='shared')));
UPDATE platform_store SET data=jsonb_set(data,'{tickets}','[]'::jsonb) WHERE id='shared';

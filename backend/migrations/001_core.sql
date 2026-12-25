create table price_book_versions(
 version text primary key, currency text not null check(currency='USD'),
 effective_from date not null, effective_to date, created_at timestamptz default now(),
 check(effective_to>effective_from),
 exclude using gist (daterange(effective_from,effective_to,'[)') with &&)
);
create table price_rows(
 id serial primary key, version text references price_book_versions not null,
 provider text not null, model text not null, input_rate numeric(20,9) not null,
 output_rate numeric(20,9) not null, cached_rate numeric(20,9), unit int not null check(unit in (1000,1000000)),
 title text not null, url text not null, accessed date not null, review_by date not null,
 unique(version,provider,model), unique(id,version)
);
create table import_batches (
 id text primary key, source text not null, mapping jsonb not null, report jsonb not null,
 created_at timestamptz default now()
);
create table usage_events (
 id text primary key, occurred_at timestamptz not null, application text not null,
 feature text not null, provider text not null, model text not null, input_tokens int not null,
 output_tokens int not null, cached_input_tokens int, request_count int not null,
 latency_ms int, status text not null check(status in ('success','error','abstained')),
 task_id text, source text not null, import_batch_id text references import_batches,
 supersedes text unique references usage_events, created_at timestamptz default now(),
 check(id<>supersedes and input_tokens>=0 and output_tokens>=0 and request_count>0
 and (cached_input_tokens is null or cached_input_tokens between 0 and input_tokens))
);
create table priced_events(
 event_id text primary key references usage_events,version text not null,price_row_id int not null,
 input_cost numeric(32,16) not null,output_cost numeric(32,16) not null,cached_cost numeric(32,16) not null,
 cost numeric(28,6) not null,computed_at timestamptz default now(),
 foreign key(price_row_id,version) references price_rows(id,version)
);
create table quality_records(
 id text primary key, application text not null, feature text not null, provider text not null,
 model text not null, day date not null, metric text not null, numerator bigint not null,
 denominator bigint not null check(denominator>0),source text not null,created_at timestamptz default now()
);
create table budgets(
 id serial primary key,application text not null,month date not null,amount numeric(18,2) not null check(amount>0),
 currency text default 'USD',thresholds jsonb not null,version int not null,
 created_at timestamptz default now(),unique(application,month,version)
);
create table alerts(
 id serial primary key,budget_id int references budgets,threshold int,burn numeric,projected numeric,
 method text, created_at timestamptz default now(),acknowledged_at timestamptz, unique(budget_id,threshold)
);
create table reconciliations(
 id serial primary key,provider text,period_start date,period_end date,invoice numeric,estimate numeric,
 gap numeric,percent numeric,reasons jsonb,versions jsonb,created_at timestamptz default now()
);
create table audit_log(id bigserial primary key, actor text,kind text,payload jsonb,previous_hash text,entry_hash text,created_at timestamptz default now());
create function immutable_row() returns trigger language plpgsql as $$
begin raise exception 'Append only'; end $$;
do $$ declare t text; begin
 foreach t in array array['usage_events','quality_records','priced_events','price_rows','price_book_versions','import_batches','audit_log','budgets','reconciliations'] loop
 execute format('create trigger immutable before update or delete on %I for each row execute function immutable_row()',t);
 end loop; end $$;
create view history as
 select u.*, (u.occurred_at at time zone 'UTC')::date as day,p.version,p.cost,p.price_row_id,
 p.input_cost,p.output_cost,p.cached_cost,s.id replaced_by
 from usage_events u left join priced_events p on p.event_id=u.id left join usage_events s on s.supersedes=u.id;
create view current_events as select * from history where replaced_by is null;
create materialized view daily as
 with ranked as (
 select *,row_number() over(partition by day,application,feature,provider,model,task_id order by occurred_at desc,id desc) as position
 from current_events
 )
 select day,application,feature,provider,model,version,
 sum(cost) spend,count(*) events,count(*) filter(where cost is null) unpriced,
 sum(input_tokens::bigint+output_tokens) tokens,sum(request_count) requests,
 sum(request_count) filter(where status='error') errors,
 sum(cost) filter(where status='error') error_spend,
 count(*) filter(where task_id is null) unknown,
 count(*) filter(where task_id is not null and position=1) tasks,
 count(*) filter(where task_id is not null and position=1 and status='success') successes,
 count(*) filter(where task_id is not null and position=1 and status='abstained') abstentions,
 array_agg(latency_ms order by latency_ms) filter(where latency_ms is not null) latencies
 from ranked group by 1,2,3,4,5,6;
create index daily_key on daily(day,application,feature,provider,model);
create index event_date on usage_events(occurred_at);

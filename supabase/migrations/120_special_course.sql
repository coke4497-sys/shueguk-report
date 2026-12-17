-- 120: 방학 특강 수강신청 (2026-12-17 원장님 "이런 신청을 슈퍼스타 페이지에서 받는다면 바로 정리할 수 있고 시간표 구성도 쉬울 것"
--      → 고른 것: 수강신청만(수요조사는 그대로 폼) · 정원 선착순 · 특강 반을 시간표에 넣기 · 외부 학생도)
-- · sc_courses  = 특강(제목·짧은 이름·대상 학년·기간·신청 열림·외부 학생 받기)
-- · sc_classes  = 특강의 반(A반·B반 — 요일·시간·센터·선생님·정원). 반마다 슈국 스케쥴 정규 시간표에 반 하나(tt_classes r###, kind '특강')를
--                 만들고 '적용일변경' 기록 세 줄(2000-01-01 숨김 · 시작일 보임 · 끝 다음 날 숨김)로 특강 기간에만 보이게 한다.
-- · sc_signups  = 신청(재원생 = students.id, 외부 = 이름·연락처). 신청하면 그 반 명단(roster)에 토큰을 넣고 tt_log '추가'를 남긴다.
--                 재원생 토큰 = 학생정보 이름, 외부 학생 = '이름(체험)'(등록 전 표기라 같은 이름 재원생과 잇지 않는다).
-- · 특강마다 한 반만 신청(옮기면 원래 반에서 빠진다). 정원은 잠금(pg_advisory_xact_lock) 안에서 센다.
-- · 외부 학생 신청은 대기 슈스 예비 명단에도 한 줄(같은 이름·번호가 이미 있으면 메모만).
-- 학생 함수(anon): sc_mine · sc_pick / 공개 신청(anon): sc_public · sc_apply
-- 신청 안내 글: sc_notes(시즌 × 학년) — 학생·공개 화면 맨 위
-- 선생님 함수(authenticated): sc_note_save · sc_course_save · sc_course_del · sc_class_save · sc_class_del · sc_signup_drop · sc_signup_add

create table if not exists public.sc_courses (
  id bigint generated always as identity primary key,
  season text not null default '',
  title text not null check (char_length(title) between 1 and 60),
  short text not null check (char_length(short) between 1 and 12),
  grades text[] not null default '{}',
  starts date not null,
  ends date not null,
  memo text not null default '' check (char_length(memo) <= 1000),
  open boolean not null default false,
  ext boolean not null default true,
  ord int not null default 0,
  updated_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends >= starts)
);
create table if not exists public.sc_classes (
  id bigint generated always as identity primary key,
  course_id bigint not null references public.sc_courses(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 10),
  day text not null check (day in ('월','화','수','목','금','토','일')),
  start_time text not null,
  end_time text not null,
  location text not null default '',
  teacher text not null default '',
  cap int not null default 10 check (cap between 1 and 99),
  tt_class_id text not null default '',
  ord int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.sc_signups (
  id bigint generated always as identity primary key,
  course_id bigint not null references public.sc_courses(id) on delete cascade,
  class_id bigint not null references public.sc_classes(id) on delete restrict,
  student_id bigint references public.students(id) on delete set null,
  ext boolean not null default false,
  name text not null,
  school text not null default '',
  grade text not null default '',
  phone_parent text not null default '',
  phone_student text not null default '',
  token text not null,
  by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 신청 안내 글(시즌 × 학년 하나) — 학생 화면·공개 신청 페이지 맨 위에 그대로 보인다(2026-12-17 원장님 "안내화면에 넣을겁니다")
create table if not exists public.sc_notes (
  id bigint generated always as identity primary key,
  season text not null default '',
  grade text not null default '',
  body text not null default '' check (char_length(body) <= 5000),
  updated_by_name text not null default '',
  updated_at timestamptz not null default now(),
  unique (season, grade)
);
create unique index if not exists sc_signups_stu_uniq on public.sc_signups (course_id, student_id) where student_id is not null;
create unique index if not exists sc_signups_ext_uniq on public.sc_signups (course_id, name, phone_parent) where ext;
create index if not exists sc_signups_class_idx on public.sc_signups (class_id);

do $$ declare t text; begin
  foreach t in array array['sc_courses','sc_classes','sc_signups','sc_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists teacher_read on public.%I', t);
    execute format('create policy teacher_read on public.%I for select to authenticated using (true)', t);
    execute format('revoke all privileges on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'audit_attach') then
    perform private.audit_attach('sc_courses'); perform private.audit_attach('sc_classes'); perform private.audit_attach('sc_signups'); perform private.audit_attach('sc_notes');
  end if;
end $$;

-- '2027 고등 1학년' → '고1', '중등 2학년' → '중2', 이미 '고1'이면 그대로
create or replace function public.sc_grade_(g text)
returns text language sql immutable set search_path = '' as $$
  select case
    when coalesce(g,'') ~ '(초|중|고)[1-6]' then substring(g from '(초|중|고)[1-6]')
    when coalesce(g,'') ~ '(초등|중등|고등)\s*[1-6]\s*학년' then
      left(substring(g from '(초등|중등|고등)'), 1) || substring(g from '(?:초등|중등|고등)\s*([1-6])\s*학년')
    else '' end
$$;

create or replace function public.sc_me_name_()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select t.display_name from public.teacher_accounts t where t.user_id = auth.uid() and t.active limit 1), '선생님')
$$;

-- 명단에 토큰 넣기·빼기 + 기록
create or replace function public.sc_roster_(v_cid text, v_tok text, v_add boolean, v_by text)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.tt_classes; toks text[];
begin
  if coalesce(v_cid,'') = '' or coalesce(v_tok,'') = '' then return; end if;
  select * into r from public.tt_classes where book = '정규' and class_id = v_cid for update;
  if r.id is null then return; end if;
  toks := array_remove(regexp_split_to_array(btrim(r.roster), '\s+'), '');
  if v_add then
    if v_tok = any(toks) then return; end if;
    toks := toks || v_tok;
  else
    if not (v_tok = any(toks)) then return; end if;
    toks := array_remove(toks, v_tok);
  end if;
  update public.tt_classes set roster = array_to_string(toks, ' '), updated_at = now() where id = r.id;
  insert into public.tt_log (kind, student, from_class_id, from_class, to_class_id, to_class, reason, book, author)
  values (case when v_add then '추가' else '빼기' end, v_tok,
          case when v_add then '' else v_cid end, case when v_add then '' else r.name end,
          case when v_add then v_cid else '' end, case when v_add then r.name else '' end,
          case when v_add then '특강 신청' else '특강 신청 취소' end, '정규', left(coalesce(v_by,''), 40));
end $$;

-- 반의 시간표 줄과 기간 기록을 특강에 맞춘다(만들기·고치기·특강 기간 바꾸기)
create or replace function public.sc_tt_sync_(v_id bigint, v_by text)
returns void language plpgsql security definer set search_path = '' as $$
declare k public.sc_classes; c public.sc_courses; v_cid text; v_name text; n int;
begin
  select * into k from public.sc_classes where id = v_id;
  if k.id is null then return; end if;
  select * into c from public.sc_courses where id = k.course_id;
  v_name := left(btrim(concat_ws(' ', coalesce(c.grades[1], ''), c.short, k.label)), 60);
  v_cid := k.tt_class_id;
  if v_cid = '' then
    perform pg_advisory_xact_lock(hashtext('tt_class_id_alloc'));
    select coalesce(max(substring(x from 2)::int), 0) + 1 into n from (
      select class_id x from public.tt_classes where class_id ~ '^r[0-9]+$'
      union all select from_class_id from public.tt_log where from_class_id ~ '^r[0-9]+$'
      union all select to_class_id from public.tt_log where to_class_id ~ '^r[0-9]+$') s;
    v_cid := 'r' || lpad(n::text, 3, '0');
    insert into public.tt_classes (book, class_id, day, start_time, end_time, location, teacher, name, roster, kind, cap)
    values ('정규', v_cid, k.day, k.start_time, k.end_time, k.location, k.teacher, v_name, '', '특강', k.cap);
    update public.sc_classes set tt_class_id = v_cid where id = k.id;
    insert into public.tt_log (kind, student, to_class_id, to_class, reason, book, author)
    values ('반추가', '', v_cid, v_name, '특강 반 만들기', '정규', left(coalesce(v_by,''), 40));
  else
    update public.tt_classes set day = k.day, start_time = k.start_time, end_time = k.end_time, location = k.location,
           teacher = k.teacher, name = v_name, kind = '특강', cap = k.cap, updated_at = now()
     where book = '정규' and class_id = v_cid;
  end if;
  delete from public.tt_log where kind = '적용일변경' and book = '정규' and from_class_id = v_cid;
  insert into public.tt_log (kind, student, from_class_id, from_class, reason, book, apply_date, author) values
    ('적용일변경', '', v_cid, v_name, '특강 기간 전' || chr(10) || '#spec {"end":true}', '정규', date '2000-01-01', left(coalesce(v_by,''), 40)),
    ('적용일변경', '', v_cid, v_name, '특강 시작' || chr(10) || '#spec {"after":{}}', '정규', c.starts, left(coalesce(v_by,''), 40)),
    ('적용일변경', '', v_cid, v_name, '특강 끝' || chr(10) || '#spec {"end":true}', '정규', c.ends + 1, left(coalesce(v_by,''), 40));
end $$;

-- ── 선생님 함수 ──────────────────────────────────────────────
create or replace function public.sc_course_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint := nullif(p->>'id','')::bigint; v_by text := public.sc_me_name_(); c public.sc_courses; k record;
        v_g text[];
begin
  if auth.uid() is null then raise exception 'not_teacher'; end if;
  select coalesce(array_agg(distinct g), '{}') into v_g
    from jsonb_array_elements_text(coalesce(p->'grades', '[]'::jsonb)) g where g ~ '^(초[1-6]|중[1-3]|고[1-3])$';
  if v_id is null then
    insert into public.sc_courses (season, title, short, grades, starts, ends, memo, open, ext, ord, updated_by_name)
    values (left(btrim(coalesce(p->>'season','')), 20), btrim(coalesce(p->>'title','')), btrim(coalesce(p->>'short','')), v_g,
            (p->>'starts')::date, (p->>'ends')::date, left(coalesce(p->>'memo',''), 1000),
            coalesce((p->>'open')::boolean, false), coalesce((p->>'ext')::boolean, true), coalesce((p->>'ord')::int, 0), v_by)
    returning * into c;
  else
    update public.sc_courses set
      season = coalesce(left(btrim(p->>'season'), 20), season),
      title = coalesce(btrim(p->>'title'), title), short = coalesce(btrim(p->>'short'), short),
      grades = case when p ? 'grades' then v_g else grades end,
      starts = coalesce((p->>'starts')::date, starts), ends = coalesce((p->>'ends')::date, ends),
      memo = coalesce(left(p->>'memo', 1000), memo),
      open = coalesce((p->>'open')::boolean, open), ext = coalesce((p->>'ext')::boolean, ext),
      ord = coalesce((p->>'ord')::int, ord), updated_by_name = v_by, updated_at = now()
     where id = v_id returning * into c;
    if c.id is null then raise exception 'not_found'; end if;
    for k in select id from public.sc_classes where course_id = c.id loop perform public.sc_tt_sync_(k.id, v_by); end loop;
  end if;
  return to_jsonb(c);
end $$;

create or replace function public.sc_note_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.sc_notes;
begin
  if auth.uid() is null then raise exception 'not_teacher'; end if;
  insert into public.sc_notes (season, grade, body, updated_by_name)
  values (left(btrim(coalesce(p->>'season','')), 20), left(btrim(coalesce(p->>'grade','')), 4), left(coalesce(p->>'body',''), 5000), public.sc_me_name_())
  on conflict (season, grade) do update set body = excluded.body, updated_by_name = excluded.updated_by_name, updated_at = now()
  returning * into n;
  return to_jsonb(n);
end $$;

-- 보이는 특강들의 안내 글(시즌이 같고, 학년이 그 특강 대상 학년이거나 '' 인 것)
create or replace function public.sc_notes_for_(v_ids bigint[], v_grade text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('season', n.season, 'grade', n.grade, 'body', n.body) order by n.season, n.grade), '[]'::jsonb)
    from public.sc_notes n
   where btrim(n.body) <> ''
     and exists (select 1 from public.sc_courses c where c.id = any(v_ids) and c.season = n.season
                  and (n.grade = '' or n.grade = any(c.grades)) and (coalesce(v_grade,'') = '' or n.grade = '' or n.grade = v_grade))
$$;

create or replace function public.sc_course_del(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint := (p->>'id')::bigint; k record;
begin
  if auth.uid() is null then raise exception 'not_teacher'; end if;
  if exists (select 1 from public.sc_signups where course_id = v_id) then raise exception 'has_signups'; end if;
  for k in select id from public.sc_classes where course_id = v_id loop perform public.sc_class_del(jsonb_build_object('id', k.id)); end loop;
  delete from public.sc_courses where id = v_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.sc_class_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id bigint := nullif(p->>'id','')::bigint; v_by text := public.sc_me_name_(); k public.sc_classes; n int;
begin
  if auth.uid() is null then raise exception 'not_teacher'; end if;
  if coalesce(p->>'start','') = '' or coalesce(p->>'end','') = '' then raise exception 'bad_time'; end if;
  if v_id is null then
    insert into public.sc_classes (course_id, label, day, start_time, end_time, location, teacher, cap, ord)
    values ((p->>'course_id')::bigint, btrim(coalesce(p->>'label','')), p->>'day', p->>'start', p->>'end',
            btrim(coalesce(p->>'location','')), btrim(coalesce(p->>'teacher','')), coalesce((p->>'cap')::int, 10), coalesce((p->>'ord')::int, 0))
    returning * into k;
  else
    select count(*) into n from public.sc_signups where class_id = v_id;
    if n > coalesce((p->>'cap')::int, 99) then raise exception 'cap_below_count'; end if;
    update public.sc_classes set label = coalesce(btrim(p->>'label'), label), day = coalesce(p->>'day', day),
           start_time = coalesce(p->>'start', start_time), end_time = coalesce(p->>'end', end_time),
           location = coalesce(btrim(p->>'location'), location), teacher = coalesce(btrim(p->>'teacher'), teacher),
           cap = coalesce((p->>'cap')::int, cap), ord = coalesce((p->>'ord')::int, ord)
     where id = v_id returning * into k;
    if k.id is null then raise exception 'not_found'; end if;
  end if;
  perform public.sc_tt_sync_(k.id, v_by);
  select * into k from public.sc_classes where id = k.id;
  return to_jsonb(k);
end $$;

create or replace function public.sc_class_del(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.sc_classes; v_by text := public.sc_me_name_();
begin
  if auth.uid() is null then raise exception 'not_teacher'; end if;
  select * into k from public.sc_classes where id = (p->>'id')::bigint;
  if k.id is null then return jsonb_build_object('ok', true); end if;
  if exists (select 1 from public.sc_signups where class_id = k.id) then raise exception 'has_signups'; end if;
  if k.tt_class_id <> '' then
    -- 선생님이 시간표에서 손으로 넣은 학생이 남아 있으면 반 줄·기간 기록은 그대로 둔다(기간 밖에는 계속 숨음)
    delete from public.tt_classes where book = '정규' and class_id = k.tt_class_id and btrim(roster) = '';
    if found then
      delete from public.tt_log where kind = '적용일변경' and book = '정규' and from_class_id = k.tt_class_id;
    end if;
    insert into public.tt_log (kind, student, from_class_id, from_class, reason, book, author)
    values ('반삭제', '', k.tt_class_id, '', '특강 반 지우기', '정규', left(v_by, 40));
  end if;
  delete from public.sc_classes where id = k.id;
  return jsonb_build_object('ok', true);
end $$;

-- 선생님이 신청을 빼기(명단에서도 뺀다)
create or replace function public.sc_signup_drop(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.sc_signups; k public.sc_classes;
begin
  if auth.uid() is null then raise exception 'not_teacher'; end if;
  select * into s from public.sc_signups where id = (p->>'id')::bigint;
  if s.id is null then return jsonb_build_object('ok', true); end if;
  perform pg_advisory_xact_lock(hashtext('sc:' || s.course_id));
  select * into k from public.sc_classes where id = s.class_id;
  perform public.sc_roster_(k.tt_class_id, s.token, false, public.sc_me_name_());
  delete from public.sc_signups where id = s.id;
  return jsonb_build_object('ok', true);
end $$;

-- 선생님이 재원생을 반에 넣기(정원을 넘겨도 넣는다 — 선생님 판단)
create or replace function public.sc_signup_add(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.sc_classes; me public.students; s public.sc_signups; v_by text := public.sc_me_name_();
begin
  if auth.uid() is null then raise exception 'not_teacher'; end if;
  select * into k from public.sc_classes where id = (p->>'class_id')::bigint;
  if k.id is null then raise exception 'bad_class'; end if;
  select * into me from public.students where id = (p->>'student_id')::bigint;
  if me.id is null then raise exception 'no_student'; end if;
  perform pg_advisory_xact_lock(hashtext('sc:' || k.course_id));
  select * into s from public.sc_signups where course_id = k.course_id and student_id = me.id;
  if s.id is not null then
    if s.class_id = k.id then return to_jsonb(s); end if;
    perform public.sc_roster_((select tt_class_id from public.sc_classes where id = s.class_id), s.token, false, v_by);
    update public.sc_signups set class_id = k.id, by = v_by, updated_at = now() where id = s.id returning * into s;
  else
    insert into public.sc_signups (course_id, class_id, student_id, name, school, grade, phone_parent, phone_student, token, by)
    values (k.course_id, k.id, me.id, me.name, coalesce(me.school,''), coalesce(me.grade,''), coalesce(me.phone_parent1,''),
            coalesce(me.phone_student,''), me.name, v_by) returning * into s;
  end if;
  perform public.sc_roster_(k.tt_class_id, s.token, true, v_by);
  return to_jsonb(s);
end $$;

-- ── 학생 함수 ──────────────────────────────────────────────
create or replace function public.sc_classes_json_(v_course bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'label', k.label, 'day', k.day, 'start', k.start_time, 'end', k.end_time,
           'location', k.location, 'teacher', k.teacher, 'cap', k.cap,
           'cnt', (select count(*) from public.sc_signups s where s.class_id = k.id))
           order by k.ord, k.id), '[]'::jsonb)
    from public.sc_classes k where k.course_id = v_course
$$;

create or replace function public.sc_mine(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.students; v_g text;
begin
  me := public.review_me_(p);
  if me.id is null then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  v_g := public.sc_grade_(me.grade);
  return jsonb_build_object('ok', true, 'grade', v_g,
    'notes', public.sc_notes_for_(array(select c.id from public.sc_courses c where c.open and c.ends >= (now() at time zone 'Asia/Seoul')::date - 7
                                          and (cardinality(c.grades) = 0 or v_g = any(c.grades))), v_g),
    'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'season', c.season, 'title', c.title, 'memo', c.memo,
             'starts', c.starts, 'ends', c.ends, 'open', c.open,
             'mine', (select s.class_id from public.sc_signups s where s.course_id = c.id and s.student_id = me.id),
             'classes', public.sc_classes_json_(c.id)) order by c.ord, c.starts, c.id)
      from public.sc_courses c
     where c.ends >= (now() at time zone 'Asia/Seoul')::date - 7
       and ((c.open and (cardinality(c.grades) = 0 or v_g = any(c.grades)))
            or exists (select 1 from public.sc_signups s where s.course_id = c.id and s.student_id = me.id))), '[]'::jsonb));
end $$;

create or replace function public.sc_pick(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.students; c public.sc_courses; k public.sc_classes; s public.sc_signups;
        v_course bigint := (p->>'course_id')::bigint; v_cls bigint := nullif(p->>'class_id','')::bigint; n int;
begin
  me := public.review_me_(p);
  if me.id is null then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  if btrim(coalesce(me.enrolled,'')) ~* '^(퇴원|n|no|off|x|중단|비재원|졸업)$' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  perform pg_advisory_xact_lock(hashtext('sc:' || v_course));
  select * into c from public.sc_courses where id = v_course;
  if c.id is null or not c.open then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if cardinality(c.grades) > 0 and not (public.sc_grade_(me.grade) = any(c.grades)) then
    return jsonb_build_object('ok', false, 'error', 'not_target');
  end if;
  select * into s from public.sc_signups where course_id = c.id and student_id = me.id;
  if v_cls is null then
    if s.id is not null then
      perform public.sc_roster_((select tt_class_id from public.sc_classes where id = s.class_id), s.token, false, '특강 신청 · 학생');
      delete from public.sc_signups where id = s.id;
    end if;
    return public.sc_mine(p);
  end if;
  select * into k from public.sc_classes where id = v_cls and course_id = c.id;
  if k.id is null then return jsonb_build_object('ok', false, 'error', 'bad_class'); end if;
  if s.id is not null and s.class_id = k.id then return public.sc_mine(p); end if;
  select count(*) into n from public.sc_signups where class_id = k.id;
  if n >= k.cap then return jsonb_build_object('ok', false, 'error', 'full'); end if;
  if s.id is not null then
    perform public.sc_roster_((select tt_class_id from public.sc_classes where id = s.class_id), s.token, false, '특강 신청 · 학생');
    update public.sc_signups set class_id = k.id, by = '학생', updated_at = now() where id = s.id returning * into s;
  else
    insert into public.sc_signups (course_id, class_id, student_id, name, school, grade, phone_parent, phone_student, token, by)
    values (c.id, k.id, me.id, me.name, coalesce(me.school,''), coalesce(me.grade,''), coalesce(me.phone_parent1,''),
            coalesce(me.phone_student,''), me.name, '학생') returning * into s;
  end if;
  perform public.sc_roster_(k.tt_class_id, s.token, true, '특강 신청 · 학생');
  return public.sc_mine(p);
end $$;

-- ── 외부 학생 공개 신청 ─────────────────────────────────────
create or replace function public.sc_public(p jsonb default '{}'::jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true,
    'notes', public.sc_notes_for_(array(select x.id from public.sc_courses x where x.open and x.ext), ''),
    'items', coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'season', c.season, 'title', c.title,
           'memo', c.memo, 'grades', to_jsonb(c.grades), 'starts', c.starts, 'ends', c.ends, 'classes', public.sc_classes_json_(c.id))
           order by c.ord, c.starts, c.id), '[]'::jsonb))
    from public.sc_courses c where c.open and c.ext
$$;

create or replace function public.sc_apply(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(btrim(coalesce(p->>'name','')), 20);
  v_school text := left(btrim(coalesce(p->>'school','')), 30);
  v_grade text := left(btrim(coalesce(p->>'grade','')), 10);
  v_pp text := regexp_replace(coalesce(p->>'phone_parent',''), '[^0-9]', '', 'g');
  v_ps text := regexp_replace(coalesce(p->>'phone_student',''), '[^0-9]', '', 'g');
  v_today date := (now() at time zone 'Asia/Seoul')::date; v_y int := extract(year from v_today)::int; v_d1 date; v_mon date; v_year int;
  c public.sc_courses; k public.sc_classes; s public.sc_signups; v_tok text; v_fmt text; n int; i int := 1; x jsonb; v_out jsonb := '[]'::jsonb;
  v_w bigint; v_line text := '';
begin
  if coalesce(p->>'website','') <> '' then return jsonb_build_object('ok', true, 'items', '[]'::jsonb); end if;
  if v_name !~ '^[가-힣A-Za-z ]{2,20}$' then return jsonb_build_object('ok', false, 'error', 'no_name'); end if;
  if v_pp !~ '^01[0-9]{8,9}$' then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  if v_ps <> '' and v_ps !~ '^01[0-9]{8,9}$' then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  if jsonb_typeof(p->'picks') <> 'array' or jsonb_array_length(p->'picks') = 0 then return jsonb_build_object('ok', false, 'error', 'no_pick'); end if;
  v_fmt := regexp_replace(v_pp, '^(01[0-9])([0-9]{3,4})([0-9]{4})$', '\1-\2-\3');
  perform pg_advisory_xact_lock(hashtext('sc_apply:' || v_pp));
  if (select count(*) from public.sc_signups where ext and phone_parent = v_fmt and created_at > now() - interval '1 day') >= 8
     or (select count(*) from public.sc_signups where ext and created_at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  for x in select * from jsonb_array_elements(p->'picks') loop
    select * into k from public.sc_classes where id = (x->>'class_id')::bigint;
    if k.id is null then return jsonb_build_object('ok', false, 'error', 'bad_class'); end if;
    perform pg_advisory_xact_lock(hashtext('sc:' || k.course_id));
    select * into c from public.sc_courses where id = k.course_id;
    if not c.open or not c.ext then return jsonb_build_object('ok', false, 'error', 'closed', 'course', c.title); end if;
    select * into s from public.sc_signups where course_id = c.id and ext and name = v_name and phone_parent = v_fmt;
    if s.id is not null and s.class_id = k.id then
      v_out := v_out || jsonb_build_object('course', c.title, 'class', k.label, 'already', true); continue;
    end if;
    select count(*) into n from public.sc_signups where class_id = k.id;
    if n >= k.cap then return jsonb_build_object('ok', false, 'error', 'full', 'course', c.title, 'class', k.label); end if;
    if s.id is not null then
      perform public.sc_roster_((select tt_class_id from public.sc_classes where id = s.class_id), s.token, false, '특강 신청 · 외부');
      update public.sc_signups set class_id = k.id, updated_at = now() where id = s.id returning * into s;
    else
      v_tok := v_name || '(체험)';
      while exists (select 1 from public.sc_signups t where t.class_id = k.id and t.token = v_tok)
         or exists (select 1 from public.tt_classes t where t.book = '정규' and t.class_id = k.tt_class_id
                     and v_tok = any(regexp_split_to_array(btrim(t.roster), '\s+'))) loop
        i := i + 1; v_tok := v_name || '(체험' || i || ')';
      end loop;
      insert into public.sc_signups (course_id, class_id, ext, name, school, grade, phone_parent, phone_student, token, by)
      values (c.id, k.id, true, v_name, v_school, v_grade, v_fmt,
              case when v_ps <> '' then regexp_replace(v_ps, '^(01[0-9])([0-9]{3,4})([0-9]{4})$', '\1-\2-\3') else '' end,
              v_tok, '외부 신청') returning * into s;
    end if;
    perform public.sc_roster_(k.tt_class_id, s.token, true, '특강 신청 · 외부');
    v_out := v_out || jsonb_build_object('course', c.title, 'class', k.label, 'when', k.day || ' ' || k.start_time || '~' || k.end_time);
    v_line := concat_ws(', ', nullif(v_line, ''), c.title || ' ' || k.label);
  end loop;
  -- 대기 슈스 예비 명단에도 한 줄(같은 이름·번호가 이미 있으면 메모만 덧붙임)
  if v_line <> '' then
    v_d1 := make_date(v_y, 12, 1);
    v_mon := v_d1 + ((8 - extract(isodow from v_d1)::int) % 7) + 7;
    v_year := case when v_today >= v_mon then v_y + 1 else v_y end;
    select w.id into v_w from public.student_waitlist w
     where w.kind = '예비' and w.name = v_name and regexp_replace(w.phone_parent, '[^0-9]', '', 'g') = v_pp order by w.id desc limit 1;
    if v_w is null then
      insert into public.student_waitlist (kind, name, year, grade, school, phone_parent, memo, author_name, updated_by_name, cs_stage, cs_via, cs_note, cs_log)
      values ('예비', v_name, v_year, case when v_grade ~ '^(초[1-6]|중[1-3]|고[1-3])$' then v_grade else '' end, v_school, v_fmt,
              left('특강 신청: ' || v_line, 300), '특강 신청', '특강 신청', '문의', '기타', left('특강 신청: ' || v_line, 2000),
              jsonb_build_array(jsonb_build_object('at', to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'), 'by', '특강 신청', 'what', '특강 신청: ' || v_line)));
    else
      update public.student_waitlist set memo = left(concat_ws(' · ', nullif(memo, ''), '특강 신청: ' || v_line), 300), updated_at = now()
       where id = v_w;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'items', v_out);
end $$;

revoke all on function public.sc_grade_(text) from public;
grant execute on function public.sc_grade_(text) to anon, authenticated;
revoke all on function public.sc_me_name_() from public, anon;
revoke all on function public.sc_roster_(text, text, boolean, text) from public, anon, authenticated;
revoke all on function public.sc_tt_sync_(bigint, text) from public, anon, authenticated;
revoke all on function public.sc_classes_json_(bigint) from public, anon, authenticated;
revoke all on function public.sc_notes_for_(bigint[], text) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['sc_note_save','sc_course_save','sc_course_del','sc_class_save','sc_class_del','sc_signup_drop','sc_signup_add'] loop
    execute format('revoke all on function public.%I(jsonb) from public, anon', f);
    execute format('grant execute on function public.%I(jsonb) to authenticated', f);
  end loop;
  foreach f in array array['sc_mine','sc_pick','sc_apply'] loop
    execute format('revoke all on function public.%I(jsonb) from public', f);
    execute format('grant execute on function public.%I(jsonb) to anon, authenticated', f);
  end loop;
end $$;
revoke all on function public.sc_public(jsonb) from public;
grant execute on function public.sc_public(jsonb) to anon, authenticated;

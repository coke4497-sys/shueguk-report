-- ============================================================
-- 118 — 영상보충 과제 필기 · 학생 페이지 질문 (2026-12-17 원장님)
--   "영상보충을 참여하는 학생이 숙제 필기를 올리는 메뉴와 개인 페이지에 질문과 댓글을 남길 수 있는 기능.
--    다른 친구에게는 보이면 안됩니다." → 결정: ① 영상보충 완료 = 75% 시청 + 필기 제출 + 선생님 확인
--    ② 질문은 영상을 올린 선생님께 ③ 두 기능을 함께.
--
-- ■ 복습 영상(031·032) 넓히기
--   · review_videos.created_by — 영상을 올린 선생님(허브 개인 로그인, 기본값 auth.uid()).
--     열을 처음 만들 때 audit_log(090)의 '누가 넣었나'로 지난 영상을 채운다(그 전 영상은 빈 값 → 원장님께).
--   · review_videos.note_req — 필기 제출·확인까지 해야 완료인지. 열을 처음 만들 때 지난 영상은 false(예전 규칙 그대로),
--     그 뒤 새 영상은 true.
--   · review_watch.note_checked_at·note_checked_by·note_comment — 선생님 확인(허브 review.html 이 교사 계정으로 직접 적는다).
--   · review_notes — 학생이 올린 필기 사진(data URL, 1장 1.5M자까지, 영상마다 5장). 교사만 표를 읽는다.
--   · review_list·review_open — 'done' = 75% 시청 and (note_req 아님 or 선생님 확인). 'watched'(75%)·'note_req'·
--     'notes'(장 수)·'checked'·'comment' 를 더한다. completed_at 은 그대로 '75% 넘은 때'.
--   · review_note_list / review_note_put / review_note_del — 학생 함수(접근코드, 배정된 영상만, 확인 뒤에는 못 고침).
--     처음 올릴 때 영상 올린 선생님 슈톡 업무 카드에 '영상보충 필기' 할 일(hw_ref 'rn:영상:접근코드'),
--     선생님이 확인하면(note_checked_at) 트리거가 그 할 일을 완료로.
--
-- ■ 학생 페이지 질문 — student_qa
--   학생 한 명마다 1:1 대화. 학생 글은 sqa_post(접근코드)로만, 선생님 답장은 교사 계정이 표에 직접 넣는다.
--   받는 선생님 = 질문에 붙은 영상을 올린 선생님 → 없으면 그 학생에게 가장 최근 배정된 영상의 선생님 → 원장님.
--   학생 글 → 슈톡 '영상보충 질문' 할 일(hw_ref 'sq:접근코드', 학생마다 하나), 선생님 답장 → 완료(072 와 같은 짜임).
--   sqa_list 는 그 학생 글만 돌려주고 선생님 답장을 읽음 처리한다.
--
-- 다른 학생에게 보이지 않게: 표는 모두 교사(authenticated)만, 공개 키(anon)는 함수만 — 함수가 접근코드로 학생을 찾고
-- 그 학생 줄만 돌려준다(031 review_me_). 사진은 표 안 data URL 이라 주소가 따로 없다.
-- 다시 돌려도 안전하다.
-- ============================================================

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'review_videos' and column_name = 'note_req') then
    alter table public.review_videos add column note_req boolean not null default true;
    update public.review_videos set note_req = false;   -- 지난 영상은 예전 규칙(75% 시청이면 완료)
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'review_videos' and column_name = 'created_by') then
    alter table public.review_videos add column created_by uuid default auth.uid();
    update public.review_videos v set created_by = (
      select t.user_id from public.audit_log a join public.teacher_accounts t on btrim(t.display_name) = btrim(a.who)
       where a.tbl = 'review_videos' and a.op = 'I' and a.pk = v.id::text order by a.at limit 1);
  end if;
end $$;

alter table public.review_watch add column if not exists note_checked_at timestamptz;
alter table public.review_watch add column if not exists note_checked_by text not null default '';
alter table public.review_watch add column if not exists note_comment text not null default '';

create table if not exists public.review_notes (
  id         bigint generated always as identity primary key,
  video_id   bigint not null references public.review_videos(id) on delete cascade,
  code       text not null,
  data       text not null check (char_length(data) <= 1500000 and data like 'data:image/%'),
  w          int not null default 0,
  h          int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists review_notes_vc_idx on public.review_notes (video_id, code);

create table if not exists public.student_qa (
  id          bigint generated always as identity primary key,
  code        text not null,                       -- students.code(접근코드)
  student_id  text not null default '',
  name        text not null default '',
  school      text not null default '',
  grade       text not null default '',
  who         text not null check (who in ('학생', '선생님')),
  author      uuid default auth.uid(),             -- 선생님 답장이면 그 계정
  author_name text not null default '',
  body        text not null default '' check (char_length(body) <= 2000),
  photo       text check (photo is null or (char_length(photo) <= 1500000 and photo like 'data:image/%')),
  video_id    bigint references public.review_videos(id) on delete set null,
  video_title text not null default '',
  at_sec      int,                                 -- 영상 몇 초쯤의 질문인지
  topic       text not null default '',
  read_at     timestamptz,                         -- 선생님 답장을 학생이 읽은 때 / 학생 글을 선생님이 읽은 때
  edited_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists student_qa_code_idx on public.student_qa (code, id);

do $$
declare t text;
begin
  foreach t in array array['review_notes', 'student_qa'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists teacher_all on public.%I', t);
    execute format('create policy teacher_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all privileges on public.%I from anon', t);
    execute format('revoke references, trigger, truncate on public.%I from authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
do $$ begin perform private.audit_attach('review_notes'); perform private.audit_attach('student_qa');
exception when others then null; end $$;

-- 영상·학생의 담당 선생님(받는 사람) — 영상 올린 선생님(활성) → 원장님들
create or replace function public.review_owner_(p_vid bigint)
returns table (user_id uuid, display_name text) language sql stable security definer set search_path = public as $$
  with o as (
    select t.user_id, t.display_name from review_videos v join teacher_accounts t on t.user_id = v.created_by and t.active
     where v.id = p_vid)
  select * from o
  union all
  select t.user_id, t.display_name from teacher_accounts t where t.active and t.role = 'admin' and not exists (select 1 from o);
$$;

-- 슈톡 할 일 하나 올리기(같은 hw_ref 의 대기 할 일이 있으면 글만 고쳐 다시 알림) — 072 와 같은 짜임
create or replace function public.review_task_(p_ref text, p_kind text, p_txt text, p_vid bigint)
returns void language plpgsql security definer set search_path = public as $$
declare who record;
begin
  for who in select * from review_owner_(p_vid) loop
    update msg_tasks set text = p_txt, hand_push = who.user_id, hand_by = who.user_id, seen_at = null, updated_at = now()
     where hw_ref = p_ref and status = '대기' and assignee = who.user_id;
    if not found then
      insert into msg_tasks (message_id, assignee, assignee_name, requester, requester_name, text, hand_push, hand_by, hw_ref)
      values (null, who.user_id, who.display_name, who.user_id, p_kind, left(p_txt, 300), who.user_id, who.user_id, p_ref);
    end if;
  end loop;
end $$;

create or replace function public.review_done_(v public.review_videos, w public.review_watch)
returns boolean language sql immutable as $$
  select w.completed_at is not null and (not coalesce(v.note_req, false) or w.note_checked_at is not null);
$$;

-- 032 본문 + 필기
create or replace function public.review_list(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students%rowtype;
begin
  me := public.review_me_(p);
  if me.id is null or btrim(coalesce(me.code,'')) = '' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  return jsonb_build_object('ok', true, 'done_pct', public.review_done_pct(), 'items', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', v.id, 'yt', v.yt_id, 'title', v.title, 'memo', v.memo, 'duration', v.duration,
             'at', v.created_at, 'cls', t.class_name,
             'pct', coalesce(w.pct, 0), 'sec', coalesce(w.total_sec, 0), 'pos', coalesce(w.last_pos, 0),
             'done', review_done_(v, w), 'watched', w.completed_at is not null, 'note_req', v.note_req,
             'notes', (select count(*) from public.review_notes n where n.video_id = v.id and n.code = t.code),
             'checked', w.note_checked_at is not null,
             'nfiles', (select count(*) from public.review_files f where f.video_id = v.id)) order by v.created_at desc, v.id desc), '[]'::jsonb)
      from public.review_targets t
      join public.review_videos v on v.id = t.video_id and v.active
      left join public.review_watch w on w.video_id = v.id and w.code = t.code
     where t.code = me.code));
end $$;

create or replace function public.review_open(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students%rowtype;
        v public.review_videos%rowtype;
        w public.review_watch%rowtype;
        v_vid bigint := nullif(btrim(coalesce(p->>'video','')), '')::bigint;
begin
  me := public.review_me_(p);
  if me.id is null or btrim(coalesce(me.code,'')) = '' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  select * into v from public.review_videos where id = v_vid and active;
  if v.id is null or not exists (select 1 from public.review_targets where video_id = v.id and code = me.code) then
    return jsonb_build_object('ok', false, 'error', 'not_assigned');
  end if;
  select * into w from public.review_watch where video_id = v.id and code = me.code;
  return jsonb_build_object('ok', true, 'done_pct', public.review_done_pct(),
    'id', v.id, 'yt', v.yt_id, 'title', v.title, 'memo', v.memo, 'duration', v.duration,
    'bits', coalesce(w.bits, ''), 'pct', coalesce(w.pct, 0), 'sec', coalesce(w.total_sec, 0),
    'pos', coalesce(w.last_pos, 0), 'done', review_done_(v, w), 'watched', w.completed_at is not null,
    'note_req', v.note_req, 'checked', w.note_checked_at is not null,
    'checked_by', coalesce(w.note_checked_by, ''), 'comment', coalesce(w.note_comment, ''),
    'teacher', coalesce((select display_name from review_owner_(v.id) limit 1), ''),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size) order by f.id), '[]'::jsonb)
                from public.review_files f where f.video_id = v.id));
end $$;

-- 학생: 이 영상의 내 필기 사진
create or replace function public.review_note_list(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students%rowtype; w public.review_watch%rowtype;
        v_vid bigint := nullif(btrim(coalesce(p->>'video','')), '')::bigint;
begin
  me := public.review_me_(p);
  if me.id is null or btrim(coalesce(me.code,'')) = '' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  if not exists (select 1 from review_targets t join review_videos v on v.id = t.video_id and v.active where t.video_id = v_vid and t.code = me.code) then
    return jsonb_build_object('ok', false, 'error', 'not_assigned');
  end if;
  select * into w from review_watch where video_id = v_vid and code = me.code;
  return jsonb_build_object('ok', true, 'checked', w.note_checked_at is not null,
    'checked_by', coalesce(w.note_checked_by, ''), 'comment', coalesce(w.note_comment, ''),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'data', n.data, 'w', n.w, 'h', n.h, 'at', n.created_at) order by n.id), '[]'::jsonb)
                 from review_notes n where n.video_id = v_vid and n.code = me.code));
end $$;

create or replace function public.review_note_put(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students%rowtype; v public.review_videos%rowtype; w public.review_watch%rowtype;
        v_vid bigint := nullif(btrim(coalesce(p->>'video','')), '')::bigint;
        v_data text := coalesce(p->>'data', ''); n int; v_id bigint; v_first boolean; v_push bigint[];
begin
  me := public.review_me_(p);
  if me.id is null or btrim(coalesce(me.code,'')) = '' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  select * into v from review_videos where id = v_vid and active;
  if v.id is null or not exists (select 1 from review_targets where video_id = v.id and code = me.code) then
    return jsonb_build_object('ok', false, 'error', 'not_assigned');
  end if;
  if v_data not like 'data:image/%' or char_length(v_data) > 1500000 then return jsonb_build_object('ok', false, 'error', 'bad_photo'); end if;
  insert into review_watch (video_id, code, student_id, name, school, grade)
  values (v.id, me.code, coalesce(me.student_id,''), coalesce(me.name,''), coalesce(me.school,''), coalesce(me.grade,''))
  on conflict (video_id, code) do nothing;
  select * into w from review_watch where video_id = v.id and code = me.code for update;
  if w.note_checked_at is not null then return jsonb_build_object('ok', false, 'error', 'checked'); end if;
  select count(*) into n from review_notes where video_id = v.id and code = me.code;
  if n >= 5 then return jsonb_build_object('ok', false, 'error', 'many'); end if;
  v_first := n = 0;
  insert into review_notes (video_id, code, data, w, h)
  values (v.id, me.code, v_data, greatest(0, coalesce((p->>'w')::int, 0)), greatest(0, coalesce((p->>'h')::int, 0)))
  returning id into v_id;
  if v_first then
    perform review_task_('rn:' || v.id || ':' || me.code, '영상보충 필기',
      '[영상보충 필기] ' || coalesce(me.name,'') || '(' || btrim(coalesce(me.school,'') || ' ' || coalesce(me.grade,'')) || ') · '
        || left(coalesce(v.title,''), 60) || ' 필기를 올렸습니다. 확인해 주세요.'
        || chr(10) || 'https://coke4497-sys.github.io/shueguk-hub/review.html#v' || v.id, v.id);
  end if;
  select coalesce(array_agg(t.id), '{}') into v_push from msg_tasks t where t.hw_ref = 'rn:' || v.id || ':' || me.code and t.hand_push is not null;
  return jsonb_build_object('ok', true, 'id', v_id, 'push', to_jsonb(v_push));
end $$;

create or replace function public.review_note_del(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students%rowtype; w public.review_watch%rowtype;
        v_vid bigint := nullif(btrim(coalesce(p->>'video','')), '')::bigint;
        v_id bigint := nullif(btrim(coalesce(p->>'id','')), '')::bigint;
begin
  me := public.review_me_(p);
  if me.id is null or btrim(coalesce(me.code,'')) = '' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  select * into w from review_watch where video_id = v_vid and code = me.code;
  if w.note_checked_at is not null then return jsonb_build_object('ok', false, 'error', 'checked'); end if;
  delete from review_notes where id = v_id and video_id = v_vid and code = me.code;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- 선생님이 필기를 확인하면 그 할 일을 완료로(확인을 풀면 그대로 둔다)
create or replace function public.review_watch_check_task_()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.note_checked_at is not null and old.note_checked_at is null then
    update msg_tasks set status = '완료', done_by_name = left(coalesce(nullif(new.note_checked_by,''), '선생님'), 40), done_at = now(),
                         hand_push = null, updated_at = now()
     where hw_ref = 'rn:' || new.video_id || ':' || new.code and status = '대기';
  end if;
  return new;
end $$;
drop trigger if exists review_watch_check_task on public.review_watch;
create trigger review_watch_check_task after update of note_checked_at on public.review_watch
  for each row execute function public.review_watch_check_task_();

-- ── 학생 페이지 질문 ──
create or replace function public.sqa_rows_(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'who', q.who, 'name', case when q.who = '선생님' then q.author_name else '' end,
           'body', q.body, 'photo', q.photo, 'video', q.video_id, 'video_title', q.video_title, 'at_sec', q.at_sec,
           'topic', q.topic, 'at', q.created_at, 'edited', q.edited_at, 'read', q.read_at) order by q.id), '[]'::jsonb)
    from (select * from student_qa where code = p_code order by id desc limit 200) q;
$$;

create or replace function public.sqa_list(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students%rowtype; r jsonb;
begin
  me := public.review_me_(p);
  if me.id is null or btrim(coalesce(me.code,'')) = '' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  r := sqa_rows_(me.code);
  if coalesce((p->>'read')::boolean, false) then
    update student_qa set read_at = now() where code = me.code and who = '선생님' and read_at is null;
  end if;
  return jsonb_build_object('ok', true, 'msgs', r);
end $$;

-- 학생 글: {topic, text, photo?, video?, at?}
create or replace function public.sqa_post(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.students%rowtype; v public.review_videos%rowtype;
        v_txt text := btrim(coalesce(p->>'text',''));
        v_photo text := nullif(coalesce(p->>'photo',''), '');
        v_vid bigint := nullif(btrim(coalesce(p->>'video','')), '')::bigint;
        v_at int := nullif(btrim(coalesce(p->>'at','')), '')::int;
        v_topic text := left(btrim(coalesce(p->>'topic','')), 20);
        v_owner bigint; n int; v_id bigint; v_push bigint[]; v_head text;
begin
  me := public.review_me_(p);
  if me.id is null or btrim(coalesce(me.code,'')) = '' then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  if v_txt = '' and v_photo is null then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  if char_length(v_txt) > 1000 then return jsonb_build_object('ok', false, 'error', 'long'); end if;
  if v_photo is not null and (v_photo not like 'data:image/%' or char_length(v_photo) > 1500000) then
    return jsonb_build_object('ok', false, 'error', 'bad_photo');
  end if;
  select count(*) into n from student_qa where code = me.code and who = '학생' and created_at > now() - interval '1 day';
  if n >= 30 then return jsonb_build_object('ok', false, 'error', 'many'); end if;
  if v_vid is not null then
    select vv.* into v from review_videos vv join review_targets t on t.video_id = vv.id and t.code = me.code where vv.id = v_vid;
    if v.id is null then v_vid := null; v_at := null; end if;
  end if;
  -- 받는 선생님: 붙은 영상 → 이 학생에게 가장 최근 배정된(보이는) 영상
  v_owner := coalesce(v.id, (select t.video_id from review_targets t join review_videos vv on vv.id = t.video_id and vv.active
                              where t.code = me.code order by vv.created_at desc, vv.id desc limit 1));
  insert into student_qa (code, student_id, name, school, grade, who, author, body, photo, video_id, video_title, at_sec, topic)
  values (me.code, coalesce(me.student_id,''), coalesce(me.name,''), coalesce(me.school,''), coalesce(me.grade,''), '학생', null,
          v_txt, v_photo, v.id, coalesce(v.title,''), v_at, v_topic)
  returning id into v_id;
  v_head := '[영상보충 질문] ' || coalesce(me.name,'') || '(' || btrim(coalesce(me.school,'') || ' ' || coalesce(me.grade,'')) || ')'
            || case when v.id is not null then ' · ' || left(v.title, 50)
                    || case when v_at is not null then ' ' || (v_at / 60) || ':' || lpad((v_at % 60)::text, 2, '0') || '쯤' else '' end
                    else '' end;
  perform review_task_('sq:' || me.code, '영상보충 질문',
    v_head || chr(10) || left(regexp_replace(coalesce(nullif(v_txt, ''), '(사진)'), '\s+', ' ', 'g'), 120)
      || chr(10) || 'https://coke4497-sys.github.io/shueguk-hub/student_qa.html?c=' || me.code, v_owner);
  select coalesce(array_agg(t.id), '{}') into v_push from msg_tasks t where t.hw_ref = 'sq:' || me.code and t.hand_push is not null;
  return jsonb_build_object('ok', true, 'id', v_id, 'msgs', sqa_rows_(me.code), 'push', to_jsonb(v_push));
end $$;

-- 선생님 답장(표에 직접) → 그 학생 질문 할 일 완료
create or replace function public.student_qa_task_()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.who = '선생님' then
    update msg_tasks set status = '완료', done_by_name = left(coalesce(nullif(new.author_name,''), '선생님'), 40), done_at = now(),
                         hand_push = null, updated_at = now()
     where hw_ref = 'sq:' || new.code and status = '대기';
    update student_qa set read_at = now() where code = new.code and who = '학생' and read_at is null;
  end if;
  return new;
end $$;
drop trigger if exists student_qa_task on public.student_qa;
create trigger student_qa_task after insert on public.student_qa for each row execute function public.student_qa_task_();

revoke all on function public.review_owner_(bigint), public.review_task_(text, text, text, bigint),
  public.review_watch_check_task_(), public.sqa_rows_(text), public.student_qa_task_() from public;
revoke all on function public.review_note_list(jsonb), public.review_note_put(jsonb), public.review_note_del(jsonb),
  public.sqa_list(jsonb), public.sqa_post(jsonb) from public;
grant execute on function public.review_note_list(jsonb), public.review_note_put(jsonb), public.review_note_del(jsonb),
  public.sqa_list(jsonb), public.sqa_post(jsonb) to anon, authenticated;
grant execute on function public.review_done_(public.review_videos, public.review_watch) to anon, authenticated;

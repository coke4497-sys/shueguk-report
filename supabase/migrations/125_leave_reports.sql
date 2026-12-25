-- 125: 퇴원보고서 (2026-12-25 원장님 "퇴원보고서 알림톡을 만들어주세요" →
--      "이 학생의 최근 3개월 진도 상황, 학생이 잘한 것, 학생이 보완해야 할 것, 인사"
--      → 같은 날 "3달 진도 분량이 많으니 최근 진도 상황으로 바꾸고 4주간의 내역" · "퇴원 후 학생 페이지를 1달 유지, 거기에서 상세 진도 확인 안내")
-- 선생님이 leave_report.html 에서 쓰고, 학부모님은 알림톡 버튼(leave.html?k=열쇠)으로 연다.
-- 보고서는 보고서마다 따로 만든 무작위 열쇠로 연다(학생 페이지가 1달 뒤 닫혀도 보고서는 열린다).
-- 공개 키로는 published_at 이 있는 보고서 한 장만, 함수로만 읽는다(연락처·학생ID 는 내보내지 않고, 접근코드는
-- 학생 페이지가 열려 있는 1달 동안만 상세 진도 링크로 준다).
-- ① 퇴원한 날 — 퇴원 처리하는 순간 트리거가 적고, 재원으로 되돌리면 비운다
alter table public.students add column if not exists left_on date;
create or replace function public.leave_until_(d date) returns date language sql immutable as $$ select (d + interval '1 month')::date $$;
create or replace function private.students_left_on() returns trigger language plpgsql set search_path to 'public' as $$
declare re text := '^(퇴원|n|no|off|x|중단|비재원)$';
begin
  if btrim(coalesce(new.enrolled, '')) !~* re then new.left_on := null;
  elsif tg_op = 'INSERT' or btrim(coalesce(old.enrolled, '')) !~* re then new.left_on := (now() at time zone 'Asia/Seoul')::date;
  end if;
  return new;
end $$;
drop trigger if exists students_left_on on public.students;
create trigger students_left_on before insert or update of enrolled on public.students for each row execute function private.students_left_on();
-- 이미 퇴원한 학생은 누가 기록(090)에서 마지막으로 퇴원 처리한 날을 찾아 채운다(기록 전 퇴원생은 빈 값 = 닫힌 그대로)
do $$ begin
  if to_regclass('public.audit_log') is not null then
    update public.students s set left_on = a.d
      from (select pk, max((at at time zone 'Asia/Seoul')::date) d from public.audit_log
             where tbl = 'students' and op = 'U' and new->>'enrolled' = '퇴원' and coalesce(old->>'enrolled', '') <> '퇴원' group by pk) a
     where a.pk = s.id::text and s.enrolled = '퇴원' and s.left_on is null;
  end if;
end $$;

-- ② 퇴원보고서
create table if not exists public.leave_reports (
  id           bigint generated always as identity primary key,
  student_id   bigint not null unique references public.students(id) on delete cascade,
  token        text not null unique default replace(gen_random_uuid()::text, '-', ''),
  name         text not null check (char_length(name) between 1 and 40),
  school       text not null default '',
  grade        text not null default '',
  teacher      text not null default '' check (char_length(teacher) <= 40),
  from_ymd     date,
  to_ymd       date,
  progress     jsonb not null default '[]'::jsonb check (jsonb_typeof(progress) = 'array'),   -- [{m:'2026-10', lines:['10/14 …']}]
  good         text not null default '' check (char_length(good) <= 3000),
  improve      text not null default '' check (char_length(improve) <= 3000),
  greet        text not null default '' check (char_length(greet) <= 3000),
  published_at timestamptz,                                   -- 비어 있으면 링크로 열리지 않는다
  sent         jsonb not null default '[]'::jsonb,            -- [{at, by, who:[…]}]
  updated_by_name text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.leave_reports enable row level security;
revoke all on public.leave_reports from anon, authenticated;
grant select, insert, update, delete on public.leave_reports to authenticated;
drop policy if exists leave_reports_teacher on public.leave_reports;
create policy leave_reports_teacher on public.leave_reports for all to authenticated using (true) with check (true);

create or replace function public.leave_report_get(p jsonb)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce((
    select jsonb_build_object('ok', true, 'name', r.name, 'school', r.school, 'grade', r.grade, 'teacher', r.teacher,
             'from', r.from_ymd, 'to', r.to_ymd, 'progress', r.progress, 'good', r.good, 'improve', r.improve,
             'greet', r.greet, 'date', (r.published_at at time zone 'Asia/Seoul')::date)
           || case when leave_until_(s.left_on) >= (now() at time zone 'Asia/Seoul')::date
                   then jsonb_build_object('page', s.code, 'until', leave_until_(s.left_on)) else '{}'::jsonb end
      from leave_reports r join students s on s.id = r.student_id
     where char_length(coalesce(p->>'k','')) = 32 and r.token = p->>'k' and r.published_at is not null),
    jsonb_build_object('ok', false));
$$;
revoke all on function public.leave_report_get(jsonb) from public;
grant execute on function public.leave_report_get(jsonb) to anon, authenticated, service_role;

do $$ begin
  if exists (select 1 from pg_proc where proname = 'audit_attach') then perform private.audit_attach('leave_reports'); end if;
end $$;

-- ③ 학생 페이지 = 107 본문 + 퇴원 뒤 1달 열어 두기 · left_until. 088·090·091·106·107 을 다시 돌리면 125 도 다시 돌릴 것.
create or replace function public.student_bundle(
  p_key text,
  p_is_id boolean default false,
  p_pw text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me      public.students%rowtype;
  v_key   text := coalesce(p_key, '');
  v_code  text;
  v_sid   text;
  v_name  text;
  v_base  text;
  v_authed boolean;
  v_share int := 0;
  v_dup   int := 0;
  v_nst   text := '';
begin
  if btrim(v_key) = '' then
    return jsonb_build_object('found', false);
  end if;

  if coalesce(p_is_id, false) then
    -- 107: 형제가 같은 학부모님 번호를 쓰면 재학 중인 학생을 먼저(졸업·퇴원 형제의 화면이 열리지 않게)
    select * into me from public.students where student_id = v_key
     order by (btrim(coalesce(enrolled, '')) ~* '^(퇴원|n|no|off|x|중단|비재원|졸업)$'), seq, id limit 1;
  else
    select * into me from public.students where code = v_key order by seq, id limit 1;
  end if;
  if me.id is null then
    return jsonb_build_object('found', false);
  end if;

  -- 088: 퇴원생 페이지는 선생님(허브 개인 로그인 = 활성 teacher_accounts)만 본다.
  -- 학생·학부모님(공개 키)에게는 이름과 퇴원 표시만 돌려준다 — 기록은 지우지 않고 그대로 남아 있다.
  if btrim(coalesce(me.enrolled, '')) ~* '^(퇴원|n|no|off|x|중단|비재원)$'
     and not exists (select 1 from public.teacher_accounts t
                      where t.user_id = auth.uid() and t.active)
     -- 125: 퇴원한 날부터 1달은 학생·학부모님께도 열어 둔다(2026-12-25 원장님) — 날짜를 모르는 옛 퇴원생은 닫힌 그대로
     and coalesce(public.leave_until_(me.left_on) < (now() at time zone 'Asia/Seoul')::date, true) then
    return jsonb_build_object('found', true, 'left', true,
      'me', jsonb_build_object('name', me.name, 'enrolled', me.enrolled));
  end if;

  -- 학생ID로 연 경우 접근코드는 빈값으로 둔다(연결부의 `key = isId ? '' : qsKey` 와 동일)
  v_code   := case when coalesce(p_is_id, false) then '' else v_key end;
  v_sid    := btrim(coalesce(me.student_id, ''));
  v_name   := btrim(coalesce(me.name, ''));
  v_base   := regexp_replace(v_name, '[A-Za-z]$', '');
  v_authed := (coalesce(p_pw, '') <> '' and p_pw = v_sid);
  v_nst    := public.exam_ns_teacher_(v_name);   -- 048: 이름 없는 리포트의 담당 선생님 폴백

  -- 형제 수: 같은 학생ID를 쓰는 학생 수 (연결부와 같이 빈 학생ID도 그대로 센다)
  select count(*) into v_share
    from public.students
   where coalesce(student_id, '') = coalesce(me.student_id, '');

  -- 동명이인 수: 접미사만 다른 이름(baseName 일치) 중 재원생만
  select count(*) into v_dup
    from public.students
   where btrim(coalesce(name, '')) <> ''
     and regexp_replace(btrim(coalesce(name, '')), '[A-Za-z]$', '') = v_base
     and btrim(coalesce(enrolled, '')) !~* '^(퇴원|n|no|off|x|중단|비재원)$';

  return jsonb_build_object(
    'found', true,
    'me', jsonb_build_object(
      'student_id', me.student_id, 'name', me.name, 'school', me.school, 'grade', me.grade,
      'teacher', me.teacher, 'memo', me.memo, 'class_a', me.class_a, 'class_b', me.class_b,
      'ns_teacher', v_nst,   -- 090: 학생 페이지 '담당 선생님' = 내신 진도 반 담당(048 exam_ns_teacher_, 둘 이상이면 '')
      'naeshin_a', me.naeshin_a, 'naeshin_b', me.naeshin_b, 'enrolled', me.enrolled, 'code', me.code,
      'left_until', case when btrim(coalesce(me.enrolled, '')) ~* '^(퇴원|n|no|off|x|중단|비재원)$' then public.leave_until_(me.left_on) end),   -- 125
    'share_count', v_share,
    'name_dup_count', v_dup,

    'notices', (select coalesce(jsonb_agg(jsonb_build_object(
        'seq', seq, 'date', date, 'type', type, 'target', target,
        'title', title, 'body', body, 'hidden', hidden) order by seq, id), '[]'::jsonb)
      from public.notices),

    'notice_reads', (select coalesce(jsonb_agg(jsonb_build_object(
        'student_id', student_id, 'name', name, 'school', school, 'notice_key', notice_key)
        order by at, id), '[]'::jsonb)
      from public.notice_reads
      where (v_sid <> '' and student_id = v_sid) or (v_name <> '' and name = v_name)),

    'assignments', (select coalesce(jsonb_agg(jsonb_build_object(
        'seq', seq, 'date', date, 'tool', tool, 'item', item,
        'type', type, 'target', target, 'due', due, 'memo', memo) order by seq, id), '[]'::jsonb)
      from public.assignments),

    'clinic_requests', (select coalesce(jsonb_agg(jsonb_build_object(
        'ts', ts, 'slot', slot, 'rtype', rtype, 'area', area, 'content', content,
        'qcount', qcount, 'memo', memo, 'student_id', student_id, 'token', token)
        order by id), '[]'::jsonb)
      from public.clinic_requests
      where (v_code <> '' and token = v_code) or (v_sid <> '' and student_id = v_sid)),

    'hwork_submissions', (select coalesce(jsonb_agg(jsonb_build_object(
        'teacher', teacher, 'code', code, 'name', name, 'school', school, 'grade', grade,
        'ts', ts,   -- 091: 제출 시각 — 화면이 2026-11-22 부터 낸 제출을 별에서 뺀다
        'rv', (review_at is not null or (coalesce(total, 0) > 0 and coalesce(got, 0) >= total)))   -- 106: 오답하기까지 끝냄(주간 과제 별)
        order by id), '[]'::jsonb)
      from public.hwork_submissions
      where v_name <> '' and (name = v_name or (v_base <> v_name and name = v_base))),

    'voca_results', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', name, 'round', round, 'grade', grade, 'school', school) order by id), '[]'::jsonb)
      from public.voca_results
      where v_name <> '' and (name = v_name or (v_base <> v_name and name = v_base))),

    'omr_responses', (select coalesce(jsonb_agg(jsonb_build_object(
        'student_id', student_id, 'name', name, 'school', school, 'exam', exam, 'grade', grade)
        order by id), '[]'::jsonb)
      from public.omr_responses
      where v_name <> '' and (name = v_name or (v_base <> v_name and name = v_base))),

    'hwcheck_records', (select coalesce(jsonb_agg(jsonb_build_object(
        'week', week, 'pct', pct, 'scores', scores, 'pub', pub, 'missing', missing,
        'class_id', class_id, 'part', part, 'class_name', class_name)
        order by week, class_id), '[]'::jsonb)
      from public.hwcheck_records
      where v_code <> '' and token = v_code),

    'signup_entries', (select coalesce(jsonb_agg(jsonb_build_object(
        'ts', ts, 'name', name, 'school', school, 'student_id', student_id, 'day', day)
        order by id), '[]'::jsonb)
      from public.signup_entries
      where v_name <> '' and (name = v_name or (v_base <> v_name and name = v_base))),

    'star_bonus', (select coalesce(jsonb_agg(jsonb_build_object(
        'at', at, 'student_id', student_id, 'name', name, 'school', school,
        'stars', stars, 'reason', reason, 'grade', grade, 'giver', giver, 'reason_nice', reason_nice) order by at, id), '[]'::jsonb)
      from public.star_bonus
      where (v_sid <> '' and student_id = v_sid) or (v_name <> '' and name = v_name)),

    'report_config', (select coalesce(jsonb_agg(jsonb_build_object('key', key, 'value', value)), '[]'::jsonb)
      from public.report_config),

    'submissions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'submitted_at', submitted_at, 'exam', exam, 'school', school, 'grade', grade,
        'name', name, 'wrong_count', wrong_count, 'wrong_text', wrong_text, 'vow', vow,
        'teacher_note', case when sent_at is not null then teacher_note else '' end,
        'teacher_name', case when sent_at is not null then coalesce(nullif(btrim(teacher_name), ''), v_nst) else '' end,
        'sent_at', sent_at, 'score', score, 'parent_phone', parent_phone)
        order by id), '[]'::jsonb)
      from public.submissions
      where (v_sid <> '' and parent_phone = v_sid)
         or (v_name <> '' and name = v_name)
         or (v_base <> v_name and v_base <> '' and name = v_base)),

    'exams', (select coalesce(jsonb_agg(jsonb_build_object(
        'report_id', report_id, 'title', title, 'review', review, 'scope', scope)
        order by at, report_id), '[]'::jsonb)
      from public.exams),

    -- 문항은 비밀번호가 맞을 때만 — 예전에는 페이지가 판단해 조회를 건너뛰었다
    'exam_questions', case when v_authed then (select coalesce(jsonb_agg(jsonb_build_object(
        'report_id', report_id, 'no', no, 'area', area, 'qtype', qtype, 'lv', lv,
        'txt', txt, 'detail', detail, 'grp', grp, 'multi', multi) order by report_id, seq), '[]'::jsonb)
      from public.exam_questions) else '[]'::jsonb end,

    'clinic_settings', (select coalesce(jsonb_agg(jsonb_build_object('key', key, 'value', value)), '[]'::jsonb)
      from public.clinic_settings),

    'gramma_results', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', name, 'school', school, 'grade', grade, 'phone8', phone8,
        'unit', unit, 'round', round, 'pct', pct) order by id), '[]'::jsonb)
      from public.gramma_results
      where v_name <> '' and (name = v_name or (v_base <> v_name and name = v_base))),

    'gramma_sets', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', name, 'school', school, 'grade', grade, 'phone8', phone8,
        'unit', unit, 'set_no', set_no, 'cleared_at', cleared_at) order by id), '[]'::jsonb)
      from public.gramma_sets
      where v_name <> '' and (name = v_name or (v_base <> v_name and name = v_base))),

    'review_done', (select coalesce(jsonb_agg(jsonb_build_object(
        'video_id', w.video_id, 'title', v.title, 'completed_at', w.completed_at) order by w.completed_at), '[]'::jsonb)
      from public.review_watch w join public.review_videos v on v.id = w.video_id
      where w.completed_at is not null and btrim(coalesce(me.code, '')) <> '' and w.code = me.code),

    'smock_entries', (select coalesce(jsonb_agg(jsonb_build_object(
        'exam', exam_key, 'at', submitted_at) order by id), '[]'::jsonb)
      from public.smock_entries
      where btrim(coalesce(me.code, '')) <> '' and code = me.code),

    'avail_responses', (select coalesce(jsonb_agg(jsonb_build_object(
        'survey', survey_id, 'at', submitted_at) order by id), '[]'::jsonb)
      from public.avail_responses
      where btrim(coalesce(me.code, '')) <> '' and code = me.code),

    'signup_settings', (select coalesce(jsonb_agg(jsonb_build_object('key', key, 'value', value)), '[]'::jsonb)
      from public.signup_settings)
  );
end $$;

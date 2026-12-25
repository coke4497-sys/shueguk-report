-- 126: H WORK 학생 함수가 이름 끝 알파벳이 다른 학생(동명이인)의 제출을 잇지 않게 한다.
-- 2026-12-25 원장님 신고 "화정고3 이서윤의 h work가 화정고2 이서윤에게 뜹니다":
--   hwork_qa_mine(학생 페이지 '선생님과 나눈 질문 · 남은 오답하기')·hwork_sub_find(다른 기기에서 지난 과제 열기)가
--   양쪽 이름의 끝 알파벳을 모두 떼고 대조해 이서윤C 화면에 이서윤A 의 지난 제출(그때 학년 고2)이 보였다.
--   hwork_qa_mine 은 학교도 보지 않았다(17쌍 — 학교가 다른 박지우A·박지우B 등).
-- 이름 규칙(private.hwork_name_ok_): 같은 이름 · 또는 제출 이름이 알파벳 없는 기본 이름이고 그 이름의 학생이 따로 없음
--   · 또는 학생 이름이 알파벳 없고 제출 이름이 그 이름 + 'A'. 끝 알파벳이 서로 다르면 잇지 않는다.
-- 학교는 hwork_sub_find 와 같은 규칙(hwork_school_key_ 앞부분 대조)을 hwork_qa_mine 에도 더했다.

create schema if not exists private;

create or replace function private.hwork_name_ok_(sub_name text, me_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when btrim(coalesce(sub_name,'')) = '' or btrim(coalesce(me_name,'')) = '' then false
    when btrim(sub_name) = btrim(me_name) then true
    when btrim(sub_name) = regexp_replace(btrim(me_name), '[A-Za-z]$', '')
         and btrim(me_name) ~ '[A-Za-z]$'
         and not exists (select 1 from public.students x where btrim(x.name) = btrim(sub_name)) then true
    when btrim(me_name) !~ '[A-Za-z]$' and btrim(sub_name) = btrim(me_name) || 'A' then true
    else false end;
$$;
revoke all on function private.hwork_name_ok_(text, text) from public;

create or replace function public.hwork_qa_mine(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.students%rowtype; gd text; sk text; r jsonb;
begin
  me := public.review_me_(p);
  if me.id is null then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  gd := substring(coalesce(me.grade,'') from '(\d)\D*$');   -- '2026 고등 1학년' → 1 (마지막 숫자)
  sk := hwork_school_key_(me.school);
  select coalesce(jsonb_agg(x order by x->>'ts' desc), '[]'::jsonb) into r from (
    select jsonb_build_object('id', s.id, 'key', s.retry_key, 'teacher', s.teacher, 'code', s.code, 'ts', s.ts,
             'unread', (select count(*) from hwork_qa a where a.sub_id = s.id and a.who = '선생님' and a.read_at is null),
             'msgs', (select count(*) from hwork_qa a where a.sub_id = s.id),
             'done', s.review_at is not null or not exists (select 1 from jsonb_each(s.detail) e(k, v) where (v->>'ok') = 'false')) x
      from hwork_submissions s
     where s.retry_key is not null
       and private.hwork_name_ok_(s.name, me.name)
       and (gd is null or substring(s.grade from '(\d)\D*$') is null or substring(s.grade from '(\d)\D*$') = gd)
       and (sk = '' or hwork_school_key_(s.school) = ''
            or starts_with(sk, hwork_school_key_(s.school)) or starts_with(hwork_school_key_(s.school), sk))
       and (exists (select 1 from hwork_qa a where a.sub_id = s.id)
            or (s.review_at is null and exists (select 1 from jsonb_each(s.detail) e(k, v) where (v->>'ok') = 'false')))
     order by s.id desc limit 30) t;
  return jsonb_build_object('ok', true, 'list', r);
end $$;

create or replace function public.hwork_sub_find(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.students%rowtype; gd text; sk text; x record;
begin
  me := public.review_me_(p);
  if me.id is null then return jsonb_build_object('ok', false, 'error', 'no_student'); end if;
  gd := substring(coalesce(me.grade,'') from '(\d)\D*$');
  sk := hwork_school_key_(me.school);
  select s.id, s.retry_key into x
    from hwork_submissions s
   where s.retry_key is not null
     and s.code = coalesce(p->>'code','')
     and (coalesce(p->>'teacher','') = '' or s.teacher = p->>'teacher')
     and private.hwork_name_ok_(s.name, me.name)
     and (gd is null or substring(s.grade from '(\d)\D*$') is null or substring(s.grade from '(\d)\D*$') = gd)
     and (sk = '' or hwork_school_key_(s.school) = ''
          or starts_with(sk, hwork_school_key_(s.school)) or starts_with(hwork_school_key_(s.school), sk))
   order by s.id desc limit 1;
  if x.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'id', x.id, 'key', x.retry_key);
end $$;

revoke all on function public.hwork_qa_mine(jsonb), public.hwork_sub_find(jsonb) from public;
grant execute on function public.hwork_qa_mine(jsonb), public.hwork_sub_find(jsonb) to anon, authenticated;

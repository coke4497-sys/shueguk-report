-- 116: 어휘 테스트 중등/고등 따로 켜기 (2026-12-16 원장님 "중등 고등으로 구분")
-- 설정 항목이 네 벌로 늘었다 — '어휘 테스트 중등'·'어휘 테스트 고등'·'어휘 주차 중등'·'어휘 주차 고등'
-- (report_config 미러, 티쳐스 허브 voca.html이 백엔드 setVoca/setVocaWeek 뒤 미러에도 씀).
-- 급 항목이 비어 있으면 공통 항목('어휘 테스트'·'어휘 주차')을 그대로 쓴다 — 리포트 백엔드
-- vocaCfg_ · s.html 수파베이스 경로와 같은 규칙. voca_submit은 제출 본문의 grade('고1'·'중2')로 급을 정한다.

-- 학년 글('고1'·'2027 중등 2학년'·'h1'·'m2') → '중등' | '고등' | ''  (리포트 vocaLevel_ 1:1)
create or replace function public.voca_level_(g text)
returns text language plpgsql immutable set search_path = public as $$
declare s text := trim(coalesce(g,''));
begin
  if s = '' then return ''; end if;
  if s in ('중등','고등') then return s; end if;
  if lower(s) ~ '^m[1-3]?$' then return '중등'; end if;
  if lower(s) ~ '^h[1-3]?$' then return '고등'; end if;
  if position('중' in s) > 0 then return '중등'; end if;
  if position('고' in s) > 0 then return '고등'; end if;
  return '';
end $$;

-- 그 급의 설정 항목 이름 — 급 항목에 값이 있으면 그것, 없으면 공통 항목
create or replace function public.voca_cfg_key_(base text, lv text)
returns text language plpgsql stable set search_path = public as $$
declare v text;
begin
  if lv <> '' then
    select trim(value) into v from report_config where key = base || ' ' || lv;
    if v is not null and v <> '' then return base || ' ' || lv; end if;
  end if;
  return base;
end $$;

-- 켜짐/꺼짐 판정 (리포트 backend configOpen_ 1:1 — 빈값/항목 없음 = 기본값 참). 급을 받는다.
create or replace function public.voca_open_(lv text default '')
returns boolean language plpgsql stable set search_path = public as $$
declare s text;
begin
  select lower(trim(value)) into s from report_config where key = voca_cfg_key_('어휘 테스트', coalesce(lv,''));
  if s is null or s = '' then return true; end if;
  return not (s in ('중단','off','n','no','x','0','닫힘','꺼짐'));
end $$;

create or replace function public.voca_submit(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare wk_s text; wk int;
        round_s text := trim(coalesce(p->>'round',''));
        ts_s text := coalesce(p->>'time','');
        lv text := voca_level_(p->>'grade');
begin
  -- 지난 주차 제출 차단 (어휘 Code.gs doPost 1:1 — 설정을 못 읽으면 정상 제출을 잃지 않도록 받아준다)
  if not voca_open_(lv) then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  select trim(value) into wk_s from report_config where key = voca_cfg_key_('어휘 주차', lv);
  if wk_s ~ '^\d+$' then
    wk := wk_s::int;
    if wk >= 1 and wk::text <> round_s then
      return jsonb_build_object('ok', false, 'error', 'wrong_week', 'week', wk);
    end if;
  end if;
  -- 제출 시각은 페이지가 보낸 문자열 그대로(시트 사본과 정확히 일치) — 모양이 다르면 서버 시각
  if ts_s !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}' then
    ts_s := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
  end if;
  insert into voca_results (ts, name, school, grade, phone4, round, score, details)
  values (ts_s, coalesce(p->>'name',''), coalesce(p->>'school',''), coalesce(p->>'grade',''),
          voca_num_(p->>'phone4'), voca_num_(p->>'round'),
          coalesce(p->>'score',''), coalesce(p->>'details',''));
  return jsonb_build_object('ok', true);
end $$;

-- 옛 서명(인자 없음)은 지운다 — 이 파일의 voca_open_(text)가 대신한다
drop function if exists public.voca_open_();

revoke all on function public.voca_level_(text) from public;
revoke all on function public.voca_cfg_key_(text, text) from public;
revoke all on function public.voca_open_(text) from public;
revoke all on function public.voca_submit(jsonb) from public;
grant execute on function public.voca_submit(jsonb) to anon, authenticated;

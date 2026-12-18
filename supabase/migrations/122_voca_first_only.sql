-- 122: 어휘 테스트 — 같은 주차는 첫 제출만 기록 (2026-12-18 원장님 개선안 3)
-- 그전엔 [처음부터 다시]로 같은 주차를 몇 번이든 다시 낼 수 있어 결과 시트·티쳐스 화면에 줄이 쌓였다.
-- 이제 같은 학생(이름 띄어쓰기 무시 + 부모님 전화 뒤 4자리) · 같은 주차 · 같은 학년을 최근 120일 안에
-- 이미 냈으면 새로 넣지 않고 {ok:true, dup:true, first:{score, ts}}를 돌려준다 — 화면은
-- '이미 제출한 주차라 처음 점수가 남아 있어요'로 알리고 시트 사본도 보내지 않는다.
-- 120일 = 같은 학년도 안(주차 번호는 학년도마다 새로 센다). 116 본문 그대로 + 중복 확인 한 덩어리.
-- 같은 학생이 거의 동시에 두 번 누르는 경우는 advisory lock 으로 차례를 세운다.
-- 116 을 다시 돌리면 122 도 다시 돌릴 것.

create or replace function public.voca_submit(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare wk_s text; wk int;
        round_s text := trim(coalesce(p->>'round',''));
        ts_s text := coalesce(p->>'time','');
        lv text := voca_level_(p->>'grade');
        nm text := regexp_replace(coalesce(p->>'name',''), '\s', '', 'g');
        ph text := voca_num_(p->>'phone4');
        rn text := voca_num_(p->>'round');
        gr text := trim(coalesce(p->>'grade',''));
        since text := to_char((now() at time zone 'Asia/Seoul') - interval '120 days', 'YYYY-MM-DD');
        f record;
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
  -- 같은 주차 첫 제출만 (이름이 비었으면 가리지 않고 받는다)
  if nm <> '' then
    perform pg_advisory_xact_lock(hashtext('voca:' || nm || '|' || ph || '|' || rn || '|' || gr));
    select ts, score into f from voca_results
     where regexp_replace(name, '\s', '', 'g') = nm and phone4 = ph and round = rn
       and trim(grade) = gr and ts >= since
     order by ts, id limit 1;
    if found then
      return jsonb_build_object('ok', true, 'dup', true,
        'first', jsonb_build_object('score', f.score, 'ts', f.ts));
    end if;
  end if;
  -- 제출 시각은 페이지가 보낸 문자열 그대로(시트 사본과 정확히 일치) — 모양이 다르면 서버 시각
  if ts_s !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}' then
    ts_s := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI');
  end if;
  insert into voca_results (ts, name, school, grade, phone4, round, score, details)
  values (ts_s, coalesce(p->>'name',''), coalesce(p->>'school',''), coalesce(p->>'grade',''),
          ph, rn, coalesce(p->>'score',''), coalesce(p->>'details',''));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.voca_submit(jsonb) from public;
grant execute on function public.voca_submit(jsonb) to anon, authenticated;

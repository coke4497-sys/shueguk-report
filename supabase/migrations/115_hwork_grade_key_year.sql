-- 115 · H WORK 학년 담당 — 연도가 붙은 학년도 2027 학년도 기준으로 옮긴다 (2026-12-16 Codex 검토)
--   111 의 hwork_grade_key_ 는 '2026 고등 1학년'처럼 연도가 붙으면 그대로 '고1'을 돌려줘, 2027 학년도로는 고2인 학생의
--   질문이 고1 담당 선생님께 갔다. 연도가 붙은 값은 (2027 − 그 연도)만큼 학년을 옮긴다('2026 중등 3학년' → 고1, '2027 고등 1학년' → 고1).
--   사다리 밖(졸업·초3 이하)이면 빈 값(담당 없음). 그 밖은 111 본문 그대로. 111 을 다시 돌리면 그 뒤 115 도. 다시 실행해도 안전하다.

create or replace function private.hwork_grade_key_(g text, ts text) returns text
language plpgsql immutable as $$
declare x text := regexp_replace(coalesce(g,''), '\s', '', 'g'); m text[]; k text; y int;
        lad text[] := array['초4','초5','초6','중1','중2','중3','고1','고2','고3']; i int;
begin
  m := regexp_match(x, '(초|중|고)[등학교]*([0-9])');
  if m is null then return ''; end if;
  k := m[1] || m[2];
  if x ~ '^[0-9]{4}' then                                         -- '2026 고등 1학년' — 학년도가 붙은 값은 2027 학년도로 옮긴다
    y := left(x, 4)::int;
    i := array_position(lad, k);
    if i is null then return ''; end if;
    i := i + (2027 - y);
    if i < 1 or i > array_length(lad, 1) then return ''; end if;
    return lad[i];
  end if;
  if ts is not null and left(ts, 10) < '2026-12-14' then          -- 학년도가 바뀌기 전 제출 — 한 학년 올림
    i := array_position(lad, k);
    if i is null or i >= array_length(lad, 1) then return ''; end if;
    return lad[i + 1];
  end if;
  return k;
end $$;
revoke all on function private.hwork_grade_key_(text, text) from public, anon, authenticated;

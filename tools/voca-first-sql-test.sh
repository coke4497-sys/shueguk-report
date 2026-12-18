#!/bin/bash
# 122 어휘 첫 제출만 기록 검사 — 로컬 PostgreSQL 전용(PGHOST/PGPORT/PGUSER). 원격에 돌리지 말 것.
set -e; cd "$(dirname "$0")/../supabase/migrations"
P="psql -v ON_ERROR_STOP=1 -q"; $P -c "drop database if exists vt" -c "create database vt" >/dev/null
$P -d vt >/dev/null <<'SQL'
do $$ begin create role anon; exception when others then null; end $$;
do $$ begin create role authenticated; exception when others then null; end $$;
create table report_config(key text primary key, value text);
create table voca_results(id bigint generated always as identity primary key, ts text not null default '', name text not null default '', school text not null default '', grade text not null default '', phone4 text not null default '', round text not null default '', score text not null default '', details text not null default '');
SQL
for f in 021_voca_origin.sql 116_voca_level.sql 122_voca_first_only.sql 122_voca_first_only.sql; do $P -d vt -f $f >/dev/null; done
pass=0; fail=0; chk(){ if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "✓ $1"; else fail=$((fail+1)); echo "✗ $1 — $2"; fi; }
q(){ $P -d vt -At -c "$1"; }
q "insert into report_config values ('어휘 주차 고등','7')"
chk '첫 제출 기록' "$(q "select voca_submit('{\"name\":\"박보검\",\"grade\":\"고1\",\"phone4\":\"0000\",\"round\":\"7\",\"score\":\"10 / 20\",\"time\":\"2026-12-18 10:00\"}')->>'dup'")" ''
chk '띄어쓰기·0 표기 달라도 중복' "$(q "select voca_submit('{\"name\":\"박 보검\",\"grade\":\"고1\",\"phone4\":\"0\",\"round\":\"7\",\"score\":\"20 / 20\"}')#>>'{first,score}'")" '10 / 20'
chk '번호 다르면 다른 학생' "$(q "select voca_submit('{\"name\":\"박보검\",\"grade\":\"고1\",\"phone4\":\"1234\",\"round\":\"7\",\"score\":\"5 / 20\"}')->>'dup'")" ''
chk '지난 주차는 종전대로 거절' "$(q "select voca_submit('{\"name\":\"박보검\",\"grade\":\"고1\",\"phone4\":\"0000\",\"round\":\"6\"}')->>'error'")" 'wrong_week'
q "insert into voca_results(ts,name,grade,phone4,round,score) values('2025-01-01 10:00','김옛날','고1','1','7','3 / 20')"
chk '120일 지난 기록은 새로 받음' "$(q "select voca_submit('{\"name\":\"김옛날\",\"grade\":\"고1\",\"phone4\":\"0001\",\"round\":\"7\"}')->>'dup'")" ''
chk '이름 없으면 가리지 않음' "$(q "select voca_submit('{\"name\":\"\",\"grade\":\"고1\",\"round\":\"7\"}')->>'dup'")$(q "select voca_submit('{\"name\":\"\",\"grade\":\"고1\",\"round\":\"7\"}')->>'dup'")" ''
chk '기록 줄 수' "$(q "select count(*) from voca_results")" '6'
chk 'anon 실행 권한' "$(q "select has_function_privilege('anon','public.voca_submit(jsonb)','execute')")" 't'
echo; echo "$pass 통과 / $fail 실패"; [ $fail = 0 ]

#!/usr/bin/env bash
# 125 퇴원보고서 — 두 번 실행, 공개 키 차단, 연 보고서만 함수로. PGHOST PGPORT PGUSER 로 로컬 서버만.
set -euo pipefail
cd "$(dirname "$0")/.."; DB=leave_test_$$; case "${PGHOST:-}" in /*|localhost|127.0.0.1) ;; *) echo '로컬 서버에서만 돌립니다'; exit 1;; esac
createdb "$DB"; trap 'dropdb "$DB"' EXIT; Q(){ psql -d "$DB" -v ON_ERROR_STOP=1 -qAt "$@"; }
Q -c "do \$\$ begin create role anon; exception when duplicate_object then null; end \$\$; do \$\$ begin create role authenticated; exception when duplicate_object then null; end \$\$; do \$\$ begin create role service_role; exception when duplicate_object then null; end \$\$;
 alter default privileges in schema public grant all on tables to anon, authenticated; create schema private; create schema auth; create function auth.uid() returns uuid language sql as 'select null::uuid';
 create table teacher_accounts(user_id uuid, active boolean);
 create table students(id bigint primary key, code text, enrolled text, name text, student_id text, seq int); insert into students values (1,'c1','재원','강구현'),(2,'c2','퇴원','옛퇴원'),(3,'c3','퇴원','기록있음');
 create table audit_log(tbl text, op text, pk text, at timestamptz, old jsonb, new jsonb); insert into audit_log values ('students','U','3',now()-interval '3 days','{\"enrolled\":\"재원\"}','{\"enrolled\":\"퇴원\"}');" 
for i in 1 2; do Q -c 'set check_function_bodies=off' -f supabase/migrations/125_leave_reports.sql 2>/dev/null; done
F=0; eq(){ if [ "$2" = "$3" ]; then echo "  ok $1"; else echo "  ✗ $1: [$2] ≠ [$3]"; F=1; fi; }
Q -c "set role authenticated; insert into leave_reports(student_id,name,good) values (1,'강구현','성실함')"
G(){ Q -c "set role anon; select leave_report_get(jsonb_build_object('key','$1'))->>'$2'"; }
Q -c "update students set enrolled='퇴원' where id=1"
eq '보내기 전에는 뜨지 않음' "$(G c1 ok)" false
Q -c "set role authenticated; update leave_reports set published_at=now()"
eq '보낸 뒤 접근코드로 읽음' "$(G c1 good)" 성실함
eq '다른 학생·빈 접근코드' "$(G c3 ok)$(G '' ok)" falsefalse
eq '번호는 내보내지 않음' "$(Q -c "set role anon; select r ?| array['id','student_id','sent'] from leave_report_get(jsonb_build_object('key','c1')) r")" f
Q -c "update students set enrolled='재원' where id=1"; eq '재원으로 되돌리면 뜨지 않음' "$(G c1 ok)" false
eq '공개 키 표 읽기 거절' "$(Q -c 'set role anon; select * from leave_reports' 2>&1 | grep -c 'permission denied')" 1
eq '교사 권한은 넷만' "$(Q -c "select string_agg(privilege_type,',' order by privilege_type) from information_schema.role_table_grants where table_name='leave_reports' and grantee='authenticated'")" DELETE,INSERT,SELECT,UPDATE
KST="(now() at time zone 'Asia/Seoul')::date"
eq '이미 퇴원 — 기록이 있으면 그날, 없으면 빈 값' "$(Q -c "select string_agg(coalesce(($KST-left_on)::text,'-'),',' order by id) from students where id>1")" '-,3'
Q -c "update students set enrolled='퇴원' where id=1"; eq '퇴원 처리하면 오늘 날짜' "$(Q -c "select left_on=$KST from students where id=1")" t
B(){ Q -c "set role anon; select student_bundle('c1')->>'left'" 2>&1 | grep -c '^true$' || true; }
Q -c "update students set left_on=$KST - 31 where id=1"; eq '30일이 지나면 학생 페이지 닫힘' "$(B)" 1; eq '30일이 지나면 보고서도 닫힘' "$(G c1 ok)" false
Q -c "update students set left_on=$KST - 30 where id=1"; eq '30일 안에는 보고서가 뜸' "$(G c1 ok)" true; eq '30일 안에는 닫지 않고 다음 단계로 넘어감' "$(B)$( (Q -c "set role anon; select student_bundle('c1')" 2>&1 || true) | grep -i exam_ns_teacher_ >/dev/null && echo 넘어감)" 0넘어감
Q -c "update students set enrolled='재원' where id=1"; eq '되돌리면 날짜 비움' "$(Q -c "select left_on is null from students where id=1")" t
Q -c "delete from students where id=1"; eq '학생을 지우면 함께 지움' "$(Q -c 'select count(*) from leave_reports')" 0
exit $F

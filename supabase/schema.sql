-- ============================================================================
-- BEST BRAIN TUTORIAL — COMPLETE SINGLE-FILE SUPABASE SQL (CLEAN OVERWRITE)
-- Clear the Supabase SQL Editor, paste this entire script, and click Run.
-- ============================================================================

-- 0. CLEAN OVERWRITE (REMOVE EXISTING OBJECTS FROM PREVIOUS RUNS)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

DROP FUNCTION IF EXISTS public.toggle_attempt_results_release(uuid, boolean) CASCADE;
DROP FUNCTION IF EXISTS public.toggle_exam_results_release(uuid, boolean) CASCADE;
DROP FUNCTION IF EXISTS public.get_submission_detail_admin(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.get_exam_submissions(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.admin_bulk_insert_questions(uuid, jsonb) CASCADE;
DROP FUNCTION IF EXISTS public.get_attempt_review(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.get_student_dashboard_data() CASCADE;
DROP FUNCTION IF EXISTS public.log_tab_switch(uuid, text) CASCADE;
DROP FUNCTION IF EXISTS public.submit_attempt(uuid, jsonb) CASCADE;
DROP FUNCTION IF EXISTS public.save_attempt_answer(uuid, uuid, text) CASCADE;
DROP FUNCTION IF EXISTS public.start_or_resume_attempt(uuid) CASCADE;
DROP FUNCTION IF EXISTS public._grade_and_finalize_attempt(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.guard_attempt_updates() CASCADE;
DROP FUNCTION IF EXISTS public.prevent_role_escalation() CASCADE;
DROP FUNCTION IF EXISTS public.handle_new_user() CASCADE;
DROP FUNCTION IF EXISTS public.set_updated_at() CASCADE;
DROP FUNCTION IF EXISTS public.is_admin() CASCADE;

DROP TABLE IF EXISTS public.tab_switch_logs CASCADE;
DROP TABLE IF EXISTS public.attempt_grades CASCADE;
DROP TABLE IF EXISTS public.attempts CASCADE;
DROP TABLE IF EXISTS public.question_keys CASCADE;
DROP TABLE IF EXISTS public.questions CASCADE;
DROP TABLE IF EXISTS public.exams CASCADE;
DROP TABLE IF EXISTS public.profiles CASCADE;

-- 1. TABLES, CONSTRAINTS & INDEXES
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  matric_number text,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX profiles_matric_unique_idx
  ON public.profiles (upper(trim(matric_number)))
  WHERE matric_number IS NOT NULL AND trim(matric_number) <> '';

-- Backfill profiles for any existing auth.users accounts
INSERT INTO public.profiles (id, full_name, matric_number, email, role)
SELECT
  u.id,
  COALESCE(NULLIF(trim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email, '@', 1)),
  NULLIF(trim(u.raw_user_meta_data ->> 'matric_number'), ''),
  u.email,
  'student'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  course_code text NOT NULL,
  instructions text NOT NULL DEFAULT '',
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0 AND duration_minutes <= 600),
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  pass_mark integer NOT NULL DEFAULT 50 CHECK (pass_mark >= 0 AND pass_mark <= 100),
  is_published boolean NOT NULL DEFAULT false,
  results_released boolean NOT NULL DEFAULT false,
  shuffle_questions boolean NOT NULL DEFAULT false,
  shuffle_options boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exams_time_window_chk CHECK (end_time > start_time)
);

CREATE TABLE public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  option_a text NOT NULL,
  option_b text NOT NULL,
  option_c text NOT NULL,
  option_d text NOT NULL,
  order_index integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX questions_exam_id_idx
  ON public.questions (exam_id, order_index);

CREATE TABLE public.question_keys (
  question_id uuid PRIMARY KEY REFERENCES public.questions(id) ON DELETE CASCADE,
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  correct_option text NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
  explanation text NOT NULL DEFAULT ''
);

CREATE INDEX question_keys_exam_id_idx
  ON public.question_keys (exam_id);

CREATE TABLE public.attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  question_order jsonb NOT NULL DEFAULT '[]'::jsonb,
  option_orders jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  score numeric(5,2),
  correct_count integer,
  total_questions integer,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted')),
  results_released boolean NOT NULL DEFAULT false,
  CONSTRAINT attempts_one_per_student_exam UNIQUE (exam_id, student_id)
);

CREATE INDEX attempts_student_id_idx
  ON public.attempts (student_id);

CREATE INDEX attempts_exam_id_idx
  ON public.attempts (exam_id);

CREATE TABLE public.attempt_grades (
  attempt_id uuid PRIMARY KEY REFERENCES public.attempts(id) ON DELETE CASCADE,
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  score numeric(5,2) NOT NULL,
  correct_count integer NOT NULL,
  total_questions integer NOT NULL,
  graded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.tab_switch_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL DEFAULT 'tab_hidden',
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tab_switch_logs_attempt_idx
  ON public.tab_switch_logs (attempt_id);

-- 2. HELPER FUNCTIONS & TRIGGERS
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER exams_set_updated_at
  BEFORE UPDATE ON public.exams
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text;
  v_matric text;
BEGIN
  v_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1));
  v_matric := NULLIF(trim(NEW.raw_user_meta_data ->> 'matric_number'), '');

  INSERT INTO public.profiles (id, full_name, matric_number, email, role)
  VALUES (NEW.id, v_full_name, v_matric, NEW.email, 'student')
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'Role modification is prohibited. Only the project owner can promote admins in the Supabase dashboard.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_role_escalation();

CREATE OR REPLACE FUNCTION public.guard_attempt_updates()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_duration integer;
BEGIN
  IF current_setting('app.bypass_attempt_guard', true) = 'true' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'submitted' THEN
    RAISE EXCEPTION 'Attempt is already submitted and cannot be modified.';
  END IF;

  SELECT duration_minutes INTO v_duration FROM public.exams WHERE id = OLD.exam_id;
  IF now() > OLD.started_at + (v_duration * interval '1 minute') THEN
    RAISE EXCEPTION 'Exam time limit has expired.';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.exam_id IS DISTINCT FROM OLD.exam_id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.question_order IS DISTINCT FROM OLD.question_order
     OR NEW.option_orders IS DISTINCT FROM OLD.option_orders
     OR NEW.started_at IS DISTINCT FROM OLD.started_at
     OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
     OR NEW.score IS DISTINCT FROM OLD.score
     OR NEW.correct_count IS DISTINCT FROM OLD.correct_count
     OR NEW.total_questions IS DISTINCT FROM OLD.total_questions
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.results_released IS DISTINCT FROM OLD.results_released THEN
    RAISE EXCEPTION 'Direct modification of protected attempt fields is not allowed.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER attempts_guard_updates
  BEFORE UPDATE ON public.attempts
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_attempt_updates();

CREATE OR REPLACE FUNCTION public._grade_and_finalize_attempt(p_attempt_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt public.attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_total integer;
  v_correct integer;
  v_score numeric(5,2);
  v_is_released boolean;
BEGIN
  SELECT * INTO v_attempt FROM public.attempts WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND OR v_attempt.status = 'submitted' THEN
    RETURN;
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE (v_attempt.answers ->> q.id::text) = qk.correct_option)::integer
  INTO v_total, v_correct
  FROM public.questions q
  JOIN public.question_keys qk ON qk.question_id = q.id
  WHERE q.exam_id = v_attempt.exam_id;

  v_score := CASE WHEN v_total > 0 THEN ROUND((v_correct::numeric / v_total::numeric) * 100, 2) ELSE 0 END;
  v_is_released := COALESCE(v_attempt.results_released, false) OR COALESCE(v_exam.results_released, false);

  INSERT INTO public.attempt_grades (attempt_id, exam_id, student_id, score, correct_count, total_questions, graded_at)
  VALUES (v_attempt.id, v_attempt.exam_id, v_attempt.student_id, v_score, v_correct, v_total, now())
  ON CONFLICT (attempt_id) DO UPDATE
    SET score = EXCLUDED.score,
        correct_count = EXCLUDED.correct_count,
        total_questions = EXCLUDED.total_questions,
        graded_at = now();

  PERFORM set_config('app.bypass_attempt_guard', 'true', true);

  UPDATE public.attempts
  SET status = 'submitted',
      submitted_at = COALESCE(submitted_at, now()),
      score = CASE WHEN v_is_released THEN v_score ELSE NULL END,
      correct_count = CASE WHEN v_is_released THEN v_correct ELSE NULL END,
      total_questions = v_total,
      results_released = v_is_released
  WHERE id = v_attempt.id;
END;
$$;

-- 3. STUDENT RPC FUNCTIONS
CREATE OR REPLACE FUNCTION public.start_or_resume_attempt(p_exam_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_exam public.exams%ROWTYPE;
  v_attempt public.attempts%ROWTYPE;
  v_question_order jsonb;
  v_option_orders jsonb := '{}'::jsonb;
  v_q record;
  v_opts jsonb;
  v_deadline timestamptz;
  v_remaining integer;
  v_questions jsonb;
  v_q_count integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = p_exam_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Exam not found.';
  END IF;

  SELECT * INTO v_attempt
  FROM public.attempts
  WHERE exam_id = p_exam_id AND student_id = v_user_id;

  IF FOUND THEN
    IF v_attempt.status = 'submitted' THEN
      RETURN jsonb_build_object('status', 'already_submitted', 'attempt_id', v_attempt.id);
    END IF;

    v_deadline := LEAST(
      v_attempt.started_at + (v_exam.duration_minutes * interval '1 minute'),
      v_exam.end_time + interval '30 seconds'
    );

    IF now() >= v_deadline THEN
      PERFORM public._grade_and_finalize_attempt(v_attempt.id);
      RETURN jsonb_build_object('status', 'already_submitted', 'attempt_id', v_attempt.id);
    END IF;
  ELSE
    IF NOT v_exam.is_published THEN
      RAISE EXCEPTION 'This exam is not published.';
    END IF;
    IF now() < v_exam.start_time THEN
      RAISE EXCEPTION 'This exam has not started yet.';
    END IF;
    IF now() > v_exam.end_time THEN
      RAISE EXCEPTION 'This exam window has closed.';
    END IF;

    SELECT COUNT(*)::integer INTO v_q_count FROM public.questions WHERE exam_id = p_exam_id;
    IF v_q_count = 0 THEN
      RAISE EXCEPTION 'This exam has no questions yet.';
    END IF;

    IF v_exam.shuffle_questions THEN
      SELECT jsonb_agg(q.id ORDER BY random())
      INTO v_question_order
      FROM public.questions q
      WHERE q.exam_id = p_exam_id;
    ELSE
      SELECT jsonb_agg(q.id ORDER BY q.order_index ASC, q.created_at ASC)
      INTO v_question_order
      FROM public.questions q
      WHERE q.exam_id = p_exam_id;
    END IF;

    FOR v_q IN SELECT id FROM public.questions WHERE exam_id = p_exam_id LOOP
      IF v_exam.shuffle_options THEN
        SELECT jsonb_agg(opt ORDER BY random())
        INTO v_opts
        FROM unnest(ARRAY['A', 'B', 'C', 'D']) AS opt;
      ELSE
        v_opts := '["A", "B", "C", "D"]'::jsonb;
      END IF;
      v_option_orders := v_option_orders || jsonb_build_object(v_q.id::text, v_opts);
    END LOOP;

    INSERT INTO public.attempts (
      exam_id, student_id, answers, question_order, option_orders, started_at, status, results_released
    )
    VALUES (
      p_exam_id, v_user_id, '{}'::jsonb, COALESCE(v_question_order, '[]'::jsonb), v_option_orders, now(), 'in_progress', v_exam.results_released
    )
    ON CONFLICT (exam_id, student_id) DO NOTHING;

    SELECT * INTO v_attempt
    FROM public.attempts
    WHERE exam_id = p_exam_id AND student_id = v_user_id;

    IF v_attempt.status = 'submitted' THEN
      RETURN jsonb_build_object('status', 'already_submitted', 'attempt_id', v_attempt.id);
    END IF;

    v_deadline := LEAST(
      v_attempt.started_at + (v_exam.duration_minutes * interval '1 minute'),
      v_exam.end_time + interval '30 seconds'
    );
  END IF;

  v_remaining := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_deadline - now())))::integer);

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', q.id,
      'question_text', q.question_text,
      'option_a', q.option_a,
      'option_b', q.option_b,
      'option_c', q.option_c,
      'option_d', q.option_d,
      'order_index', q.order_index
    )
    ORDER BY COALESCE(array_position(ARRAY(SELECT jsonb_array_elements_text(v_attempt.question_order)), q.id::text), q.order_index)
  ), '[]'::jsonb)
  INTO v_questions
  FROM public.questions q
  WHERE q.exam_id = p_exam_id;

  RETURN jsonb_build_object(
    'status', 'in_progress',
    'attempt_id', v_attempt.id,
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'title', v_exam.title,
      'course_code', v_exam.course_code,
      'instructions', v_exam.instructions,
      'duration_minutes', v_exam.duration_minutes
    ),
    'answers', v_attempt.answers,
    'question_order', v_attempt.question_order,
    'option_orders', v_attempt.option_orders,
    'started_at', v_attempt.started_at,
    'remaining_seconds', v_remaining,
    'questions', v_questions
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.save_attempt_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_option text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_attempt public.attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_selected_option NOT IN ('A', 'B', 'C', 'D') THEN
    RAISE EXCEPTION 'Invalid option selected.';
  END IF;

  SELECT * INTO v_attempt FROM public.attempts WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND OR v_attempt.student_id <> v_user_id THEN
    RAISE EXCEPTION 'Attempt not found.';
  END IF;
  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Attempt has already been submitted.';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;

  IF now() > v_attempt.started_at + (v_exam.duration_minutes * interval '1 minute') + interval '15 seconds' THEN
    PERFORM public._grade_and_finalize_attempt(v_attempt.id);
    RETURN jsonb_build_object('saved', false, 'expired', true);
  END IF;

  PERFORM set_config('app.bypass_attempt_guard', 'true', true);
  UPDATE public.attempts
  SET answers = jsonb_set(COALESCE(answers, '{}'::jsonb), ARRAY[p_question_id::text], to_jsonb(p_selected_option), true)
  WHERE id = p_attempt_id;

  RETURN jsonb_build_object('saved', true, 'expired', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_attempt(
  p_attempt_id uuid,
  p_answers jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_attempt public.attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_deadline timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_attempt FROM public.attempts WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND OR v_attempt.student_id <> v_user_id THEN
    RAISE EXCEPTION 'Attempt not found.';
  END IF;

  IF v_attempt.status = 'submitted' THEN
    RETURN jsonb_build_object(
      'status', 'submitted',
      'attempt_id', v_attempt.id,
      'submitted_at', v_attempt.submitted_at
    );
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;
  v_deadline := v_attempt.started_at + (v_exam.duration_minutes * interval '1 minute') + interval '30 seconds';

  IF p_answers IS NOT NULL AND now() <= v_deadline THEN
    PERFORM set_config('app.bypass_attempt_guard', 'true', true);
    UPDATE public.attempts
    SET answers = COALESCE(answers, '{}'::jsonb) || p_answers
    WHERE id = p_attempt_id;
  END IF;

  PERFORM public._grade_and_finalize_attempt(p_attempt_id);
  SELECT submitted_at INTO v_attempt.submitted_at FROM public.attempts WHERE id = p_attempt_id;

  RETURN jsonb_build_object(
    'status', 'submitted',
    'attempt_id', p_attempt_id,
    'submitted_at', v_attempt.submitted_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.log_tab_switch(
  p_attempt_id uuid,
  p_event_type text DEFAULT 'tab_hidden'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_attempt public.attempts%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_attempt FROM public.attempts WHERE id = p_attempt_id;
  IF NOT FOUND OR v_attempt.student_id <> v_user_id OR v_attempt.status <> 'in_progress' THEN
    RETURN;
  END IF;

  INSERT INTO public.tab_switch_logs (attempt_id, exam_id, student_id, event_type)
  VALUES (v_attempt.id, v_attempt.exam_id, v_user_id, COALESCE(NULLIF(trim(p_event_type), ''), 'tab_hidden'));
END;
$$;

CREATE OR REPLACE FUNCTION public.get_student_dashboard_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_items jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'exam', jsonb_build_object(
        'id', e.id,
        'title', e.title,
        'course_code', e.course_code,
        'instructions', e.instructions,
        'duration_minutes', e.duration_minutes,
        'start_time', e.start_time,
        'end_time', e.end_time,
        'pass_mark', e.pass_mark,
        'is_published', e.is_published,
        'results_released', e.results_released,
        'question_count', (SELECT COUNT(*)::integer FROM public.questions q WHERE q.exam_id = e.id)
      ),
      'attempt', CASE
        WHEN a.id IS NULL THEN NULL
        ELSE jsonb_build_object(
          'id', a.id,
          'status', a.status,
          'started_at', a.started_at,
          'submitted_at', a.submitted_at,
          'results_released', (a.results_released OR e.results_released),
          'score', CASE WHEN (a.results_released OR e.results_released) AND a.status = 'submitted' THEN ag.score ELSE NULL END,
          'correct_count', CASE WHEN (a.results_released OR e.results_released) AND a.status = 'submitted' THEN ag.correct_count ELSE NULL END,
          'total_questions', CASE WHEN (a.results_released OR e.results_released) AND a.status = 'submitted' THEN ag.total_questions ELSE NULL END
        )
      END
    )
    ORDER BY e.start_time DESC
  ), '[]'::jsonb)
  INTO v_items
  FROM public.exams e
  LEFT JOIN public.attempts a ON a.exam_id = e.id AND a.student_id = v_user_id
  LEFT JOIN public.attempt_grades ag ON ag.attempt_id = a.id
  WHERE e.is_published = true OR a.id IS NOT NULL;

  RETURN jsonb_build_object('server_now', now(), 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_attempt_review(p_attempt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_attempt public.attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_grade public.attempt_grades%ROWTYPE;
  v_questions jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_attempt FROM public.attempts WHERE id = p_attempt_id;
  IF NOT FOUND OR (v_attempt.student_id <> v_user_id AND NOT public.is_admin()) THEN
    RAISE EXCEPTION 'Attempt not found.';
  END IF;
  IF v_attempt.status <> 'submitted' THEN
    RAISE EXCEPTION 'Attempt has not been submitted yet.';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;
  IF NOT (v_attempt.results_released OR v_exam.results_released OR public.is_admin()) THEN
    RAISE EXCEPTION 'Results have not been released yet.';
  END IF;

  SELECT * INTO v_grade FROM public.attempt_grades WHERE attempt_id = v_attempt.id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', q.id,
      'question_text', q.question_text,
      'option_a', q.option_a,
      'option_b', q.option_b,
      'option_c', q.option_c,
      'option_d', q.option_d,
      'selected_option', v_attempt.answers ->> q.id::text,
      'correct_option', qk.correct_option,
      'explanation', qk.explanation
    )
    ORDER BY COALESCE(array_position(ARRAY(SELECT jsonb_array_elements_text(v_attempt.question_order)), q.id::text), q.order_index)
  ), '[]'::jsonb)
  INTO v_questions
  FROM public.questions q
  JOIN public.question_keys qk ON qk.question_id = q.id
  WHERE q.exam_id = v_attempt.exam_id;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt.id,
    'started_at', v_attempt.started_at,
    'submitted_at', v_attempt.submitted_at,
    'score', COALESCE(v_grade.score, v_attempt.score, 0),
    'correct_count', COALESCE(v_grade.correct_count, v_attempt.correct_count, 0),
    'total_questions', COALESCE(v_grade.total_questions, v_attempt.total_questions, 0),
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'title', v_exam.title,
      'course_code', v_exam.course_code,
      'pass_mark', v_exam.pass_mark
    ),
    'questions', v_questions
  );
END;
$$;

-- 4. ADMIN RPC FUNCTIONS
CREATE OR REPLACE FUNCTION public.admin_bulk_insert_questions(
  p_exam_id uuid,
  p_items jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_q_id uuid;
  v_max_order integer;
  v_count integer := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  SELECT COALESCE(MAX(order_index), -1) INTO v_max_order
  FROM public.questions
  WHERE exam_id = p_exam_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_max_order := v_max_order + 1;

    INSERT INTO public.questions (exam_id, question_text, option_a, option_b, option_c, option_d, order_index)
    VALUES (
      p_exam_id,
      trim(v_item ->> 'question_text'),
      trim(v_item ->> 'option_a'),
      trim(v_item ->> 'option_b'),
      trim(v_item ->> 'option_c'),
      trim(v_item ->> 'option_d'),
      v_max_order
    )
    RETURNING id INTO v_q_id;

    INSERT INTO public.question_keys (question_id, exam_id, correct_option, explanation)
    VALUES (
      v_q_id,
      p_exam_id,
      upper(trim(v_item ->> 'correct_option')),
      COALESCE(trim(v_item ->> 'explanation'), '')
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_exam_submissions(p_exam_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'attempt_id', a.id,
      'student_id', p.id,
      'full_name', p.full_name,
      'matric_number', COALESCE(p.matric_number, '—'),
      'email', p.email,
      'status', a.status,
      'started_at', a.started_at,
      'submitted_at', a.submitted_at,
      'score', ag.score,
      'correct_count', ag.correct_count,
      'total_questions', ag.total_questions,
      'results_released', a.results_released,
      'tab_switch_count', (SELECT COUNT(*)::integer FROM public.tab_switch_logs t WHERE t.attempt_id = a.id)
    )
    ORDER BY a.submitted_at DESC NULLS LAST, a.started_at DESC
  ), '[]'::jsonb)
  INTO v_rows
  FROM public.attempts a
  JOIN public.profiles p ON p.id = a.student_id
  LEFT JOIN public.attempt_grades ag ON ag.attempt_id = a.id
  WHERE a.exam_id = p_exam_id;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_submission_detail_admin(p_attempt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_review jsonb;
  v_student jsonb;
  v_tab_logs jsonb;
  v_attempt public.attempts%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  SELECT * INTO v_attempt FROM public.attempts WHERE id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found.';
  END IF;

  SELECT jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'matric_number', COALESCE(p.matric_number, '—'),
    'email', p.email
  )
  INTO v_student
  FROM public.profiles p
  WHERE p.id = v_attempt.student_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'event_type', t.event_type,
      'occurred_at', t.occurred_at
    )
    ORDER BY t.occurred_at DESC
  ), '[]'::jsonb)
  INTO v_tab_logs
  FROM public.tab_switch_logs t
  WHERE t.attempt_id = p_attempt_id;

  IF v_attempt.status = 'submitted' THEN
    v_review := public.get_attempt_review(p_attempt_id);
  ELSE
    v_review := jsonb_build_object(
      'attempt_id', v_attempt.id,
      'started_at', v_attempt.started_at,
      'submitted_at', NULL,
      'score', NULL,
      'correct_count', NULL,
      'total_questions', NULL,
      'questions', '[]'::jsonb
    );
  END IF;

  RETURN v_review || jsonb_build_object('student', v_student, 'status', v_attempt.status, 'tab_logs', v_tab_logs);
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_exam_results_release(
  p_exam_id uuid,
  p_released boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  PERFORM set_config('app.bypass_attempt_guard', 'true', true);

  UPDATE public.exams
  SET results_released = p_released
  WHERE id = p_exam_id;

  UPDATE public.attempts a
  SET results_released = p_released,
      score = CASE WHEN p_released AND a.status = 'submitted' THEN ag.score ELSE NULL END,
      correct_count = CASE WHEN p_released AND a.status = 'submitted' THEN ag.correct_count ELSE NULL END
  FROM public.attempt_grades ag
  WHERE ag.attempt_id = a.id AND a.exam_id = p_exam_id;

  UPDATE public.attempts
  SET results_released = p_released
  WHERE exam_id = p_exam_id AND status = 'in_progress';
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_attempt_results_release(
  p_attempt_id uuid,
  p_released boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_grade public.attempt_grades%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  PERFORM set_config('app.bypass_attempt_guard', 'true', true);

  SELECT * INTO v_grade FROM public.attempt_grades WHERE attempt_id = p_attempt_id;

  UPDATE public.attempts
  SET results_released = p_released,
      score = CASE WHEN p_released AND status = 'submitted' THEN v_grade.score ELSE NULL END,
      correct_count = CASE WHEN p_released AND status = 'submitted' THEN v_grade.correct_count ELSE NULL END
  WHERE id = p_attempt_id;
END;
$$;

-- 5. RLS POLICIES & GRANTS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempt_grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tab_switch_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_safe" ON public.profiles;
CREATE POLICY "profiles_update_own_safe"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    (id = auth.uid() AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()))
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "exams_admin_all" ON public.exams;
CREATE POLICY "exams_admin_all"
  ON public.exams FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "exams_student_select_published_or_attempted" ON public.exams;
CREATE POLICY "exams_student_select_published_or_attempted"
  ON public.exams FOR SELECT TO authenticated
  USING (
    is_published = true
    OR EXISTS (
      SELECT 1 FROM public.attempts a
      WHERE a.exam_id = exams.id AND a.student_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "questions_admin_all" ON public.questions;
CREATE POLICY "questions_admin_all"
  ON public.questions FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "questions_student_select" ON public.questions;
CREATE POLICY "questions_student_select"
  ON public.questions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.exams e
      WHERE e.id = questions.exam_id AND e.is_published = true
    )
    OR EXISTS (
      SELECT 1 FROM public.attempts a
      WHERE a.exam_id = questions.exam_id AND a.student_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "question_keys_admin_only" ON public.question_keys;
CREATE POLICY "question_keys_admin_only"
  ON public.question_keys FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "attempts_admin_all" ON public.attempts;
CREATE POLICY "attempts_admin_all"
  ON public.attempts FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "attempts_student_select_own" ON public.attempts;
CREATE POLICY "attempts_student_select_own"
  ON public.attempts FOR SELECT TO authenticated
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS "attempts_student_update_own_in_progress" ON public.attempts;
CREATE POLICY "attempts_student_update_own_in_progress"
  ON public.attempts FOR UPDATE TO authenticated
  USING (
    student_id = auth.uid()
    AND status = 'in_progress'
    AND now() <= started_at + ((SELECT duration_minutes FROM public.exams e WHERE e.id = attempts.exam_id) * interval '1 minute')
  )
  WITH CHECK (
    student_id = auth.uid()
    AND status = 'in_progress'
    AND now() <= started_at + ((SELECT duration_minutes FROM public.exams e WHERE e.id = attempts.exam_id) * interval '1 minute')
  );

DROP POLICY IF EXISTS "attempt_grades_admin_only" ON public.attempt_grades;
CREATE POLICY "attempt_grades_admin_only"
  ON public.attempt_grades FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "tab_switch_logs_admin_all" ON public.tab_switch_logs;
CREATE POLICY "tab_switch_logs_admin_all"
  ON public.tab_switch_logs FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "tab_switch_logs_student_insert" ON public.tab_switch_logs;
CREATE POLICY "tab_switch_logs_student_insert"
  ON public.tab_switch_logs FOR INSERT TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.attempts a
      WHERE a.id = tab_switch_logs.attempt_id
        AND a.student_id = auth.uid()
        AND a.status = 'in_progress'
    )
  );

DROP POLICY IF EXISTS "tab_switch_logs_student_select" ON public.tab_switch_logs;
CREATE POLICY "tab_switch_logs_student_select"
  ON public.tab_switch_logs FOR SELECT TO authenticated
  USING (student_id = auth.uid());

GRANT USAGE ON SCHEMA public TO authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- END OF SCRIPT

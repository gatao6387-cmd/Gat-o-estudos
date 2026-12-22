-- Gatao Estudos: salvamento transacional do conteúdo programático.
-- Execute uma única vez no SQL Editor do Supabase.
-- Não apaga tabelas nem registros existentes.

CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION app_private.insert_syllabus_item_tree(
  p_syllabus_id uuid,
  p_subject_id uuid,
  p_user_id uuid,
  p_parent_id uuid,
  p_items jsonb,
  p_depth integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_item jsonb;
  v_item_id uuid;
  v_title text;
  v_code text;
  v_order integer := 0;
  v_count integer := 0;
BEGIN
  IF p_depth > 8 THEN
    RAISE EXCEPTION 'A hierarquia do conteúdo programático excedeu o limite permitido.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RETURN 0;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Estrutura inválida em um item do conteúdo programático.';
    END IF;

    v_title := NULLIF(BTRIM(v_item->>'title'), '');
    v_code := NULLIF(BTRIM(v_item->>'code'), '');

    IF v_title IS NULL THEN
      RAISE EXCEPTION 'Foi encontrado um assunto sem título.';
    END IF;

    INSERT INTO public.syllabus_items (
      syllabus_id,
      subject_id,
      parent_id,
      user_id,
      code,
      title,
      sort_order,
      is_completed,
      completed_at
    ) VALUES (
      p_syllabus_id,
      p_subject_id,
      p_parent_id,
      p_user_id,
      v_code,
      v_title,
      v_order,
      false,
      NULL
    )
    RETURNING id INTO v_item_id;

    v_count := v_count + 1;
    v_count := v_count + app_private.insert_syllabus_item_tree(
      p_syllabus_id,
      p_subject_id,
      p_user_id,
      v_item_id,
      v_item->'children',
      p_depth + 1
    );
    IF v_count > 10000 THEN
      RAISE EXCEPTION 'O edital excede o limite de 10000 itens.';
    END IF;
    v_order := v_order + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION app_private.insert_syllabus_item_tree(uuid, uuid, uuid, uuid, jsonb, integer)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_project_syllabus(
  p_project_id text,
  p_source_filename text,
  p_source_storage_path text,
  p_subjects jsonb,
  p_needs_review boolean DEFAULT false
)
RETURNS TABLE(syllabus_id uuid, total_items integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_syllabus_id uuid;
  v_subject jsonb;
  v_subject_id uuid;
  v_subject_title text;
  v_subject_order integer := 0;
  v_total integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  IF p_project_id IS NULL OR BTRIM(p_project_id) = '' THEN
    RAISE EXCEPTION 'Projeto não informado.';
  END IF;

  IF jsonb_typeof(p_subjects) <> 'array' OR jsonb_array_length(p_subjects) = 0 THEN
    RAISE EXCEPTION 'O conteúdo programático está vazio.';
  END IF;
  IF jsonb_array_length(p_subjects) > 200 THEN
    RAISE EXCEPTION 'O edital possui disciplinas demais para processar com segurança.';
  END IF;
  IF p_source_storage_path IS NULL
     OR LEFT(p_source_storage_path, LENGTH(v_user_id::text || '/' || p_project_id || '/')) <> (v_user_id::text || '/' || p_project_id || '/') THEN
    RAISE EXCEPTION 'O caminho do PDF não pertence ao usuário e projeto informados.';
  END IF;

  -- Os projetos ficam no JSON workspace. Confirma que o projeto pertence
  -- ao usuário autenticado antes de criar ou substituir o conteúdo.
  IF NOT EXISTS (
    SELECT 1
    FROM public.user_workspaces uw
    WHERE uw.user_id = v_user_id
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          COALESCE((uw.workspace::jsonb)->'projects', '[]'::jsonb)
        ) AS project_row(value)
        WHERE project_row.value->>'id' = p_project_id
      )
  ) THEN
    RAISE EXCEPTION 'O projeto não pertence ao usuário autenticado ou ainda não foi sincronizado.';
  END IF;

  INSERT INTO public.project_syllabi AS current_syllabus (
    project_id,
    user_id,
    source_filename,
    source_storage_path,
    extraction_status,
    total_items
  ) VALUES (
    p_project_id,
    v_user_id,
    p_source_filename,
    p_source_storage_path,
    CASE WHEN COALESCE(p_needs_review, false) THEN 'needs_review' ELSE 'ready' END,
    0
  )
  ON CONFLICT (user_id, project_id)
  DO UPDATE SET
    source_filename = EXCLUDED.source_filename,
    source_storage_path = EXCLUDED.source_storage_path,
    extraction_status = EXCLUDED.extraction_status,
    total_items = 0,
    updated_at = now()
  RETURNING current_syllabus.id INTO v_syllabus_id;

  -- A substituição inteira acontece na mesma transação. Se qualquer inserção
  -- falhar, o PostgreSQL desfaz também a exclusão e mantém a versão anterior.
  DELETE FROM public.syllabus_subjects
  WHERE syllabus_subjects.syllabus_id = v_syllabus_id
    AND syllabus_subjects.user_id = v_user_id;

  FOR v_subject IN SELECT value FROM jsonb_array_elements(p_subjects)
  LOOP
    v_subject_title := NULLIF(BTRIM(v_subject->>'title'), '');
    IF v_subject_title IS NULL THEN
      RAISE EXCEPTION 'Foi encontrada uma disciplina sem título.';
    END IF;

    INSERT INTO public.syllabus_subjects (
      syllabus_id,
      user_id,
      title,
      sort_order
    ) VALUES (
      v_syllabus_id,
      v_user_id,
      v_subject_title,
      v_subject_order
    )
    RETURNING id INTO v_subject_id;

    v_total := v_total + app_private.insert_syllabus_item_tree(
      v_syllabus_id,
      v_subject_id,
      v_user_id,
      NULL,
      v_subject->'items',
      0
    );
    IF v_total > 10000 THEN
      RAISE EXCEPTION 'O edital excede o limite de 10000 itens.';
    END IF;

    v_subject_order := v_subject_order + 1;
  END LOOP;

  IF v_total = 0 THEN
    RAISE EXCEPTION 'Nenhum assunto válido foi encontrado no conteúdo programático.';
  END IF;

  UPDATE public.project_syllabi
  SET total_items = v_total,
      updated_at = now()
  WHERE id = v_syllabus_id
    AND user_id = v_user_id;

  RETURN QUERY SELECT v_syllabus_id, v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.save_project_syllabus(text, text, text, jsonb, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_project_syllabus(text, text, text, jsonb, boolean)
  TO authenticated;

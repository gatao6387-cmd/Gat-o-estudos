import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const MAX_PDF_BYTES = 20 * 1024 * 1024;
const MAX_ITEMS = 10000;

interface RawItem {
  code?: string | null;
  title: string;
  children?: RawItem[];
}

interface RawSubject {
  title: string;
  items: RawItem[];
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function buildItemSchema(depth: number): Record<string, unknown> {
  const properties: Record<string, unknown> = {
    code: { type: "STRING", nullable: true },
    title: { type: "STRING" },
  };
  if (depth > 0) {
    properties.children = {
      type: "ARRAY",
      items: buildItemSchema(depth - 1),
    };
  }
  return { type: "OBJECT", properties, required: ["title"] };
}

function normalizeAndCountItems(items: unknown, counter: { value: number }): RawItem[] {
  if (!Array.isArray(items)) return [];
  return items.map((raw) => {
    if (!raw || typeof raw !== "object") throw new Error("A extração retornou um item inválido.");
    const row = raw as Record<string, unknown>;
    const title = typeof row.title === "string" ? row.title.trim() : "";
    if (!title) throw new Error("A extração retornou um assunto sem título.");
    counter.value += 1;
    if (counter.value > MAX_ITEMS) throw new Error("O edital contém itens demais para processar com segurança.");
    const code = typeof row.code === "string" && row.code.trim() ? row.code.trim() : null;
    return {
      code,
      title,
      children: normalizeAndCountItems(row.children, counter),
    };
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Sem autorização." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!supabaseUrl || !anonKey) throw new Error("Configuração do Supabase incompleta.");
    if (!geminiKey) throw new Error("Secret GEMINI_API_KEY não configurado nas Edge Functions.");

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) return jsonResponse({ error: "Usuário inválido ou sessão expirada." }, 401);

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Corpo da requisição inválido." }, 400);
    }

    const projectId = typeof body.projectId === "string" ? body.projectId.trim() : "";
    const storagePath = typeof body.storagePath === "string" ? body.storagePath : "";
    const filename = typeof body.filename === "string" ? body.filename.slice(0, 255) : null;

    if (!projectId || !storagePath || !storagePath.startsWith(`${user.id}/${projectId}/`) || storagePath.includes("..")) {
      return jsonResponse({ error: "Caminho ou projeto inválido." }, 400);
    }

    const { data: workspaceRow, error: workspaceError } = await supabase
      .from("user_workspaces")
      .select("workspace")
      .eq("user_id", user.id)
      .maybeSingle();
    if (workspaceError) return jsonResponse({ error: "Não foi possível validar o projeto do usuário." }, 400);
    const projects = Array.isArray(workspaceRow?.workspace?.projects) ? workspaceRow.workspace.projects : [];
    if (!projects.some((project: { id?: unknown }) => String(project?.id ?? "") === projectId)) {
      return jsonResponse({ error: "O projeto informado não pertence à sua conta ou ainda não foi sincronizado." }, 403);
    }

    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from("editais")
      .download(storagePath);
    if (downloadError || !fileBlob) {
      return jsonResponse({ error: "Não foi possível baixar o PDF enviado." }, 400);
    }
    if (fileBlob.size <= 0 || fileBlob.size > MAX_PDF_BYTES) {
      return jsonResponse({ error: "O PDF deve possuir conteúdo e ter no máximo 20 MB." }, 413);
    }

    const bytes = new Uint8Array(await fileBlob.arrayBuffer());
    const pdfHeader = new TextDecoder().decode(bytes.subarray(0, 5));
    if (pdfHeader !== "%PDF-") {
      return jsonResponse({ error: "O arquivo enviado não parece ser um PDF válido." }, 415);
    }

    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    }
    const base64Pdf = btoa(binary);

    const prompt = `Analise o edital PDF anexado e extraia SOMENTE o conteúdo programático.

REGRAS OBRIGATÓRIAS:
- Transcreva os títulos literalmente, sem resumir, simplificar, corrigir ou reescrever.
- Não invente disciplinas, assuntos, códigos ou subtópicos.
- Preserve a ordem original das disciplinas e dos itens.
- Preserve códigos, numeração, letras, pontuação e hierarquia.
- Organize cada disciplina em subjects; os assuntos em items; os subtópicos em children. Se houver níveis adicionais, continue usando children.
- Não transforme texto de atribuições, requisitos, etapas de prova ou bibliografia em assuntos, a menos que estejam dentro do conteúdo programático.
- Se houver ambiguidade, baixa legibilidade, páginas ausentes ou dúvida sobre a hierarquia, preencha needs_review=true e explique em warnings.
- Se não conseguir identificar com segurança o conteúdo programático, retorne subjects=[] e error="unreadable".
- Não omita páginas do conteúdo programático.

Retorne JSON conforme o esquema solicitado.`;

    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [
              { inline_data: { mime_type: "application/pdf", data: base64Pdf } },
              { text: prompt },
            ],
          }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 65536,
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                error: { type: "STRING", nullable: true },
                needs_review: { type: "BOOLEAN" },
                warnings: { type: "ARRAY", items: { type: "STRING" } },
                subjects: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      title: { type: "STRING" },
                      items: { type: "ARRAY", items: buildItemSchema(6) },
                    },
                    required: ["title", "items"],
                  },
                },
              },
              required: ["subjects"],
            },
          },
        }),
      },
    );

    const geminiJson = await geminiResponse.json().catch(() => null);
    if (!geminiResponse.ok) {
      const providerMessage = geminiJson?.error?.message;
      console.error("Gemini API error:", geminiResponse.status, providerMessage || "sem detalhes");
      return jsonResponse({ error: "O Gemini não conseguiu processar o PDF. Verifique a chave da API e tente novamente." }, 502);
    }

    const candidate = geminiJson?.candidates?.[0];
    if (candidate?.finishReason === "MAX_TOKENS") {
      return jsonResponse({ error: "O conteúdo do edital é muito extenso para uma única extração. Divida o PDF ou tente uma versão menor." }, 422);
    }

    const rawText = (candidate?.content?.parts || [])
      .map((part: { text?: string }) => typeof part.text === "string" ? part.text : "")
      .join("")
      .trim();
    if (!rawText) {
      console.error("Gemini sem conteúdo estruturado:", JSON.stringify(geminiJson?.promptFeedback || {}));
      return jsonResponse({ error: "O Gemini não retornou conteúdo programático. Confira se o PDF contém o anexo do edital." }, 422);
    }

    let parsed: {
      error?: string | null;
      needs_review?: boolean;
      warnings?: string[];
      subjects?: RawSubject[];
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return jsonResponse({ error: "A resposta do Gemini veio incompleta ou inválida. Tente novamente com o PDF original." }, 422);
    }

    if (parsed.error || !Array.isArray(parsed.subjects) || parsed.subjects.length === 0) {
      return jsonResponse({ error: "Não foi possível identificar o conteúdo programático com segurança. Nenhuma lista foi substituída." }, 422);
    }

    const counter = { value: 0 };
    const normalizedSubjects = parsed.subjects.map((subject) => {
      if (!subject || typeof subject.title !== "string" || !subject.title.trim()) {
        throw new Error("A extração retornou uma disciplina sem título.");
      }
      return {
        title: subject.title.trim(),
        items: normalizeAndCountItems(subject.items, counter),
      };
    });

    if (!counter.value) {
      return jsonResponse({ error: "Nenhum assunto foi identificado no PDF. Nenhuma lista foi substituída." }, 422);
    }

    const warnings = Array.isArray(parsed.warnings)
      ? parsed.warnings.filter((value) => typeof value === "string").slice(0, 20)
      : [];
    const needsReview = Boolean(parsed.needs_review) || warnings.length > 0;

    const { data: saved, error: saveError } = await supabase.rpc("save_project_syllabus", {
      p_project_id: projectId,
      p_source_filename: filename,
      p_source_storage_path: storagePath,
      p_subjects: normalizedSubjects,
      p_needs_review: needsReview,
    });

    if (saveError) {
      console.error("Erro ao salvar conteúdo programático:", saveError);
      return jsonResponse({ error: saveError.message || "Não foi possível salvar o conteúdo programático." }, 400);
    }

    const result = Array.isArray(saved) ? saved[0] : saved;
    if (!result?.syllabus_id || Number(result.total_items) !== counter.value) {
      console.error("Retorno inesperado ao salvar conteúdo programático:", saved);
      return jsonResponse({ error: "O conteúdo foi processado, mas a confirmação do salvamento falhou. Abra o projeto e confira antes de reenviar." }, 500);
    }

    return jsonResponse({
      ok: true,
      syllabusId: result.syllabus_id,
      totalItems: Number(result.total_items),
      extractionStatus: needsReview ? "needs_review" : "ready",
      warnings,
    });
  } catch (error) {
    console.error("extract-syllabus:", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro inesperado ao processar o edital." }, 500);
  }
});

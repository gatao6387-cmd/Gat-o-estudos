// syllabus-ui.js
export function mountSyllabusModalStyles() {
  if (document.getElementById("syllabus-styles")) return;
  const style = document.createElement("style");
  style.id = "syllabus-styles";
  style.textContent = `
    .syl-backdrop{position:fixed;inset:0;background:rgba(2,6,23,.82);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px}
    .syl-modal{width:100%;max-width:860px;max-height:88vh;background:#0b1220;border:1px solid #1e293b;border-radius:16px;color:#e2e8f0;display:flex;flex-direction:column;overflow:hidden}
    .syl-header{padding:20px;border-bottom:1px solid #1e293b}
    .syl-body{padding:20px;overflow-y:auto;display:flex;flex-direction:column;gap:16px}
    .syl-subject{background:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:14px}
    .syl-bar{height:10px;background:#1e293b;border-radius:999px;overflow:hidden;margin:8px 0}
    .syl-bar>span{display:block;height:100%;background:#22c55e;transition:width .2s ease}
    .syl-item{display:flex;gap:10px;align-items:flex-start;padding:6px 0}
    .syl-item.child{margin-left:24px;font-size:.94em}
    .syl-item.done .syl-title{color:#4ade80;text-decoration:line-through}
    .syl-btn{background:#14532d;color:#dcfce7;border:1px solid #22c55e;border-radius:8px;padding:8px 12px;cursor:pointer;font-weight:600}
  `;
  document.head.appendChild(style);
}

export async function uploadAndExtractSyllabus({ supabase, projectId, file }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Usuário não autenticado.");

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `${user.id}/${projectId}/${Date.now()}-${safeName}`;

  const { error: upErr } = await supabase.storage.from("editais").upload(storagePath, file, {
    contentType: "application/pdf",
    upsert: false,
  });
  if (upErr) throw upErr;

  const { data, error } = await supabase.functions.invoke("extract-syllabus", {
    body: { projectId, storagePath, filename: file.name },
  });
  if (error || !data?.ok) {
    throw new Error(data?.error || error?.message || "Falha ao extrair edital.");
  }
  return data;
}

export async function getReadySyllabusProjectIds(supabase) {
  const { data, error } = await supabase
    .from("project_syllabi")
    .select("project_id, extraction_status")
    .eq("extraction_status", "ready");
  if (error) return new Set();
  return new Set((data || []).map((row) => String(row.project_id)));
}

export async function openSyllabusModal({ supabase, projectId, projectTitle }) {
  mountSyllabusModalStyles();

  const { data: syllabus } = await supabase
    .from("project_syllabi")
    .select("*")
    .eq("project_id", String(projectId))
    .maybeSingle();

  if (!syllabus || syllabus.extraction_status === "failed") {
    alert("Este projeto ainda não possui um conteúdo programático válido.");
    return;
  }

  const [{ data: subjects }, { data: items }] = await Promise.all([
    supabase.from("syllabus_subjects").select("*").eq("syllabus_id", syllabus.id).order("sort_order"),
    supabase.from("syllabus_items").select("*").eq("syllabus_id", syllabus.id).order("sort_order"),
  ]);

  const safeSubjects = subjects || [];
  const safeItems = items || [];

  const backdrop = document.createElement("div");
  backdrop.className = "syl-backdrop";

  const render = () => {
    const total = safeItems.length;
    const done = safeItems.filter((i) => i.is_completed).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    backdrop.innerHTML = `
      <div class="syl-modal">
        <div class="syl-header">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px">
            <div>
              <h2 style="margin:0">Conteúdo programático</h2>
              <small style="color:#94a3b8">${projectTitle || ""}</small>
            </div>
            <button type="button" data-close class="syl-btn" style="background:#1e293b;border-color:#334155">Fechar</button>
          </div>
          <div style="margin-top:12px">Progresso geral: <strong>${pct}%</strong> — ${done} de ${total} assuntos concluídos</div>
          <div class="syl-bar"><span style="width:${pct}%"></span></div>
        </div>
        <div class="syl-body">
          ${safeSubjects.map((subj) => {
            const sItems = safeItems.filter((i) => i.subject_id === subj.id);
            const sDone = sItems.filter((i) => i.is_completed).length;
            const sPct = sItems.length ? Math.round((sDone / sItems.length) * 100) : 0;
            return `
              <section class="syl-subject">
                <strong>${subj.title}</strong>
                <div style="font-size:.9em;color:#94a3b8">Progresso: ${sPct}% (${sDone} de ${sItems.length})</div>
                <div class="syl-bar"><span style="width:${sPct}%"></span></div>
                ${sItems.map((item) => `
                  <label class="syl-item ${item.parent_id ? "child" : ""} ${item.is_completed ? "done" : ""}">
                    <input type="checkbox" data-id="${item.id}" ${item.is_completed ? "checked" : ""} />
                    <span class="syl-title">${item.code ? `${item.code} ` : ""}${item.title}</span>
                  </label>
                `).join("")}
              </section>
            `;
          }).join("")}
        </div>
      </div>
    `;

    backdrop.querySelector("[data-close]").onclick = () => backdrop.remove();
    backdrop.querySelectorAll('input[type="checkbox"]').forEach((chk) => {
      chk.onchange = async () => {
        const id = chk.dataset.id;
        const checked = chk.checked;
        const target = safeItems.find((i) => i.id === id);
        if (!target) return;

        target.is_completed = checked;
        target.completed_at = checked ? new Date().toISOString() : null;
        render();

        const { error } = await supabase
          .from("syllabus_items")
          .update({ is_completed: checked, completed_at: target.completed_at })
          .eq("id", id);

        if (error) {
          target.is_completed = !checked;
          render();
          alert("Erro ao salvar progresso no Supabase.");
        }
      };
    });
  };

  render();
  document.body.appendChild(backdrop);
}

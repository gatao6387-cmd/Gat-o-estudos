// Conteúdo programático — Gatao Estudos

const MAX_SYLLABUS_PDF_BYTES = 20 * 1024 * 1024;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

export function mountSyllabusModalStyles() {
  if (document.getElementById('syllabus-styles')) return;
  const style = document.createElement('style');
  style.id = 'syllabus-styles';
  style.textContent = `
    .syl-backdrop{position:fixed;inset:0;background:rgba(2,6,23,.84);backdrop-filter:blur(7px);display:flex;align-items:center;justify-content:center;z-index:9999;padding:12px}
    .syl-modal{width:100%;max-width:880px;max-height:92vh;background:#0b1220;border:1px solid #26364c;border-radius:18px;color:#e2e8f0;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 80px #0009}
    .syl-header{padding:18px 20px 14px;border-bottom:1px solid #26364c;background:#0d1727}
    .syl-header-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
    .syl-header h2{margin:0;font-size:21px;color:#f8fafc}
    .syl-project-name{display:block;margin-top:4px;color:#94a3b8;font-size:13px;overflow-wrap:anywhere}
    .syl-overall{margin-top:15px;display:flex;justify-content:space-between;gap:10px;align-items:baseline;flex-wrap:wrap;font-size:14px}
    .syl-overall strong{font-size:22px;color:#4ade80}
    .syl-bar{height:10px;background:#1e293b;border-radius:999px;overflow:hidden;margin:8px 0}
    .syl-bar>span{display:block;height:100%;background:linear-gradient(90deg,#16a34a,#4ade80);border-radius:999px;transition:width .2s ease}
    .syl-total{color:#94a3b8;font-size:12px}
    .syl-review{margin-top:12px;padding:9px 11px;border:1px solid #a16207;background:#42200655;color:#fde68a;border-radius:9px;font-size:12px;line-height:1.45}
    .syl-body{padding:16px 20px 20px;overflow-y:auto;display:flex;flex-direction:column;gap:13px;overscroll-behavior:contain}
    .syl-subject{background:#0f172a;border:1px solid #26364c;border-radius:13px;padding:0;overflow:hidden;transition:border-color .18s ease,background .18s ease}
    .syl-subject.is-open{border-color:#36516b;background:#101b2d}
    .syl-subject-toggle{display:block;width:100%;padding:14px;background:transparent;border:0;color:inherit;text-align:left;cursor:pointer}
    .syl-subject-toggle:hover{background:#162338}
    .syl-subject-toggle:focus-visible{outline:2px solid #4ade80;outline-offset:-3px;border-radius:12px}
    .syl-subject-head{display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}
    .syl-subject-title{font-size:15px;font-weight:750;color:#f1f5f9;overflow-wrap:anywhere;min-width:0}
    .syl-subject-meta{display:flex;align-items:center;gap:9px;white-space:nowrap;margin-left:auto}
    .syl-subject-pct{font-size:13px;font-weight:800;color:#4ade80;font-variant-numeric:tabular-nums}
    .syl-subject-count{font-size:11px;color:#94a3b8}
    .syl-subject-chevron{display:inline-block;color:#94a3b8;font-size:18px;line-height:1;transition:transform .18s ease}
    .syl-subject.is-open .syl-subject-chevron{transform:rotate(180deg)}
    .syl-subject-progress{height:7px;background:#1e293b;border-radius:999px;overflow:hidden;margin-top:12px}
    .syl-subject-progress>span{display:block;height:100%;background:linear-gradient(90deg,#16a34a,#4ade80);border-radius:999px;transition:width .2s ease}
    .syl-subject-panel{border-top:1px solid #26364c;padding:8px 14px 12px}
    .syl-subject-panel[hidden]{display:none}
    .syl-item{display:flex;gap:10px;align-items:flex-start;padding:7px 0;color:#dbe5f1;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
    .syl-item.child{padding-top:5px;padding-bottom:5px}
    .syl-item input{flex:0 0 auto;width:17px;height:17px;margin:1px 0 0;accent-color:#22c55e;cursor:pointer}
    .syl-item input:disabled{cursor:wait;opacity:.6}
    .syl-item.done .syl-title{color:#4ade80;text-decoration:line-through;text-decoration-thickness:1px}
    .syl-title{min-width:0;white-space:pre-wrap}
    .syl-empty{padding:20px;text-align:center;color:#94a3b8;background:#0f172a;border:1px dashed #334155;border-radius:12px}
    .syl-btn{background:#14532d;color:#dcfce7;border:1px solid #22c55e;border-radius:9px;padding:8px 12px;cursor:pointer;font-weight:650;min-height:38px}
    .syl-btn.secondary{background:#1e293b;border-color:#475569;color:#e2e8f0}
    @media(max-width:600px){.syl-backdrop{padding:7px}.syl-modal{max-height:96vh;border-radius:14px}.syl-header{padding:14px}.syl-body{padding:12px;gap:10px}.syl-subject{padding:11px}.syl-header h2{font-size:18px}.syl-item{font-size:12px}}
  `;
  document.head.appendChild(style);
}

export async function uploadAndExtractSyllabus({ supabase, projectId, file }) {
  if (!supabase) throw new Error('Conexão com o Supabase indisponível.');
  if (!projectId) throw new Error('Projeto não identificado.');
  if (!file) throw new Error('Selecione o PDF do edital.');
  if (file.size > MAX_SYLLABUS_PDF_BYTES) throw new Error('O PDF deve ter no máximo 20 MB.');
  if ((file.type && !['application/pdf', 'application/octet-stream'].includes(file.type)) || !file.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Selecione um arquivo PDF válido.');
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('Usuário não autenticado. Entre novamente.');

  const { data: previous, error: previousError } = await supabase
    .from('project_syllabi')
    .select('source_storage_path')
    .eq('project_id', String(projectId))
    .eq('user_id', user.id)
    .maybeSingle();
  if (previousError) throw previousError;

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120) || 'edital.pdf';
  const storagePath = `${user.id}/${projectId}/${Date.now()}-${safeName}`;
  const { error: uploadError } = await supabase.storage.from('editais').upload(storagePath, file, {
    contentType: 'application/pdf',
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { data, error: functionError } = await supabase.functions.invoke('extract-syllabus', {
    body: { projectId: String(projectId), storagePath, filename: file.name },
  });

  if (functionError || !data?.ok) {
    // Confere o banco antes de limpar: a Edge Function pode ter concluído o
    // salvamento e a resposta ter sido perdida durante a conexão.
    const { data: persisted } = await supabase
      .from('project_syllabi')
      .select('id, source_storage_path, total_items, extraction_status')
      .eq('project_id', String(projectId))
      .eq('user_id', user.id)
      .maybeSingle();

    if (persisted?.source_storage_path === storagePath) {
      data = {
        ok: true,
        syllabusId: persisted.id,
        totalItems: persisted.total_items,
        extractionStatus: persisted.extraction_status,
        recoveredAfterNetworkError: true,
      };
    } else {
      const { error: cleanupError } = await supabase.storage.from('editais').remove([storagePath]);
      if (cleanupError) console.warn('Não foi possível limpar o PDF não processado:', cleanupError);
      throw new Error(data?.error || functionError?.message || 'Falha ao extrair o edital.');
    }
  }

  // Remove o PDF anterior somente depois que o novo conteúdo foi salvo com sucesso.
  const oldPath = previous?.source_storage_path;
  if (oldPath && oldPath !== storagePath && oldPath.startsWith(`${user.id}/`)) {
    const { error: removeError } = await supabase.storage.from('editais').remove([oldPath]);
    if (removeError) console.warn('Não foi possível remover o PDF anterior do edital:', removeError);
  }

  return data;
}

export async function getReadySyllabusProjectIds(supabase) {
  const { data, error } = await supabase
    .from('project_syllabi')
    .select('project_id')
    .eq('extraction_status', 'ready');
  if (error) throw error;
  return new Set((data || []).map((row) => String(row.project_id)));
}

export async function getSyllabusInfo({ supabase, projectId }) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('Usuário não autenticado.');
  const { data, error } = await supabase
    .from('project_syllabi')
    .select('id, source_filename, extraction_status, total_items, updated_at')
    .eq('project_id', String(projectId))
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function openSyllabusModal({ supabase, projectId, projectTitle }) {
  mountSyllabusModalStyles();

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    alert('Sua sessão expirou. Entre novamente para acessar o conteúdo programático.');
    return;
  }

  const { data: syllabus, error: syllabusError } = await supabase
    .from('project_syllabi')
    .select('*')
    .eq('project_id', String(projectId))
    .eq('user_id', user.id)
    .maybeSingle();

  if (syllabusError) {
    alert(`Não foi possível consultar o conteúdo programático: ${syllabusError.message}`);
    return;
  }
  if (!syllabus || syllabus.extraction_status === 'failed') {
    alert('Este projeto ainda não possui um conteúdo programático válido. Edite o projeto e envie o PDF do edital no campo exclusivo.');
    return;
  }

  const [subjectResult, itemResult] = await Promise.all([
    supabase.from('syllabus_subjects').select('*').eq('syllabus_id', syllabus.id).eq('user_id', user.id).order('sort_order'),
    supabase.from('syllabus_items').select('*').eq('syllabus_id', syllabus.id).eq('user_id', user.id).order('sort_order'),
  ]);

  if (subjectResult.error || itemResult.error) {
    alert(`Não foi possível carregar as listas: ${(subjectResult.error || itemResult.error).message}`);
    return;
  }

  const safeSubjects = subjectResult.data || [];
  const safeItems = itemResult.data || [];
  if (!safeSubjects.length || !safeItems.length) {
    alert('O edital está cadastrado, mas não há assuntos disponíveis. Tente enviar o PDF novamente.');
    return;
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'syl-backdrop';
  backdrop.setAttribute('role', 'presentation');

  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
  };
  const onKeyDown = (event) => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKeyDown);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });

  const itemsBySubject = new Map();
  for (const item of safeItems) {
    if (!itemsBySubject.has(item.subject_id)) itemsBySubject.set(item.subject_id, []);
    itemsBySubject.get(item.subject_id).push(item);
  }

  const renderItemTree = (subjectItems, parentId = '', depth = 0) => {
    const childrenByParent = renderItemTree._children;
    const children = childrenByParent.get(parentId) || [];
    return children.map((item) => {
      const completed = Boolean(item.is_completed);
      const code = item.code ? `${escapeHtml(item.code)} ` : '';
      const margin = Math.min(depth, 6) * 19;
      return `
        <label class="syl-item ${completed ? 'done' : ''}" style="margin-left:${margin}px">
          <input type="checkbox" data-id="${escapeHtml(item.id)}" ${completed ? 'checked' : ''} aria-label="Marcar ${escapeHtml(item.title)} como concluído" />
          <span class="syl-title">${code}${escapeHtml(item.title)}</span>
        </label>
        ${renderItemTree(subjectItems, item.id, depth + 1)}
      `;
    }).join('');
  };

  // As matérias começam recolhidas. A seleção permanece durante as atualizações
  // de progresso para que marcar um assunto não feche a matéria aberta.
  const openSubjects = new Set();

  const render = () => {
    const total = safeItems.length;
    const done = safeItems.filter((item) => item.is_completed).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    backdrop.innerHTML = `
      <section class="syl-modal" role="dialog" aria-modal="true" aria-labelledby="syl-modal-title">
        <header class="syl-header">
          <div class="syl-header-top">
            <div>
              <h2 id="syl-modal-title">Conteúdo programático</h2>
              <span class="syl-project-name">${escapeHtml(projectTitle || '')}</span>
            </div>
            <button type="button" data-close class="syl-btn secondary">Fechar</button>
          </div>
          <div class="syl-overall">
            <span>Progresso geral</span>
            <strong>${pct}%</strong>
          </div>
          <div class="syl-bar" role="progressbar" aria-label="Progresso geral" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
          <div class="syl-total">${done} de ${total} itens concluídos</div>
          ${syllabus.extraction_status === 'needs_review' ? '<div class="syl-review">A extração foi concluída, mas precisa de conferência. Compare as disciplinas e os assuntos com o PDF original para garantir que nenhum item tenha sido omitido.</div>' : ''}
        </header>
        <div class="syl-body">
          ${safeSubjects.map((subject) => {
            const subjectItems = itemsBySubject.get(subject.id) || [];
            const childrenByParent = new Map();
            for (const item of subjectItems) {
              const parentKey = item.parent_id || '';
              if (!childrenByParent.has(parentKey)) childrenByParent.set(parentKey, []);
              childrenByParent.get(parentKey).push(item);
            }
            for (const siblings of childrenByParent.values()) siblings.sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
            renderItemTree._children = childrenByParent;
            const subjectDone = subjectItems.filter((item) => item.is_completed).length;
            const subjectPct = subjectItems.length ? Math.round((subjectDone / subjectItems.length) * 100) : 0;
            const subjectKey = String(subject.id);
            const isOpen = openSubjects.has(subjectKey);
            const panelId = `syl-panel-${subjectKey.replace(/[^a-zA-Z0-9_-]/g, '')}`;
            return `
              <section class="syl-subject ${isOpen ? 'is-open' : ''}">
                <button type="button" class="syl-subject-toggle" data-subject-toggle="${escapeHtml(subjectKey)}" aria-expanded="${isOpen}" aria-controls="${panelId}">
                  <span class="syl-subject-head">
                    <span class="syl-subject-title">${escapeHtml(subject.title)}</span>
                    <span class="syl-subject-meta">
                      <span class="syl-subject-pct">${subjectPct}%</span>
                      <span class="syl-subject-count">${subjectDone}/${subjectItems.length} concluídos</span>
                      <span class="syl-subject-chevron" aria-hidden="true">⌄</span>
                    </span>
                  </span>
                  <span class="syl-subject-progress" role="progressbar" aria-label="Progresso de ${escapeHtml(subject.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${subjectPct}"><span style="width:${subjectPct}%"></span></span>
                </button>
                <div class="syl-subject-panel" id="${panelId}" ${isOpen ? '' : 'hidden'}>
                  ${renderItemTree(subjectItems)}
                </div>
              </section>
            `;
          }).join('')}
        </div>
      </section>
    `;

    backdrop.querySelector('[data-close]').onclick = close;
    backdrop.querySelectorAll('[data-subject-toggle]').forEach((toggle) => {
      toggle.onclick = () => {
        const subjectKey = toggle.dataset.subjectToggle;
        if (openSubjects.has(subjectKey)) openSubjects.delete(subjectKey);
        else openSubjects.add(subjectKey);
        render();
      };
    });
    backdrop.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
      checkbox.onchange = async () => {
        const itemId = checkbox.dataset.id;
        const checked = checkbox.checked;
        const target = safeItems.find((item) => item.id === itemId);
        if (!target) return;

        checkbox.disabled = true;
        const completedAt = checked ? new Date().toISOString() : null;
        const { data, error } = await supabase
          .from('syllabus_items')
          .update({ is_completed: checked, completed_at: completedAt })
          .eq('id', itemId)
          .eq('syllabus_id', syllabus.id)
          .eq('user_id', user.id)
          .select('id')
          .maybeSingle();

        if (error || !data) {
          checkbox.checked = !checked;
          checkbox.disabled = false;
          alert(`Não foi possível salvar esta marcação: ${error?.message || 'registro não encontrado'}`);
          return;
        }

        target.is_completed = checked;
        target.completed_at = completedAt;
        render();
      };
    });
  };

  render();
  document.body.appendChild(backdrop);
}

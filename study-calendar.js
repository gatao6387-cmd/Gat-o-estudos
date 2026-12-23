/* Calendário de atividade de estudos — usa os registros já existentes em db.logs. */
(function () {
  'use strict';

  const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const MONTHS = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
  ];
  const pad = (n) => String(n).padStart(2, '0');
  const dateKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const dateFromKey = (key) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : null;
  };
  const minutesOf = (log) => Math.max(0, Number(log?.hours || 0) * 60 + Number(log?.minutes || 0));
  const formatTime = (minutes) => {
    const value = Math.max(0, Math.round(minutes));
    const h = Math.floor(value / 60);
    const m = value % 60;
    return h ? `${h}h${m ? ` ${m}min` : ''}` : `${m}min`;
  };
  const formatDate = (key) => {
    const date = dateFromKey(key);
    return date ? date.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) : key;
  };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function aggregateLogs(logs) {
    const byDate = new Map();
    for (const log of Array.isArray(logs) ? logs : []) {
      if (!dateFromKey(log?.date)) continue;
      const key = log.date;
      const entry = byDate.get(key) || { minutes: 0, logs: [] };
      entry.minutes += minutesOf(log);
      entry.logs.push(log);
      byDate.set(key, entry);
    }
    return byDate;
  }

  function intensity(minutes) {
    if (minutes <= 0) return 0;
    if (minutes < 30) return 1;
    if (minutes < 60) return 2;
    if (minutes < 120) return 3;
    return 4;
  }

  function monthRange(logs) {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() - 24, 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 12, 1);
    for (const log of Array.isArray(logs) ? logs : []) {
      const date = dateFromKey(log?.date);
      if (date && date < first) first.setFullYear(date.getFullYear(), date.getMonth(), 1);
    }
    return { first, last, currentIndex: (now.getFullYear() - first.getFullYear()) * 12 + now.getMonth() - first.getMonth() };
  }

  function monthCard(year, month, totals) {
    const firstDate = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const offset = (firstDate.getDay() + 6) % 7; // semana começa na segunda-feira
    const monthPrefix = `${year}-${pad(month + 1)}-`;
    let monthMinutes = 0;
    for (const [key, value] of totals) if (key.startsWith(monthPrefix)) monthMinutes += value.minutes;

    let cells = '';
    for (let i = 0; i < 42; i++) {
      const day = i - offset + 1;
      if (day < 1 || day > daysInMonth) {
        cells += '<span class="study-day-empty" aria-hidden="true"></span>';
        continue;
      }
      const date = new Date(year, month, day, 12);
      const key = dateKey(date);
      const record = totals.get(key);
      const minutes = record?.minutes || 0;
      const level = intensity(minutes);
      const isToday = key === dateKey(new Date());
      const isFuture = date > new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate(), 23, 59, 59);
      const label = `${formatDate(key)} — ${minutes ? formatTime(minutes) : 'sem estudo registrado'}`;
      cells += `<button type="button" class="study-day${isToday ? ' today' : ''}${isFuture ? ' future' : ''}" data-level="${level}" data-study-day="${key}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${day}</button>`;
    }

    return `<article class="study-month" data-month="${year}-${pad(month + 1)}">
      <div class="study-month-head"><strong>${MONTHS[month]} de ${year}</strong><span>${monthMinutes ? formatTime(monthMinutes) : '0min'}</span></div>
      <div class="study-weekdays">${WEEKDAYS.map((day) => `<span>${day}</span>`).join('')}</div>
      <div class="study-days">${cells}</div>
    </article>`;
  }

  function createStudyCalendar(logs, onDayClick) {
    const totals = aggregateLogs(logs);
    const { first, last, currentIndex } = monthRange(logs);
    const months = [];
    const cursor = new Date(first.getFullYear(), first.getMonth(), 1);
    while (cursor <= last) {
      months.push(monthCard(cursor.getFullYear(), cursor.getMonth(), totals));
      cursor.setMonth(cursor.getMonth() + 1);
    }

    const totalMinutes = [...totals.values()].reduce((sum, item) => sum + item.minutes, 0);
    const root = document.createElement('section');
    root.className = 'panel study-calendar-panel';
    root.innerHTML = `
      <div class="study-calendar-head">
        <div class="study-calendar-title">
          <h3>Calendário de estudos</h3>
          <p>Seu histórico diário é preenchido automaticamente conforme você registra seus estudos.</p>
        </div>
        <div class="study-calendar-tools">
          <div class="study-calendar-total"><strong>${formatTime(totalMinutes)}</strong><small>tempo registrado</small></div>
          <button type="button" class="study-calendar-arrow" data-calendar-prev aria-label="Ver meses anteriores" title="Meses anteriores">‹</button>
          <button type="button" class="study-calendar-arrow" data-calendar-next aria-label="Ver próximos meses" title="Próximos meses">›</button>
        </div>
      </div>
      <div class="study-calendar-track" aria-label="Calendários mensais, deslize horizontalmente">${months.join('')}</div>
      <div class="study-calendar-legend"><span>Menos estudo</span><span class="study-legend-scale" aria-label="Escala de tempo estudado"><i></i><i></i><i></i><i></i><i></i></span><span>Mais estudo</span><span>· Toque em um dia para ver os registros</span></div>`;

    const track = root.querySelector('.study-calendar-track');
    const cards = [...track.querySelectorAll('.study-month')];
    const step = () => (cards[0]?.getBoundingClientRect().width || 300) + 14;
    const go = (direction) => track.scrollBy({ left: direction * step(), behavior: 'smooth' });
    root.querySelector('[data-calendar-prev]').addEventListener('click', () => go(-1));
    root.querySelector('[data-calendar-next]').addEventListener('click', () => go(1));
    track.addEventListener('click', (event) => {
      const day = event.target.closest('[data-study-day]');
      if (day && typeof onDayClick === 'function') onDayClick(day.dataset.studyDay);
    });

    requestAnimationFrame(() => {
      const width = step();
      if (window.matchMedia('(max-width: 700px)').matches) {
        const currentCard = cards[currentIndex];
        if (currentCard) track.scrollLeft = Math.max(0, currentCard.offsetLeft - (track.clientWidth - currentCard.offsetWidth) / 2);
      } else {
        track.scrollLeft = Math.max(0, (currentIndex - 1) * width);
      }
    });

    return root;
  }

  window.createStudyCalendar = createStudyCalendar;

  function showStudyDay(dateKey) {
    if (typeof db === 'undefined' || typeof window.openModal !== 'function') return;
    const logs = (db.logs || []).filter((log) => log.date === dateKey);
    const total = logs.reduce((sum, log) => sum + minutesOf(log), 0);
    const entries = logs.map((log) => {
      const project = (db.projects || []).find((item) => item.id === log.projectId);
      const description = log.description ? `<small>${escapeHtml(log.description)}</small>` : '';
      const projectName = project?.name ? ` · ${escapeHtml(project.name)}` : '';
      const edit = log.id ? `<button type="button" class="mini" data-study-edit="${escapeHtml(log.id)}">Editar</button>` : '';
      return `<div class="study-day-entry"><div><b>${escapeHtml(log.subject || 'Estudo')}${projectName}</b>${description}</div><span class="study-day-entry-time">${formatTime(minutesOf(log))}</span>${edit}</div>`;
    }).join('');
    const content = `<div class="study-day-summary"><div><strong>${formatTime(total)}</strong><small>${logs.length ? `${logs.length} registro(s) de estudo` : 'Nenhum estudo registrado nesta data'}</small></div><span>📚</span></div>${entries || '<div class="empty">Quando você registrar um estudo nesta data, ele aparecerá aqui.</div>'}`;
    window.openModal(`Estudos em ${formatDate(dateKey)}`, content, () => {
      document.querySelectorAll('[data-study-edit]').forEach((button) => {
        button.addEventListener('click', () => {
          const id = button.dataset.studyEdit;
          if (typeof window.logForm === 'function') window.logForm(id);
        });
      });
    });
  }

  if (typeof window.renderMetrics === 'function') {
    const previousRenderMetrics = window.renderMetrics;
    window.renderMetrics = function () {
      previousRenderMetrics();
      const oldPanel = [...document.querySelectorAll('#view .panel')].find((panel) =>
        panel.querySelector('h3')?.textContent?.trim().startsWith('Tempo de estudo — últimos 7 dias')
      );
      if (oldPanel) oldPanel.replaceWith(createStudyCalendar(typeof db !== 'undefined' ? db.logs : [], showStudyDay));
    };
  }
})();

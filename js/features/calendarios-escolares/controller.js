import { supabase } from '../../core/supabase.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
}[char]));
const PAGE_WEEKS = 4;

const todayISO = () => {
  const today = new Date();
  return [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
};
const dateLabel = (value, options = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Intl.DateTimeFormat('es-ES', options).format(new Date(`${value}T12:00:00`));
const weekKey = isoDate => {
  const date = new Date(`${isoDate}T12:00:00`);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
};
const addDays = (isoDate, days) => {
  const date = new Date(`${isoDate}T12:00:00`);
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
};
const isRest = match => String(match.opponent_name || '').trim().toLocaleUpperCase('es-ES') === 'DESCANSA';

function gameCard(match) {
  const club = match.teamLabel || 'La Salle Montemolín';
  if (isRest(match)) {
    return `<article class="federated-calendar-rest"><strong>${escapeHtml(club)}</strong><span>Descansa</span><small>${match.jornada ? `Jornada ${escapeHtml(match.jornada)}` : 'Jornada'}</small></article>`;
  }

  const home = match.is_home ? club : match.opponent_name;
  const away = match.is_home ? match.opponent_name : club;
  const round = Number(match.jornada) === 0 ? 'Amistoso' : match.jornada ? `Jornada ${escapeHtml(match.jornada)}` : 'Partido';
  const result = match.home_score !== null && match.away_score !== null
    ? `<b class="federated-calendar-score">${escapeHtml(match.home_score)} - ${escapeHtml(match.away_score)}</b>`
    : '<span class="federated-calendar-pending">Sin resultado</span>';

  return `<article class="federated-calendar-game">
    <div class="federated-calendar-game-date"><small>${round}${match.match_time ? ` · ${escapeHtml(String(match.match_time).slice(0, 5))}` : ''}</small></div>
    <div class="federated-calendar-teams"><strong>${escapeHtml(home)}</strong><span>vs.</span><strong>${escapeHtml(away)}</strong></div>
    <div class="federated-calendar-result">${result}</div>
  </article>`;
}

function groupByDate(matches) {
  const grouped = new Map();
  matches.forEach(match => {
    if (!grouped.has(match.match_date)) grouped.set(match.match_date, []);
    grouped.get(match.match_date).push(match);
  });
  return [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function renderDay(date, matches) {
  const played = matches.filter(match => !isRest(match));
  const rests = matches.filter(isRest);
  const home = played.filter(match => match.is_home);
  const away = played.filter(match => !match.is_home);
  const renderVenue = (label, games, kind) => games.length
    ? `<div class="federated-calendar-venue federated-calendar-venue-${kind}"><h5>${label} <span>${games.length}</span></h5>${games.map(gameCard).join('')}</div>`
    : '';
  const restRows = rests.length
    ? `<div class="federated-calendar-rests"><h5>DESCANSOS <span>${rests.length}</span></h5>${rests.map(match => `<article class="federated-calendar-rest"><div class="federated-calendar-rest-round">${match.jornada ? `Jornada ${escapeHtml(match.jornada)}` : 'Jornada'}</div><div class="federated-calendar-rest-team"><strong>${escapeHtml(match.teamLabel || 'La Salle Montemolín')}</strong><span>Descansa</span></div><div class="federated-calendar-rest-badge">Sin partido</div></article>`).join('')}</div>`
    : '';

  return `<section class="federated-calendar-day"><header><div><h4>${escapeHtml(dateLabel(date))}</h4><span>${home.length} en casa · ${away.length} fuera${rests.length ? ` · ${rests.length} descansos` : ''}</span></div>${home.length > 1 ? '<b class="federated-calendar-conflict">Coincidencia en casa</b>' : ''}</header>${renderVenue('Partidos en casa', home, 'home')}${renderVenue('Partidos fuera', away, 'away')}${restRows}</section>`;
}

function renderNext(container, matches) {
  if (!matches.length) {
    container.innerHTML = '<div class="federated-calendar-empty">No hay próximos partidos.</div>';
    return;
  }
  const groups = groupByDate(matches);
  const conflicts = groups.filter(([, games]) => games.filter(game => !isRest(game) && game.is_home).length > 1).length;
  container.innerHTML = `<div class="federated-calendar-round-title"><h3>Próximos encuentros de los equipos escolares</h3><span>${matches.length} partidos · ${conflicts} fechas con coincidencias en casa</span></div>${groups.map(([date, games]) => renderDay(date, games)).join('')}`;
}

function renderPagedCalendar(container, matches, page = 0) {
  const weeks = new Map();
  matches.forEach(match => {
    const key = weekKey(match.match_date);
    if (!weeks.has(key)) weeks.set(key, []);
    weeks.get(key).push(match);
  });
  const entries = [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_WEEKS));
  const currentPage = Math.min(Math.max(0, page), pages - 1);
  const visibleWeeks = entries.slice(currentPage * PAGE_WEEKS, (currentPage + 1) * PAGE_WEEKS);
  const content = visibleWeeks.map(([start, games]) => {
    const end = addDays(start, 6);
    const homes = games.filter(game => !isRest(game) && game.is_home).length;
    return `<article class="federated-calendar-week"><header class="federated-calendar-week-heading"><div><span>SEMANA</span><h3>${escapeHtml(dateLabel(start, { day: 'numeric', month: 'long' }))} — ${escapeHtml(dateLabel(end, { day: 'numeric', month: 'long', year: 'numeric' }))}</h3></div><div class="federated-calendar-week-count"><strong>${games.length}</strong><span>partidos</span></div>${homes > 1 ? '<b class="federated-calendar-conflict">Varios partidos en casa</b>' : ''}</header>${groupByDate(games).map(([date, dayGames]) => renderDay(date, dayGames)).join('')}</article>`;
  }).join('');

  container.innerHTML = `${content}<nav class="federated-calendar-pagination" aria-label="Paginación del calendario escolar"><button type="button" data-page="${currentPage - 1}" ${currentPage === 0 ? 'disabled' : ''}>← Anterior</button><span>Página ${currentPage + 1} de ${pages} · ${entries.length} semanas</span><button type="button" data-page="${currentPage + 1}" ${currentPage >= pages - 1 ? 'disabled' : ''}>Siguiente →</button></nav>`;
  container.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => renderPagedCalendar(container, matches, Number(button.dataset.page))));
}

export async function initCalendariosEscolares() {
  const status = document.getElementById('schoolCalendarStatus');
  const next = document.getElementById('schoolCalendarNext');
  const all = document.getElementById('schoolCalendarAll');

  try {
    const { data: seasons, error: seasonError } = await supabase.from('seasons')
      .select('id,name,start_year,end_year').eq('is_active', true);
    if (seasonError) throw seasonError;
    const seasonIds = (seasons || []).map(season => season.id);
    if (!seasonIds.length) {
      status.textContent = 'No hay una temporada activa configurada.';
      next.innerHTML = '';
      all.innerHTML = '';
      return;
    }

    const { data: relations, error: relationsError } = await supabase.from('team_seasons')
      .select('id,team_id,season_id,display_name,competition_name').in('season_id', seasonIds);
    if (relationsError) throw relationsError;
    const { data: teams, error: teamsError } = await supabase.from('teams')
      .select('id,name,category').eq('category', 'Escolar');
    if (teamsError) throw teamsError;

    const teamIds = new Set((teams || []).map(team => team.id));
    const relevant = (relations || []).filter(relation => teamIds.has(relation.team_id));
    const teamBySeasonId = new Map(relevant.map(relation => [relation.id, relation]));
    if (!teamBySeasonId.size) {
      status.textContent = 'No hay equipos escolares asociados a la temporada activa.';
      next.innerHTML = '';
      all.innerHTML = '';
      return;
    }

    const { data: rows, error: matchesError } = await supabase.from('matches')
      .select('id,team_season_id,match_date,match_time,opponent_name,is_home,home_score,away_score,jornada,status')
      .in('team_season_id', [...teamBySeasonId.keys()])
      .gte('match_date', todayISO())
      .order('match_date', { ascending: true })
      .order('match_time', { ascending: true });
    if (matchesError) throw matchesError;

    const upcoming = (rows || [])
      .filter(match => match.status !== 'cancelled')
      .map(match => ({ ...match, teamLabel: teamBySeasonId.get(match.team_season_id)?.display_name || 'La Salle Montemolín' }))
      .sort((a, b) => a.match_date.localeCompare(b.match_date) || String(a.match_time || '').localeCompare(String(b.match_time || '')));
    if (!upcoming.length) {
      status.textContent = 'No hay partidos por jugar en los equipos escolares para la temporada activa.';
      next.innerHTML = '';
      all.innerHTML = '';
      return;
    }

    const firstWeek = weekKey(upcoming[0].match_date);
    const nextMatches = upcoming.filter(match => weekKey(match.match_date) === firstWeek);
    const nextIds = new Set(nextMatches.map(match => match.id));
    const remaining = upcoming.filter(match => !nextIds.has(match.id));
    renderNext(next, nextMatches);
    renderPagedCalendar(all, remaining, 0);

    const seasonText = (seasons || []).map(season => season.name || `${season.start_year || ''}/${season.end_year || ''}`).join(', ');
    status.textContent = `Temporada ${seasonText} · ${upcoming.length} partidos futuros · ${relevant.length} equipos escolares`;
  } catch (error) {
    status.textContent = error?.message || 'No se pudieron cargar los calendarios escolares.';
    next.innerHTML = '';
    all.innerHTML = '';
  }
}

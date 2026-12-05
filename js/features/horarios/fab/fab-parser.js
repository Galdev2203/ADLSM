import * as pdfjsLib from 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';

const DATE_RE = /^(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?|(\d{2})-(\d{2})(?:-(\d{2,4}))?)$/;
const TIME_RE = /^(\d{1,2})[:.h](\d{2})$/i;
const DATE_IN_TEXT_RE = /\b(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{2}-\d{2}(?:-\d{2,4})?)\b/;
const TIME_IN_TEXT_RE = /\b(\d{1,2}[:.h]\d{2})\b/i;

function clean(value = '') { return String(value).replace(/\s+/g, ' ').trim(); }
function normaliseDate(day, month, sourceYear = '') { const year = sourceYear ? Number(String(sourceYear).length === 2 ? `20${sourceYear}` : sourceYear) : new Date().getFullYear(); return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`; }
function dateFromMatch(match, sourceYear = '') {
  if (match[1] && match[2] && match[3]) return normaliseDate(match[3], match[2], match[1]);
  if (match[4] && match[5]) return normaliseDate(match[4], match[5], match[6] || sourceYear);
  return normaliseDate(match[7], match[8], match[9] || sourceYear);
}
function isDate(value) { return DATE_RE.test(clean(value)); }
function isTime(value) { return TIME_RE.test(clean(value)); }
function findDateInText(value) { return clean(value).match(DATE_IN_TEXT_RE); }
function findTimeInText(value) { return clean(value).match(TIME_IN_TEXT_RE); }
function normalizeTime(value = '') { const match = clean(value).match(TIME_RE); return match ? `${String(match[1]).padStart(2, '0')}:${match[2]}` : clean(value); }
function dedupeMatches(matches) { const seen = new Set(); return matches.filter(match => { match.time = normalizeTime(match.time); const key = [match.date, match.time, match.homeTeam, match.awayTeam, match.venue, match.status].join('|'); if (seen.has(key)) return false; seen.add(key); return true; }); }
function compact(value) { return clean(value).toUpperCase().replace(/\s+/g, ''); }
function isTableHeader(value) { const text = compact(value); return text.includes('LOCALVISITANTEFECHAHORA') || (text.includes('LOCAL') && text.includes('VISITANTE') && text.includes('FECHA') && text.includes('HORA')); }
function isFooter(value) { const text = compact(value); return text.includes('FEDERACIONARAGONESA') || text.includes('PLAZAHERRERADELOSNAVARROS') || text.includes('HORARIOSJORNADA'); }
function cleanCompetitionHeading(value) { return clean(value).replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/(\d)\s*-\s*(\d)/g, '$1-$2'); }
function isCompetitionGroup(value) { return /^(?:GR\.?\s*)?\d+(?:\s*-\s*\d+)*(?:\s*-\s*2ª\s*C)?$/i.test(clean(value)); }
function isCompetitionHeading(value) {
  const text = clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (!text || /^(?:DESCANSA|FINAL)\b/.test(text) || /\b(?:APLAZADO|SUSPENDIDO)\b/.test(text)) return false;
  return /\b(?:LIGA|COPA|FEB|ARAGONESA|ARAGON|NACIONAL|JUNIOR|CADETE|INFANTIL|PREINFANTIL|ALEVIN|BENJAMIN|SENIOR|SOCIAL|ESCUELAS)\b/.test(text);
}

function extractYear(source, fallback = '') { const match = String(source || '').match(/(?:JORNADA|HORARIOS)[^\d]*(?:\d{1,2}[\/-]\d{1,2}[\/-])(\d{2,4})/i); return match?.[1] || fallback; }
function isMarkdownSeparator(cells) { return cells.length > 0 && cells.every(cell => /^:?-{2,}:?$/.test(clean(cell))); }

function groupTextItems(items) {
  const positioned = items.filter(item => item.str?.trim()).map(item => ({ text: clean(item.str), x: item.transform[4], y: item.transform[5], width: item.width || 0 })).sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const item of positioned) { let row = rows.find(candidate => Math.abs(candidate.y - item.y) <= 2.5); if (!row) { row = { y: item.y, items: [] }; rows.push(row); } row.items.push(item); }
  return rows.sort((a, b) => b.y - a.y).map(row => ({ y: row.y, items: row.items.sort((a, b) => a.x - b.x), text: row.items.map(item => item.text).join(' ') }));
}

function parsePdfRows(rows, sourceName, fallbackYear) {
  const matches = [];
  let section = '';
  let header = null;

  for (const row of rows) {
    if (!row.items?.length || isFooter(row.text)) continue;
    if (isTableHeader(row.text)) { header = row.items; continue; }

    const columns = header?.map(item => ({ text: compact(item.text), x: item.x, width: item.width || 0 })) || [];
    const local = columns.find(item => item.text === 'LOCAL');
    const visitor = columns.find(item => item.text === 'VISITANTE');
    const dateColumn = columns.find(item => item.text === 'FECHA');
    const timeColumn = columns.find(item => item.text === 'HORA');
    const localCenter = local ? local.x + local.width / 2 : 0;
    const visitorCenter = visitor ? visitor.x + visitor.width / 2 : 0;
    const visitorStart = local && visitor ? (localCenter + visitorCenter) / 2 - 2 : visitor?.x ?? 0;
    const dateStart = dateColumn?.x ?? Infinity;
    const homeTeam = clean(row.items.filter(item => item.x < visitorStart).map(item => item.text).join(' '));
    const awayTeam = clean(row.items.filter(item => item.x >= visitorStart && item.x < dateStart).map(item => item.text).join(' '));
    const dateItem = row.items.find(item => isDate(item.text) || findDateInText(item.text));
    const timeItem = row.items.find(item => isTime(item.text) || findTimeInText(item.text));
    const dateCellText = dateColumn && timeColumn
      ? row.items.filter(item => item.x >= dateColumn.x - 3 && item.x < timeColumn.x - 3).map(item => item.text).join('')
      : '';
    const timeCellItems = timeColumn
      ? row.items.filter(item => item.x >= timeColumn.x - 3 && item.x < timeColumn.x + timeColumn.width + 6)
      : (timeItem ? [timeItem] : []);
    const timeCellText = timeCellItems.map(item => item.text).join('');
    const dateText = dateItem?.text || dateCellText;
    const dateMatch = dateText
      ? (isDate(dateText) ? dateText.match(DATE_RE) : findDateInText(dateText)?.[0].match(DATE_RE))
      : null;
    const timeMatch = (timeItem && findTimeInText(timeItem.text))
      || findTimeInText(timeCellText)
      || (dateItem && findTimeInText(dateItem.text));
    const statusItem = row.items.find(item => /\b(?:APLAZADO|SUSPENDIDO)\b/i.test(item.text));
    const venueStart = timeCellItems.length
      ? Math.max(...timeCellItems.map(item => item.x + (item.width || 0))) + 4
      : (timeColumn ? timeColumn.x + timeColumn.width + 4 : dateStart + 74);
    const venueText = clean(row.items.filter(item => item.x >= venueStart).map(item => item.text).join(' '));

    if (!dateMatch || !timeMatch) {
      if (statusItem && header && homeTeam && awayTeam) {
        const status = clean(statusItem.text).toUpperCase();
        const cleanHome = clean(homeTeam.replace(/\b(?:APLAZADO|SUSPENDIDO)\b/ig, ''));
        const cleanAway = clean(awayTeam.replace(/\b(?:APLAZADO|SUSPENDIDO)\b/ig, ''));
        if (cleanHome && cleanAway) matches.push({ competition: section, homeTeam: cleanHome, awayTeam: cleanAway, date: '', time: '', venue: '', status, source: sourceName });
        continue;
      }

      if (dateMatch && header && homeTeam && awayTeam) {
        matches.push({ competition: section, homeTeam, awayTeam, date: dateFromMatch(dateMatch, fallbackYear), time: timeMatch?.[0] || '', venue: venueText, ...(timeMatch ? {} : { status: 'HORA PENDIENTE' }), source: sourceName });
        continue;
      }

      // Some FAB rows leave both date and time blank without marking the game
      // as postponed. Keep these fixtures when the court column is populated.
      if (header && homeTeam && awayTeam && venueText && !isCompetitionHeading(row.text)) {
        matches.push({ competition: section, homeTeam, awayTeam, date: '', time: '', venue: venueText, source: sourceName });
        continue;
      }

      if (header && isCompetitionHeading(row.text)) {
        const primaryHeading = clean(row.items.filter(item => item.x < visitorStart).map(item => item.text).join(' '));
        const phaseHeading = clean(row.items.filter(item => item.x >= visitorStart && item.x < dateStart).map(item => item.text).join(' '));
        const heading = clean([primaryHeading, isCompetitionGroup(phaseHeading) ? '' : phaseHeading].filter(Boolean).join(' '));
        section = cleanCompetitionHeading(heading || row.text);
      }
      continue;
    }

    if (!homeTeam || !awayTeam || isTableHeader(homeTeam)) continue;
    matches.push({ competition: section, homeTeam, awayTeam, date: dateFromMatch(dateMatch, fallbackYear), time: timeMatch?.[0] || '', venue: venueText, source: sourceName });
  }

  return dedupeMatches(matches);
}

function parseUnscheduledTableRow(cells, timeIndex, section, sourceName) {
  const joined = cells.join(' ');
  if (isCompetitionHeading(joined) || isCompetitionGroup(cells[1] || '')) return null;

  const teamEnd = timeIndex >= 0 ? timeIndex : cells.length;
  const teams = cells.slice(0, teamEnd).filter(cell => !isTime(cell)).map(clean).filter(Boolean);
  const homeTeam = teams[0] || '';
  const awayTeam = teams[1] || '';
  if (!homeTeam || !awayTeam) return null;

  const hasScheduleDetails = timeIndex >= 0 || cells.slice(2).some(cell => clean(cell));
  if (!hasScheduleDetails) return null;

  const venueStart = timeIndex >= 0 ? timeIndex + 1 : 2;
  const venue = clean(cells.slice(venueStart).join(' '));
  return {
    competition: section,
    homeTeam,
    awayTeam,
    date: '',
    time: timeIndex >= 0 ? findTimeInText(cells[timeIndex])?.[0] || '' : '',
    venue,
    source: sourceName
  };
}

function parseHtmlTables(source, sourceName, fallbackYear) {
  if (!/<table\b/i.test(source)) return [];
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const matches = [];
  let section = '';
  const detectedYear = extractYear(source, fallbackYear);

  for (const row of doc.querySelectorAll('tr')) {
    const cells = [...row.querySelectorAll('th,td')].map(cell => clean(cell.textContent)).filter(Boolean);
    if (!cells.length || isMarkdownSeparator(cells)) continue;
    const joined = cells.join(' ');
    if (isTableHeader(joined)) continue;

    const dateIndex = cells.findIndex(cell => isDate(cell) || findDateInText(cell));
    const timeIndex = cells.findIndex(cell => isTime(cell) || findTimeInText(cell));
    const statusCell = cells.find(cell => /\b(?:APLAZADO|SUSPENDIDO)\b/i.test(cell));
    if (dateIndex < 0 && !statusCell) {
      if (isCompetitionHeading(joined)) {
        const headingCells = cells.slice(0, -1).filter(cell => !isCompetitionGroup(cell));
        section = cleanCompetitionHeading(headingCells.join(' ') || joined);
      } else {
        const pending = parseUnscheduledTableRow(cells, timeIndex, section, sourceName);
        if (pending) matches.push(pending);
      }
      continue;
    }

    const teamEnd = dateIndex >= 0 ? dateIndex : cells.length;
    const teams = cells.slice(0, teamEnd).filter(cell => !isTime(cell)).map(cell => clean(cell.replace(/\b(?:APLAZADO|SUSPENDIDO)\b/ig, ''))).filter(Boolean);
    const homeTeam = clean(teams[0] || '');
    const awayTeam = clean(teams[1] || '');
    if (!homeTeam || !awayTeam || isDate(awayTeam) || isTableHeader(homeTeam)) continue;

    const dateMatch = dateIndex >= 0 ? (isDate(cells[dateIndex]) ? cells[dateIndex].match(DATE_RE) : findDateInText(cells[dateIndex])?.[0].match(DATE_RE)) : null;
    const timeMatch = timeIndex >= 0 ? findTimeInText(cells[timeIndex]) : (dateIndex >= 0 ? findTimeInText(cells[dateIndex]) : null);
    const statusToken = statusCell?.match(/\b(?:APLAZADO|SUSPENDIDO)\b/i)?.[0];
    const status = statusToken ? statusToken.toUpperCase() : (!timeMatch ? 'HORA PENDIENTE' : '');
    const afterSchedule = timeIndex >= 0 ? timeIndex + 1 : (dateIndex >= 0 ? dateIndex + 1 : teamEnd + 1);
    const venue = statusCell ? '' : clean(cells.slice(afterSchedule).filter(cell => cell !== statusCell).join(' '));
    matches.push({ competition: section, homeTeam, awayTeam, date: dateMatch ? dateFromMatch(dateMatch, detectedYear) : '', time: timeMatch?.[0] || '', venue, ...(status ? { status } : {}), source: sourceName });
  }
  return dedupeMatches(matches);
}

function parseMarkdownTables(source, sourceName, fallbackYear) {
  const lines = String(source || '').replace(/\r/g, '').split('\n');
  const tableLines = lines.filter(line => /^\s*\|/.test(line));
  if (!tableLines.length) return [];

  const matches = [];
  let section = '';
  let headerSeen = false;
  const detectedYear = extractYear(source, fallbackYear);

  for (const rawLine of tableLines) {
    const cells = rawLine.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(clean);
    if (!cells.length || isMarkdownSeparator(cells)) continue;
    const joined = cells.join(' ');
    if (!headerSeen) {
      if (isTableHeader(joined)) headerSeen = true;
      continue;
    }
    if (isFooter(joined)) continue;

    const dateIndex = cells.findIndex(cell => isDate(cell) || findDateInText(cell));
    const timeIndex = cells.findIndex(cell => isTime(cell) || findTimeInText(cell));
    const statusCell = cells.find(cell => /\b(?:APLAZADO|SUSPENDIDO)\b/i.test(cell));
    if (dateIndex < 0 && !statusCell) {
      if (isCompetitionHeading(joined)) {
        const headingCells = cells.slice(0, -1).filter(cell => !isCompetitionGroup(cell));
        section = cleanCompetitionHeading(headingCells.join(' ') || joined);
      } else {
        const pending = parseUnscheduledTableRow(cells, timeIndex, section, sourceName);
        if (pending) matches.push(pending);
      }
      continue;
    }

    const teamEnd = dateIndex >= 0 ? dateIndex : cells.length;
    const teams = cells.slice(0, teamEnd).filter(cell => !isTime(cell)).map(cell => clean(cell.replace(/\b(?:APLAZADO|SUSPENDIDO)\b/ig, ''))).filter(Boolean);
    const homeTeam = clean(teams[0] || '');
    const awayTeam = clean(teams[1] || '');
    if (!homeTeam || !awayTeam || isDate(awayTeam) || isTableHeader(homeTeam)) continue;

    const dateMatch = dateIndex >= 0 ? (isDate(cells[dateIndex]) ? cells[dateIndex].match(DATE_RE) : findDateInText(cells[dateIndex])?.[0].match(DATE_RE)) : null;
    const timeMatch = timeIndex >= 0 ? findTimeInText(cells[timeIndex]) : (dateIndex >= 0 ? findTimeInText(cells[dateIndex]) : null);
    const statusToken = statusCell?.match(/\b(?:APLAZADO|SUSPENDIDO)\b/i)?.[0];
    const status = statusToken ? statusToken.toUpperCase() : (!timeMatch ? 'HORA PENDIENTE' : '');
    const afterSchedule = timeIndex >= 0 ? timeIndex + 1 : (dateIndex >= 0 ? dateIndex + 1 : teamEnd + 1);
    const venue = statusCell ? '' : clean(cells.slice(afterSchedule).filter(cell => cell !== statusCell).join(' '));
    matches.push({ competition: section, homeTeam, awayTeam, date: dateMatch ? dateFromMatch(dateMatch, detectedYear) : '', time: timeMatch?.[0] || '', venue, ...(status ? { status } : {}), source: sourceName });
  }
  return dedupeMatches(matches);
}

function splitTeams(prefix) {
  const value = String(prefix || '').replace(/\u00a0/g, ' ').trim();
  const pipeParts = value.split(/\s*\|\s*/).map(clean).filter(Boolean);
  if (pipeParts.length >= 2) return [pipeParts[0], pipeParts[1]];
  const spaced = value.split(/\s{2,}/).map(clean).filter(Boolean);
  if (spaced.length >= 2) return [spaced[0], spaced[1]];
  return [clean(value), ''];
}

function parseEmbeddedLaSalleRow(suffix, previousHomeTeam, section, sourceName, sourceYear) {
  const teamMatch = /\bLA\s+SALLE\s+(?:MONTEMOLIN|MONTEMOLIIN)(?:\s+(?:\d+|[A-D]|F|V)(?=\s|$))?/i.exec(suffix);
  if (!teamMatch) return null;

  const beforeTeam = suffix.slice(0, teamMatch.index);
  const afterTeam = suffix.slice(teamMatch.index + teamMatch[0].length);
  const dateText = findDateInText(afterTeam);
  if (dateText) {
    const dateIndex = afterTeam.indexOf(dateText[0]);
    const afterDate = afterTeam.slice(dateIndex + dateText[0].length);
    const timeText = findTimeInText(afterDate);
    const dateMatch = dateText[0].match(DATE_RE);
    if (timeText && dateMatch) {
      const timeIndex = afterDate.indexOf(timeText[0]);
      let homeTeam = clean(beforeTeam);
      let previousVenue = clean(beforeTeam);
      if (previousHomeTeam && homeTeam.toUpperCase().startsWith(`${previousHomeTeam.toUpperCase()} `)) {
        homeTeam = clean(homeTeam.slice(previousHomeTeam.length));
        previousVenue = previousHomeTeam;
      }
      if (homeTeam) {
        const afterTime = afterDate.slice(timeIndex + timeText[0].length);
        return {
          match: {
            competition: section,
            homeTeam,
            awayTeam: clean(teamMatch[0]),
            date: dateFromMatch(dateMatch, sourceYear),
            time: timeText[0],
            venue: clean(afterTime),
            source: sourceName
          },
          previousVenue
        };
      }
    }
  }

  const cells = suffix.split(/\s{2,}/).map(clean).filter(Boolean);
  const teamCellIndex = cells.findIndex(cell => /\bLA\s+SALLE\s+(?:MONTEMOLIN|MONTEMOLIIN)\b/i.test(cell));
  if (teamCellIndex < 0) return null;
  const teamCell = cells[teamCellIndex];
  const localIndex = teamCell.search(/\bLA\s+SALLE\s+(?:MONTEMOLIN|MONTEMOLIIN)\b/i);
  const previousVenue = clean(teamCell.slice(0, localIndex));
  cells[teamCellIndex] = teamCell.slice(localIndex);
  const match = parseUnscheduledTableRow(cells.slice(teamCellIndex), -1, section, sourceName);
  return match ? { match, previousVenue } : null;
}

function parseReaderRows(source, sourceName, fallbackYear) {
  const rawLines = String(source || '').replace(/\r/g, '').split('\n').map(line => line.trimEnd()).filter(line => line.trim());
  const detectedYear = extractYear(source, fallbackYear);
  const matches = [];
  let section = '';
  let headerFound = false;

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!headerFound) {
      if (isTableHeader(line)) headerFound = true;
      continue;
    }
    if (isFooter(line)) continue;

    const dateMatch = findDateInText(line);
    const timeMatch = findTimeInText(line);
    const normalizedDateMatch = dateMatch ? dateMatch[0].match(DATE_RE) : null;
    const statusMatch = line.match(/\b(APLAZADO|SUSPENDIDO)\b/i);
    if (!dateMatch && !statusMatch) {
      if (isCompetitionHeading(line)) section = cleanCompetitionHeading(line.replace(/^\|\s*|\s*\|$/g, ''));
      else {
        const cells = line.split(/\s{2,}/).map(clean).filter(Boolean);
        const pending = parseUnscheduledTableRow(cells, -1, section, sourceName);
        if (pending) matches.push(pending);
      }
      continue;
    }

    const dateIndex = dateMatch ? line.indexOf(dateMatch[0]) : -1;
    const timeIndex = timeMatch && dateIndex >= 0 ? line.indexOf(timeMatch[0], dateIndex + dateMatch[0].length) : -1;
    const statusIndex = statusMatch ? statusMatch.index : -1;
    const teamEnd = dateIndex >= 0 ? dateIndex : statusIndex;
    const prefix = line.slice(0, teamEnd).trim();
    const suffixStart = timeIndex >= 0 ? timeIndex + timeMatch[0].length : (dateIndex >= 0 ? dateIndex + dateMatch[0].length : statusIndex + statusMatch[0].length);
    const suffix = line.slice(suffixStart).trim();
    const [homeRaw, awayRaw] = splitTeams(prefix);
    const homeTeam = clean(homeRaw.replace(/\b(?:APLAZADO|SUSPENDIDO)\b/ig, ''));
    const awayTeam = clean(awayRaw.replace(/\b(?:APLAZADO|SUSPENDIDO)\b/ig, ''));
    if (!homeTeam || !awayTeam || isDate(awayTeam) || isTableHeader(homeTeam)) continue;

    const status = statusMatch ? statusMatch[1].toUpperCase() : (!timeMatch ? 'HORA PENDIENTE' : '');
    matches.push({ competition: section, homeTeam, awayTeam, date: normalizedDateMatch ? dateFromMatch(normalizedDateMatch, detectedYear) : '', time: timeMatch ? timeMatch[0] : '', venue: statusMatch ? '' : clean(suffix.replace(/^\|\s*|\s*\|$/g, '')), ...(status ? { status } : {}), source: sourceName });
    const embedded = parseEmbeddedLaSalleRow(suffix, homeTeam, section, sourceName, detectedYear);
    if (embedded) {
      matches[matches.length - 1].venue = embedded.previousVenue || matches[matches.length - 1].venue;
      matches.push(embedded.match);
    }
  }

  return dedupeMatches(matches);
}

async function parsePdfBytes(bytes, sourceName) {
  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const rows = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    rows.push(...groupTextItems(content.items));
  }

  // FAB prints the column headings and jornada year on the first page only.
  // Parse all pages as one table so page breaks do not lose either value.
  const sourceText = rows.map(row => row.text).join('\n');
  const sourceYear = extractYear(sourceText);
  return parsePdfRows(rows, sourceName, sourceYear);
}

export async function parsePdfFile(input, sourceName = '') {
  if (typeof input === 'string') {
    const source = input;
    const htmlMatches = parseHtmlTables(source, sourceName, '');
    if (htmlMatches.length) return htmlMatches;
    const markdownMatches = parseMarkdownTables(source, sourceName, '');
    if (markdownMatches.length) return markdownMatches;
    const readerMatches = parseReaderRows(source, sourceName, '');
    if (readerMatches.length) return readerMatches;
    throw new Error('No se encontraron filas de partidos en el documento de FAB.');
  }

  let bytes;
  if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
  else if (ArrayBuffer.isView(input)) bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  else if (input?.arrayBuffer) bytes = new Uint8Array(await input.arrayBuffer());
  else throw new Error('Formato de documento no compatible.');

  const header = new TextDecoder().decode(bytes.slice(0, 8));
  if (!header.startsWith('%PDF')) {
    const text = new TextDecoder().decode(bytes);
    const htmlMatches = parseHtmlTables(text, sourceName, '');
    if (htmlMatches.length) return htmlMatches;
    const markdownMatches = parseMarkdownTables(text, sourceName, '');
    if (markdownMatches.length) return markdownMatches;
    const readerMatches = parseReaderRows(text, sourceName, '');
    if (readerMatches.length) return readerMatches;
    throw new Error('El documento recibido no es un PDF válido ni contiene una tabla de FAB reconocible.');
  }

  return parsePdfBytes(bytes, sourceName);
}


/**
 * Reads FAB "Equipos y Calendario" PDFs, where each Jornada heading
 * is followed by plain-text fixtures in "LOCAL - VISITANTE" format.
 */
export async function parseFabCalendarPdf(input) {
  let bytes;
  if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
  else if (ArrayBuffer.isView(input)) bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  else if (input?.arrayBuffer) bytes = new Uint8Array(await input.arrayBuffer());
  else throw new Error('Formato de documento no compatible.');

  const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
  const lines = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    lines.push(...groupTextItems(content.items).map(row => clean(row.text)).filter(Boolean));
  }

  // The FAB PDF lists all teams on its first page and shows each round
  // in two side-by-side columns (first and second half of the season).
  const teams = [];
  for (const line of lines) {
    const roster = line.match(/^\s*\d{1,2}\s+(.+?)\s*$/);
    if (roster && !/^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(line)) {
      const name = clean(roster[1]);
      if (name && !teams.includes(name)) teams.push(name);
    }
  }
  const escapeRegex = value => value.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const teamPattern = [...teams, 'Descansa'].sort((a, b) => b.length - a.length).map(escapeRegex).join('|');
  const fixturePattern = teamPattern ? new RegExp(teamPattern, 'gi') : null;
  const fixtures = [];
  let currentJornadas = [];

  for (const line of lines) {
    const headings = [...line.matchAll(/Jornada\s*(\d+)\s*[-–—]\s*(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/gi)];
    if (headings.length) {
      currentJornadas = headings.map(h => {
        const year = h[4].length === 2 ? '20' + h[4] : h[4];
        return {
          jornada: Number(h[1]),
          date: year + '-' + String(h[3]).padStart(2, '0') + '-' + String(h[2]).padStart(2, '0')
        };
      });
      continue;
    }
    if (!currentJornadas.length || !fixturePattern) continue;

    const names = [...line.matchAll(fixturePattern)].map(m => m[0]);
    if (names.length < 2) continue;
    for (let i = 0; i + 1 < names.length; i += 2) {
      const round = currentJornadas[i / 2];
      if (!round) continue;
      const homeTeam = clean(names[i]);
      const awayTeam = clean(names[i + 1]);
      if (!homeTeam || !awayTeam) continue;
      fixtures.push({ jornada: round.jornada, homeTeam, awayTeam, date: round.date });
    }
  }

  const seen = new Set();
  return fixtures.filter(fixture => {
    const key = [fixture.jornada, fixture.date, fixture.homeTeam, fixture.awayTeam].join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

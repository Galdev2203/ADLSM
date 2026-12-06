import { createTemplateCanvas as createTemplateOneCanvas } from './instagram-template-v1.js?v=20261205-1';

const WIDTH = 1080;
const HEIGHT = 1920;
const MAX_MATCHES_PER_PAGE = 8;
const CONTENT_TOP = 286;
const CONTENT_BOTTOM = 1760;
const MAX_ROW_HEIGHT = 260;
const MAX_CUSTOM_GAP = 120;
const DEFAULT_CUSTOM_GAP = 28;

const LOGO_MANIFEST_URL = 'assets/logos/manifest.json';
const DISPLAY_FONT_URL = 'https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,500;0,600;0,700;1,700&display=swap';
const CUSTOM_LOGOS_KEY = 'adlsm.template.customLogos.v2';
const LOGO_SELECTIONS_KEY = 'adlsm.template.logoSelections.v3';
const TEMPLATE_DESIGN_KEY = 'adlsm.template.design.v1';

const COLORS = { navy: '#071a36', blue: '#1554b4', yellow: '#ffdf00', white: '#fff', soft: '#f7f8fb', ink: '#102544', muted: '#64738a' };
const TITLE_FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
const BLOCK_FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
const DEFAULT_TEMPLATE = { title: 'HORARIOS BALONCESTO', subtitle: 'FEDERADOS' };

const imageCache = new Map();
let manifestLogos = null;
let manifestPromise = null;
let displayFontPromise = null;
let templateThreeTexture = null;

export function getTemplatePages(matches = []) {
  const safe = Array.isArray(matches) ? matches : [];
  const pages = [];
  for (let i = 0; i < safe.length; i += MAX_MATCHES_PER_PAGE) pages.push(safe.slice(i, i + MAX_MATCHES_PER_PAGE));
  return pages;
}

export async function createTemplateCanvas(matches = [], template = DEFAULT_TEMPLATE) {
  ensureDistributionControls();
  if (getTemplateDesign() === '1') return createTemplateOneCanvas(matches, template);
  syncDistributionControlLimit(Math.min(matches.length, MAX_MATCHES_PER_PAGE));
  const logos = await getLogoOptions();
  ensureLogoPickers(logos);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  await drawTemplate(canvas, matches, template, logos);
  return canvas;
}

export async function drawTemplate(canvas, matches = [], template = DEFAULT_TEMPLATE, logos = null) {
  await ensureDisplayFont();
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) throw new Error('El navegador no ha podido crear el lienzo de la plantilla.');
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  const design = getTemplateDesign();
  if (design === '3') {
    await drawTemplateThreeBackground(ctx);
    drawHeader(ctx, template);
  } else {
    await drawBackground(ctx);
    drawHeader(ctx, template);
  }

  const count = Math.min(Array.isArray(matches) ? matches.length : 0, MAX_MATCHES_PER_PAGE);
  if (count) {
    const available = CONTENT_BOTTOM - CONTENT_TOP;
    const rowHeight = rowHeightForCount(count);
    const total = count * rowHeight;
    const { mode, customGap } = getDistributionSettings(count);
    const gap = getMatchGap(mode, customGap, count, available, total);
    const options = logos || await getLogoOptions();
    const imgs = await Promise.all(matches.slice(0, count).map(match => Promise.all([
      loadImage(resolveLogoSource(match.homeLogo, match.homeTeam, options)),
      loadImage(resolveLogoSource(match.awayLogo, match.awayTeam, options))
    ])));
    for (let i = 0; i < count; i++) {
      drawMatch(ctx, matches[i] || {}, CONTENT_TOP + i * (rowHeight + gap), rowHeight, imgs[i]?.[0], imgs[i]?.[1], design === '3');
    }
  }
  return canvas;
}

async function ensureDisplayFont() {
  if (!displayFontPromise) {
    displayFontPromise = (async () => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = DISPLAY_FONT_URL;
      document.head.appendChild(link);
      await Promise.race([
        new Promise(resolve => {
          link.addEventListener('load', resolve, { once: true });
          link.addEventListener('error', resolve, { once: true });
        }),
        new Promise(resolve => setTimeout(resolve, 3000))
      ]);
      try {
        await Promise.all([
          document.fonts.load('700 32px "Barlow Condensed"'),
          document.fonts.load('600 24px "Barlow Condensed"')
        ]);
      } catch {}
    })();
  }
  await displayFontPromise;
}

function rowHeightForCount(count) {
  if (!count) return MAX_ROW_HEIGHT;
  return Math.min(MAX_ROW_HEIGHT, Math.floor((CONTENT_BOTTOM - CONTENT_TOP) / count));
}

function maxGap(count) {
  if (count <= 1) return 0;
  return Math.max(0, Math.min(MAX_CUSTOM_GAP, Math.floor((CONTENT_BOTTOM - CONTENT_TOP - count * rowHeightForCount(count)) / (count - 1))));
}

function getDistributionSettings(count) {
  const mode = document.querySelector('#templateDistributionMode')?.value || 'top';
  const raw = Number(document.querySelector('#templateDistributionGap')?.value);
  const m = maxGap(count);
  return { mode, customGap: Number.isFinite(raw) ? Math.min(m, Math.max(0, raw)) : Math.min(DEFAULT_CUSTOM_GAP, m) };
}

function getMatchGap(mode, custom, count, available, total) {
  if (count <= 1) return 0;
  const safe = Math.max(0, (available - total) / (count - 1));
  if (mode === 'equal') return safe;
  if (mode === 'custom') return Math.min(custom, safe);
  return Math.min(16, safe);
}

function ensureDistributionControls() {
  if (document.querySelector('#templateDistributionMode')) return;
  const header = document.querySelector('.editor-matches-header');
  if (!header?.parentNode) return;
  const style = document.createElement('style');
  style.id = 'templateDistributionStyles';
  style.textContent = `.template-distribution-controls{margin-top:14px;padding:12px;border:1px solid #dfe6f0;border-radius:12px;background:#f7f9fc}.template-design-control{display:grid;gap:6px;margin-bottom:14px;color:#263b60;font-size:12px;font-weight:800}.template-design-control select,.template-distribution-fields select{width:100%;min-height:38px;padding:8px;border:1px solid #d7deea;border-radius:8px;background:#fff;color:#263b60}.template-distribution-title{display:grid;gap:3px;margin-bottom:10px;color:#263b60}.template-distribution-title strong{font-size:12px}.template-distribution-title span{font-size:11px;color:#68758a}.template-distribution-fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(180px,1fr);gap:10px}.template-distribution-fields input[type=range]{width:100%;accent-color:#2455a4}@media(max-width:680px){.template-distribution-fields{grid-template-columns:1fr}}`;
  document.head.appendChild(style);
  const wrap = document.createElement('div');
  wrap.className = 'template-distribution-controls';
  wrap.innerHTML = '<label class="template-design-control">Plantilla<select id="templateDesignMode"><option value="1">Plantilla 1 · Publicada en Git</option><option value="2">Plantilla 2 · Azul</option><option value="3">Plantilla 3 · Azul y oro</option></select></label><div class="template-distribution-title"><strong>Distribución de partidos</strong><span>El límite se adapta automáticamente al número de partidos.</span></div><div class="template-distribution-fields"><label class="editor-field"><span>Posición</span><select id="templateDistributionMode"><option value="equal" selected>Distribuir equitativamente</option><option value="top">Juntos arriba</option><option value="custom">Separación personalizada</option></select></label><label class="editor-field" id="templateDistributionGapField"><span>Separación <output id="templateDistributionGapValue">0 px</output></span><input id="templateDistributionGap" type="range" min="0" max="120" value="28"></label></div>';
  header.parentNode.insertBefore(wrap, header);
  const mode = wrap.querySelector('#templateDistributionMode');
  const design = wrap.querySelector('#templateDesignMode');
  design.value = getTemplateDesign();
  const gap = wrap.querySelector('#templateDistributionGap');
  const field = wrap.querySelector('#templateDistributionGapField');
  const refresh = () => {
    gap.disabled = mode.value !== 'custom';
    field.classList.toggle('is-disabled', gap.disabled);
    syncDistributionControlLimit();
    document.dispatchEvent(new CustomEvent('template-distribution-change'));
  };
  mode.addEventListener('change', refresh);
  gap.addEventListener('input', refresh);
  design.addEventListener('change', () => {
    try { localStorage.setItem(TEMPLATE_DESIGN_KEY, design.value); } catch {}
    document.dispatchEvent(new CustomEvent('template-design-change'));
  });
  refresh();
}

function getTemplateDesign() {
  try { return ['1', '3'].includes(localStorage.getItem(TEMPLATE_DESIGN_KEY)) ? localStorage.getItem(TEMPLATE_DESIGN_KEY) : '2'; }
  catch { return '2'; }
}

function syncDistributionControlLimit(count = null) {
  const slider = document.querySelector('#templateDistributionGap');
  const out = document.querySelector('#templateDistributionGapValue');
  if (!slider) return;
  const c = count ?? Number(document.querySelector('#editorMatches')?.querySelectorAll('.editor-match').length || 0);
  const m = maxGap(Math.min(c, MAX_MATCHES_PER_PAGE));
  const v = Math.min(Number(slider.value) || 0, m);
  slider.max = String(m);
  slider.value = String(v);
  if (out) out.textContent = `${v} px`;
}

async function getLogoOptions() {
  if (!manifestPromise) {
    manifestPromise = fetch(LOGO_MANIFEST_URL, { cache: 'no-cache' })
      .then(response => {
        if (!response.ok) throw new Error(`No se pudo cargar la biblioteca de logos (${response.status}).`);
        return response.json();
      })
      .then(data => Array.isArray(data) ? data : Array.isArray(data.logos) ? data.logos : [])
      .then(items => items.filter(isValidLogo).map(normalizeLogo))
      .catch(error => {
        console.warn('[ADLSM] Biblioteca de logos:', error);
        return [];
      });
  }
  if (manifestLogos === null) manifestLogos = await manifestPromise;
  return [...manifestLogos, ...customLogos().map(item => ({ ...item, custom: true }))];
}

function isValidLogo(item) { return Boolean(item && item.id && item.name && item.src); }

function normalizeLogo(item) {
  return { id: String(item.id), name: String(item.name), src: String(item.src), aliases: Array.isArray(item.aliases) ? item.aliases.map(String) : [] };
}

async function drawBackground(ctx) {
  const bg = await loadImage('assets/background.png');
  if (bg) ctx.drawImage(bg, 0, 0, WIDTH, HEIGHT);
  else {
    const g = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    g.addColorStop(0, '#5873a1');
    g.addColorStop(1, '#31588d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  const shade = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  shade.addColorStop(0, 'rgba(5, 23, 50, .72)');
  shade.addColorStop(.52, 'rgba(7, 26, 54, .58)');
  shade.addColorStop(1, 'rgba(5, 18, 40, .78)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const glow = ctx.createRadialGradient(850, 150, 10, 850, 150, 760);
  glow.addColorStop(0, 'rgba(50, 105, 176, .32)');
  glow.addColorStop(1, 'rgba(50, 105, 176, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function drawHeader(ctx, template) {
  const title = clean(template?.title) || DEFAULT_TEMPLATE.title;
  const sub = clean(template?.subtitle) || DEFAULT_TEMPLATE.subtitle;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.white;
  const lines = fitTitleLines(ctx, title.toUpperCase(), 930);
  const titleSize = lines.length > 1 ? 94 : 112;
  ctx.font = `italic 700 ${titleSize}px ${TITLE_FONT}`;
  const lineHeight = titleSize * .78;
  const startY = lines.length > 1 ? 78 : 110;
  lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, startY + i * lineHeight));

  const subY = lines.length > 1 ? 232 : 204;
  ctx.fillStyle = 'rgba(255,255,255,.22)';
  roundRect(ctx, WIDTH / 2 - 150, subY + 13, 300, 2, 1, 'rgba(255,255,255,.22)');
  ctx.fillStyle = COLORS.yellow;
  ctx.font = `700 28px ${BLOCK_FONT}`;
  ctx.fillText(sub.toUpperCase(), WIDTH / 2, subY + 42);
}

async function drawTemplateThreeBackground(ctx) {
  const texture = await loadImage('assets/background.png');
  templateThreeTexture = texture;
  const clubGradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  clubGradient.addColorStop(0, '#1b4e83');
  clubGradient.addColorStop(.45, '#52789a');
  clubGradient.addColorStop(.72, '#9a8957');
  clubGradient.addColorStop(1, '#d1ae3c');
  ctx.fillStyle = clubGradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (texture) {
    ctx.save();
    ctx.globalAlpha = .52;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.drawImage(texture, 0, 0, WIDTH, HEIGHT);
    ctx.restore();
  }
}

function fitTitleLines(ctx, text, max) {
  ctx.font = `italic 700 112px ${TITLE_FONT}`;
  if (ctx.measureText(text).width <= max) return [text];
  const words = text.split(' '), lines = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (!cur || ctx.measureText(next).width <= max) cur = next;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

function drawMatch(ctx, match, y, rowHeight, homeImg, awayImg, emphasizeLabels = false) {
  const x = 72, w = 936, cardY = y + 5, cardH = rowHeight - 10;
  const cy = cardY + cardH * .53, cx = WIDTH / 2, logoR = Math.min(58, cardH * .27);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.24)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  const cardFill = ctx.createLinearGradient(x, cardY, x + w, cardY + cardH);
  if (emphasizeLabels) {
    cardFill.addColorStop(0, '#245982');
    cardFill.addColorStop(.52, '#3c6583');
    cardFill.addColorStop(.82, '#6d6a50');
    cardFill.addColorStop(1, '#8a713c');
  } else {
    cardFill.addColorStop(0, '#456b98');
    cardFill.addColorStop(1, '#31577f');
  }
  roundRect(ctx, x, cardY, w, cardH, 28, cardFill, emphasizeLabels ? 'rgba(255,223,0,.58)' : 'rgba(255,255,255,.26)', 2);
  if (emphasizeLabels && templateThreeTexture) {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.save();
    roundRect(ctx, x, cardY, w, cardH, 28, 'rgba(0,0,0,0)');
    ctx.clip();
    ctx.globalAlpha = .24;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.drawImage(templateThreeTexture, x, cardY, w, cardH);
    ctx.restore();
  }
  ctx.restore();
  roundRect(ctx, x, cardY + 22, 8, cardH - 44, 4, COLORS.yellow);

  ctx.fillStyle = COLORS.blue;
  ctx.beginPath(); ctx.arc(x + 34, cardY + 30, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = emphasizeLabels ? COLORS.yellow : 'rgba(255,255,255,.68)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `${emphasizeLabels ? 800 : 700} 22px ${BLOCK_FONT}`;
  ctx.fillText(compactCompetition(match.competition).toUpperCase(), x + 52, cardY + 30, 610);
  const day = formatDay(match.date) || 'FECHA PENDIENTE';
  const dayWidth = Math.max(132, measurePill(ctx, day));
  roundRect(ctx, x + w - dayWidth - 22, cardY + 13, dayWidth, 34, 17, 'rgba(255,255,255,.11)');
  ctx.fillStyle = COLORS.yellow;
  fitText(ctx, day, x + w - dayWidth / 2 - 22, cardY + 30, dayWidth - 20, 19, 11, 700);

  drawBadge(ctx, x + 76, cy, logoR, homeImg, true, match.homeTeam);
  drawBadge(ctx, x + w - 76, cy, logoR, awayImg, false, match.awayTeam);
  drawTeamName(ctx, match.homeTeam, x + 268, cy, 220, cardH - 78);
  drawTeamName(ctx, match.awayTeam, x + w - 268, cy, 220, cardH - 78);

  roundRect(ctx, cx - 68, cy - 38, 136, 76, 20, '#fff5bd');
  ctx.fillStyle = COLORS.navy;
  fitText(ctx, match.time || 'PENDIENTE', cx, cy, 120, 42, 19, 700, TITLE_FONT);

  const venue = clean(match.venue);
  if (venue) {
    ctx.fillStyle = emphasizeLabels ? COLORS.white : 'rgba(255,255,255,.64)';
    ctx.beginPath(); ctx.arc(x + 33, cardY + cardH - 22, 4, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `${emphasizeLabels ? 700 : 500} 18px ${BLOCK_FONT}`;
    ctx.fillText(venue.toUpperCase(), x + 48, cardY + cardH - 22, w - 84);
  }
}

function drawBadge(ctx, x, y, r, img, isHome, teamName) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  if (img) {
    const s = r * 2;
    const scale = Math.max(s / img.width, s / img.height);
    ctx.drawImage(img, x - img.width * scale / 2, y - img.height * scale / 2, img.width * scale, img.height * scale);
  } else {
    ctx.fillStyle = isHome ? '#1d5ca7' : '#21436c';
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = COLORS.yellow;
    fitText(ctx, teamInitials(teamName), x, y, r * 1.55, 42, 20, 900);
  }
  ctx.restore();
}

function teamInitials(value) {
  const words = clean(value).split(/\s+/).filter(Boolean);
  return words.slice(0, 3).map(word => word[0]).join('') || 'CB';
}

function compactCompetition(value) {
  let text = clean(value).replace(/\s+GR(?:UPO)?\.?\s+.*/i, '').trim();
  if (!text) text = clean(value) || 'COMPETICIÓN';
  return text;
}

function drawTeamName(ctx, value, x, y, maxWidth, maxHeight = 104) {
  drawTeamNameStyled(ctx, value, x, y, maxWidth, maxHeight, COLORS.white);
}

function drawTeamNameStyled(ctx, value, x, y, maxWidth, maxHeight, color) {
  const text = clean(value) || 'SIN EQUIPO';
  let size = 36, lines = [];
  while (size >= 15) {
    ctx.font = `700 ${size}px ${BLOCK_FONT}`;
    lines = wrap(ctx, text, maxWidth);
    if (lines.every(line => ctx.measureText(line).width <= maxWidth) && lines.length * size * 1.04 <= maxHeight) break;
    size--;
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lh = size * 1.04;
  const start = y - (lines.length - 1) * lh / 2;
  lines.forEach((line, i) => ctx.fillText(line, x, start + i * lh));
}

function wrap(ctx, text, max) {
  const words = text.replace(/-/g, '- ').split(/\s+/).filter(Boolean), lines = [];
  let cur = '';
  for (const word of words) {
    if (ctx.measureText(word).width > max) {
      if (cur) { lines.push(cur); cur = ''; }
      let part = '';
      for (const char of word) {
        if (part && ctx.measureText(part + char).width > max) { lines.push(part); part = char; }
        else part += char;
      }
      cur = part;
      continue;
    }
    const next = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(next).width <= max || !cur) cur = next;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return lines;
}

function fitText(ctx, text, x, y, max, start, min = 8, weight = 600, font = BLOCK_FONT) {
  let size = start;
  while (size > min) {
    ctx.font = `${weight} ${size}px ${font}`;
    if (ctx.measureText(text).width <= max) break;
    size--;
  }
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function measurePill(ctx, text) {
  ctx.font = `700 18px ${BLOCK_FONT}`;
  return ctx.measureText(text.toUpperCase()).width + 64;
}

function roundRect(ctx, x, y, w, h, r, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  const q = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function clean(value) { return String(value ?? '').replace(/\s+/g, ' ').trim(); }
function norm(value) { return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function formatDay(value) {
  const text = clean(value).toLowerCase();
  const days = { lunes: 'LUNES', martes: 'MARTES', miércoles: 'MIÉRCOLES', miercoles: 'MIÉRCOLES', jueves: 'JUEVES', viernes: 'VIERNES', sábado: 'SÁBADO', sabado: 'SÁBADO', domingo: 'DOMINGO' };
  if (days[text]) return days[text];
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const european = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  const parts = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : european ? [Number(european[3]), Number(european[2]), Number(european[1])] : null;
  if (!parts) return '';
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (date.getUTCFullYear() !== parts[0] || date.getUTCMonth() !== parts[1] - 1 || date.getUTCDate() !== parts[2]) return '';
  return ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'][date.getUTCDay()];
}

function customLogos() {
  try {
    const value = JSON.parse(localStorage.getItem(CUSTOM_LOGOS_KEY) || '[]');
    return Array.isArray(value) ? value.filter(item => item?.id && item?.src) : [];
  } catch { return []; }
}

function selections() {
  try { return JSON.parse(localStorage.getItem(LOGO_SELECTIONS_KEY) || '{}') || {}; }
  catch { return {}; }
}

function selection(key, side) { return selections()[`${key}:${side}`] || ''; }
function saveSelection(key, side, id) {
  try {
    const value = selections();
    value[`${key}:${side}`] = id;
    localStorage.setItem(LOGO_SELECTIONS_KEY, JSON.stringify(value));
  } catch {}
}

function editorKey(item) { return item.dataset.matchId || item.dataset.index; }

function resolveLogoSource(id, team, options) {
  const selected = id || defaultLogo(team, options);
  return options.find(option => option.id === selected)?.src || null;
}

function defaultLogo(team, options) {
  const name = norm(team);
  return options.find(option => option.aliases?.some(alias => name.includes(norm(alias))))?.id || '';
}

function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (imageCache.has(src)) return imageCache.get(src);
  const promise = new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

function ensureLogoPickers(logos) {
  if (!document.querySelector('#templateLogoPickerStyles')) {
    const style = document.createElement('style');
    style.id = 'templateLogoPickerStyles';
    style.textContent = `.template-logo-pickers{margin-top:10px;display:grid;grid-template-columns:1fr 1fr;gap:8px}.logo-picker-field{min-width:0}.logo-picker{position:relative}.logo-picker-button{width:100%;min-height:48px;display:grid;grid-template-columns:34px minmax(0,1fr) 18px;align-items:center;gap:8px;padding:6px 9px;border:1px solid #d7deea;border-radius:9px;background:#fff;color:#263b60;cursor:pointer;text-align:left}.logo-picker-button img{width:34px;height:34px;border-radius:50%;object-fit:contain;background:#f1f4f8}.logo-picker-button span:nth-child(2){overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;font-weight:800}.logo-picker-panel{position:absolute;z-index:80;left:0;right:0;top:calc(100% + 6px);padding:8px;background:#fff;border:1px solid #d6deea;border-radius:12px;box-shadow:0 16px 40px rgba(25,43,72,.18);max-height:300px;overflow:auto}.logo-picker-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.logo-option{min-height:82px;padding:7px 5px;display:grid;justify-items:center;align-content:center;gap:5px;border:1px solid #e0e6ef;border-radius:9px;background:#fff;cursor:pointer}.logo-option img{width:42px;height:42px;object-fit:contain}.logo-option span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:9px;font-weight:800}.logo-option-add{border-style:dashed;color:#2455a4}.logo-picker-empty{padding:12px;text-align:center;font-size:11px;color:#68758a}.template-preview-loading{min-height:300px;display:grid;place-items:center;padding:24px;color:#68758a;background:#fff;border:1px dashed #ccd6e5;border-radius:12px}.template-preview-error{min-height:220px;display:grid;align-content:center;gap:8px;padding:24px;text-align:center;color:#7d3131;background:#fff7f7;border:1px solid #edcaca}.template-preview-error span{font-size:13px}@media(max-width:680px){.template-logo-pickers{grid-template-columns:1fr}.logo-picker-panel{position:fixed;left:12px;right:12px;bottom:12px;top:auto;max-height:55vh}}`;
    document.head.appendChild(style);
  }

  const items = document.querySelectorAll('#editorMatches .editor-match');
  items.forEach(item => {
    if (item.querySelector('.template-logo-pickers')) return;
    const fields = item.querySelector('.editor-fields');
    if (!fields) return;
    const key = editorKey(item);
    const home = fields.querySelector('input[data-key="homeTeam"]')?.value || '';
    const away = fields.querySelector('input[data-key="awayTeam"]')?.value || '';
    const homeSelected = selection(key, 'home') || defaultLogo(home, logos);
    const awaySelected = selection(key, 'away') || defaultLogo(away, logos);
    item.dataset.logoHome = homeSelected;
    item.dataset.logoAway = awaySelected;
    const wrap = document.createElement('div');
    wrap.className = 'template-logo-pickers';
    wrap.append(createLogoPicker(item, 'home', homeSelected, logos), createLogoPicker(item, 'away', awaySelected, logos));
    fields.after(wrap);
  });
}

function createLogoPicker(owner, side, current, logos) {
  const field = document.createElement('label');
  field.className = 'logo-picker-field editor-field';
  const caption = document.createElement('span');
  caption.textContent = side === 'home' ? 'Logo local' : 'Logo visitante';
  const wrap = document.createElement('div');
  wrap.className = 'logo-picker';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'logo-picker-button';
  const panel = document.createElement('div');
  panel.className = 'logo-picker-panel hidden';
  let selected = current;

  const renderButton = () => {
    const opt = [...logos, ...customLogos()].find(item => item.id === selected);
    button.replaceChildren();
    if (opt?.src) {
      const img = document.createElement('img');
      img.src = opt.src;
      img.alt = '';
      button.appendChild(img);
    } else {
      const empty = document.createElement('span');
      empty.textContent = 'Sin logo';
      empty.style.gridColumn = '1 / span 2';
      button.appendChild(empty);
    }
    const text = document.createElement('span');
    text.textContent = opt?.name || 'Elegir logo';
    const arrow = document.createElement('span');
    arrow.textContent = '▾';
    button.append(text, arrow);
  };

  const renderPanel = () => {
    panel.replaceChildren();
    const grid = document.createElement('div');
    grid.className = 'logo-picker-grid';
    const available = [...logos, ...customLogos()];
    if (!available.length) {
      const empty = document.createElement('div');
      empty.className = 'logo-picker-empty';
      empty.textContent = 'No hay logos precargados. Añade imágenes al editor o a la carpeta assets/logos.';
      panel.appendChild(empty);
    }
    available.forEach(opt => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'logo-option';
      const img = document.createElement('img');
      img.src = opt.src;
      img.alt = '';
      const name = document.createElement('span');
      name.textContent = opt.name;
      option.append(img, name);
      option.addEventListener('click', () => {
        selected = opt.id;
        owner.dataset[side === 'home' ? 'logoHome' : 'logoAway'] = selected;
        saveSelection(editorKey(owner), side, selected);
        panel.classList.add('hidden');
        renderButton();
        document.dispatchEvent(new CustomEvent('template-logo-change'));
      });
      grid.appendChild(option);
    });
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'logo-option logo-option-add';
    const plus = document.createElement('span');
    plus.textContent = '＋';
    plus.style.fontSize = '24px';
    const addText = document.createElement('span');
    addText.textContent = 'Añadir imagen';
    add.append(plus, addText);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.hidden = true;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const src = await fileToDataUrl(file);
        const name = clean(file.name.replace(/\.[^.]+$/, '')) || 'Logo personalizado';
        const id = `custom-${Date.now()}`;
        const list = [...customLogos(), { id, name, src }].slice(-20);
        localStorage.setItem(CUSTOM_LOGOS_KEY, JSON.stringify(list));
        selected = id;
        owner.dataset[side === 'home' ? 'logoHome' : 'logoAway'] = id;
        saveSelection(editorKey(owner), side, id);
        renderPanel();
        renderButton();
        document.dispatchEvent(new CustomEvent('template-logo-change'));
      } catch (error) {
        window.alert(errorMessage(error));
      } finally {
        input.value = '';
      }
    });
    add.appendChild(input);
    add.addEventListener('click', () => input.click());
    grid.appendChild(add);
    panel.appendChild(grid);
  };

  button.addEventListener('click', event => {
    event.stopPropagation();
    const open = !panel.classList.contains('hidden');
    document.querySelectorAll('.logo-picker-panel').forEach(p => p.classList.add('hidden'));
    if (!open) { renderPanel(); panel.classList.remove('hidden'); }
  });
  document.addEventListener('click', event => { if (!wrap.contains(event.target)) panel.classList.add('hidden'); });
  wrap.append(button, panel);
  field.append(caption, wrap);
  renderButton();
  return field;
}

async function fileToDataUrl(file) {
  const raw = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });
  const img = await loadImage(raw);
  if (!img) throw new Error('La imagen seleccionada no es válida.');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const scale = Math.min(256 / img.width, 256 / img.height);
  const w = img.width * scale, h = img.height * scale;
  ctx.drawImage(img, (256 - w) / 2, (256 - h) / 2, w, h);
  return canvas.toDataURL('image/webp', .84);
}

function errorMessage(error) { return error instanceof Error ? error.message : String(error || 'Error desconocido.'); }

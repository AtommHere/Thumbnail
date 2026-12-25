let projects = [];
let projectSnapshot = '';

const $ = selector => document.querySelector(selector);
const viewport = $('#viewport');
const plane = $('#plane');
const searchDialog = $('#search-dialog');
const projectDialog = $('#project-dialog');
const contactDialog = $('#contact-dialog');
const dialogs = [searchDialog, projectDialog, contactDialog];
const hireCta = $('#hire-cta');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const modulo = (n, m) => ((n % m) + m) % m;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
let width, height, cardWidth, cardHeight, detail, stepX, stepY, columns, rows;
let tiles = [], x = 0, y = 0, goalX = 0, goalY = 0, frame = 0, lastTime = 0;
let pointer = null, activeProject = 0, effects = true;
let cursorX = 0, cursorY = 0, lens = 0, lensGoal = 0, rest = 0;
let galleryVisible = true;
const loadedImages = new Set();
const SKELETON_DELAY = 700; // Matches the skeleton delay in styles.css.

// The gallery floats slowly on its own until someone drags, opens a dialog, tabs into it or pauses motion.
function isDrifting() {
  const focused = document.activeElement;
  return effects && galleryVisible && projects.length > 0 && !pointer && !reducedMotion.matches && !document.hidden
    && !dialogs.some(dialog => dialog.open) && !(focused?.parentNode === plane && focused.matches(':focus-visible'));
}

// Map a rectangle onto four projected corners using a planar homography.
function projectRectangle(points, w, h) {
  const [a, b, c, d] = points;
  const bx = b.x - d.x, by = b.y - d.y, cx = c.x - d.x, cy = c.y - d.y;
  const ex = a.x - b.x - c.x + d.x, ey = a.y - b.y - c.y + d.y;
  const det = bx * cy - cx * by;
  const g = det ? (ex * cy - cx * ey) / det : 0;
  const k = det ? (bx * ey - ex * by) / det : 0;
  return `matrix3d(${(b.x - a.x + g * b.x) / w},${(b.y - a.y + g * b.y) / w},0,${g / w},${(c.x - a.x + k * c.x) / h},${(c.y - a.y + k * c.y) / h},0,${k / h},0,0,1,0,${a.x},${a.y},0,1)`;
}

function projectPoint(px, py) {
  const nx = px / (width / 2), ny = py / (height / 2);
  const bend = 1 + .15 * (nx * nx + ny * ny);
  let sx = px * bend, sy = py * bend;
  const dx = sx - cursorX, dy = sy - cursorY;
  const radius = cardWidth * 1.5;
  const push = .19 * lens * Math.exp(-(dx * dx + dy * dy) / (radius * radius));
  sx += dx * push;
  sy += dy * push;
  return { x: sx, y: sy };
}

function createTile() {
  const button = document.createElement('button');
  button.className = 'project-tile';
  const image = document.createElement('img');
  const tile = { button, image, index: -1, visible: null, ready: false, shiftX: 0, shiftY: 0 };
  image.alt = 'Minecraft thumbnail design by Atomm';
  image.decoding = 'async';
  image.draggable = false;
  const ready = () => { tile.ready = true; button.classList.remove('is-loading'); };
  image.addEventListener('load', () => { loadedImages.add(image.src); ready(); });
  image.addEventListener('error', ready);
  const caption = document.createElement('span');
  caption.className = 'tile-caption';
  const category = document.createElement('span');
  category.className = 'tile-category';
  caption.append(category);
  button.append(image, caption);
  button.addEventListener('click', event => {
    if (event.detail === 0) openProject(Number(button.dataset.project));
  });
  plane.append(button);
  tile.category = category;
  return tile;
}

function measure() {
  if (width === viewport.clientWidth && height === viewport.clientHeight) return;
  width = viewport.clientWidth;
  height = viewport.clientHeight;
  cardWidth = clamp(width / 3.12, 245, 560);
  cardHeight = cardWidth * 9 / 16;
  // Tiles are laid out larger than they look. Their pictures stay sharp where the view bends towards you, and the browser does not draw them again at every new size.
  detail = devicePixelRatio < 2 ? 1.5 : 1.25;
  const gap = Math.max(5, cardWidth * .014);
  stepX = cardWidth + gap;
  stepY = cardHeight + gap;
  columns = Math.ceil(width / stepX) + 3;
  rows = Math.ceil(height / stepY) + 3;
  plane.style.setProperty('--tile-radius', `${cardWidth * .036 * detail}px`);
  plane.style.setProperty('--tile-font', `${Math.max(17, cardWidth * .063) * detail}px`);
  plane.style.setProperty('--tile-mono', `${Math.max(8, cardWidth * .022) * detail}px`);
  while (tiles.length > columns * rows) tiles.pop().button.remove();
  while (tiles.length < columns * rows) tiles.push(createTile());
  for (const tile of tiles) {
    tile.button.style.width = `${cardWidth * detail}px`;
    tile.button.style.height = `${cardHeight * detail}px`;
  }
  paint();
}

function paint() {
  const firstCol = Math.floor((-width / 2 - x) / stepX) - 1;
  const firstRow = Math.floor((-height / 2 - y) / stepY) - 1;
  const lead = 48 + Math.min(240, Math.abs(goalX - x) + Math.abs(goalY - y));
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const column = firstCol + col, line = firstRow + row;
      const px = column * stepX + x, py = line * stepY + y;
      const tile = tiles[row * columns + col];
      const left = px - cardWidth / 2, right = px + cardWidth / 2;
      const top = py - cardHeight / 2, bottom = py + cardHeight / 2;
      const corners = [projectPoint(left, top), projectPoint(right, top), projectPoint(left, bottom), projectPoint(right, bottom)];
      const edgeX = width / 2 + lead + (tile.visible ? 40 : 0), edgeY = height / 2 + lead + (tile.visible ? 40 : 0);
      const visible = Math.min(corners[0].x, corners[2].x) < edgeX && Math.max(corners[1].x, corners[3].x) > -edgeX
        && Math.min(corners[0].y, corners[1].y) < edgeY && Math.max(corners[2].y, corners[3].y) > -edgeY;
      if (tile.visible !== visible) {
        tile.visible = visible;
        tile.button.style.visibility = visible ? 'visible' : 'hidden';
        tile.button.classList.toggle('is-loading', visible && !tile.ready);
        const usable = visible && projects.length > 0;
        tile.button.tabIndex = usable ? 0 : -1;
        tile.button.setAttribute('aria-hidden', String(!usable));
      }
      if (!visible) continue;
      const index = projects.length ? modulo(column + line * 5, projects.length) : -1;
      if (tile.index !== index) {
        const project = projects[index];
        tile.index = index;
        tile.button.dataset.project = index;
        tile.button.setAttribute('aria-label', `View ${project.title}`);
        tile.image.src = project.image;
        tile.ready = tile.image.complete || loadedImages.has(tile.image.src);
        tile.button.classList.toggle('is-loading', !tile.ready);
        tile.image.alt = project.title.toLowerCase() === 'untitled thumbnail'
          ? 'Minecraft thumbnail design by Atomm'
          : `${project.title} — Minecraft thumbnail by Atomm`;
        tile.category.textContent = `MINECRAFT\n${project.kind.toUpperCase()}`;
      }
      tile.button.style.transform = projectRectangle(corners, cardWidth * detail, cardHeight * detail);
      // Pictures lean towards the cursor. Flat, and in quarter pixels: as 3D layers of their own, every tile needed an extra drawing pass.
      const shiftX = Math.round(clamp((cursorX - px) / (stepX * 1.5), -1, 1) * 36 * lens) / 4;
      const shiftY = Math.round(clamp((cursorY - py) / (stepX * 1.5), -1, 1) * 36 * lens) / 4;
      if (tile.shiftX !== shiftX || tile.shiftY !== shiftY) {
        tile.shiftX = shiftX; tile.shiftY = shiftY;
        tile.image.style.transform = `translate(${shiftX * detail}px,${shiftY * detail}px) scale(1.045)`;
      }
    }
  }
}

function tick(time) {
  frame = 0;
  const dt = clamp(time - lastTime, 0, 40);
  lastTime = time;
  const drifting = isDrifting();
  if (drifting) { goalX -= dt * .018; goalY -= dt * .007; }
  const moveBlend = reducedMotion.matches ? 1 : 1 - Math.pow(.82, dt / 16.67);
  const lensBlend = reducedMotion.matches ? 1 : 1 - Math.pow(.88, dt / 16.67);
  x += (goalX - x) * moveBlend;
  y += (goalY - y) * moveBlend;
  lens += (lensGoal - lens) * lensBlend;
  if (Math.abs(goalX - x) < .1) x = goalX;
  if (Math.abs(goalY - y) < .1) y = goalY;
  if (Math.abs(lensGoal - lens) < .001) lens = lensGoal;
  paint();
  // Drifting alone is so slow that 50 to 70 steps a second look the same as every refresh of a fast screen. Dragging and the mouse get them all.
  if (drifting && lens === lensGoal && Math.abs(goalX - x) + Math.abs(goalY - y) < 4) rest = setTimeout(() => { rest = 0; frame = requestAnimationFrame(tick); }, 12);
  else if (drifting || x !== goalX || y !== goalY || lens !== lensGoal) frame = requestAnimationFrame(tick);
}

function wake() {
  if (frame) return;
  if (rest) { clearTimeout(rest); rest = 0; } else lastTime = performance.now();
  frame = requestAnimationFrame(tick);
}
function moveBy(dx, dy) { goalX += dx; goalY += dy; wake(); }
function resetView() {
  goalX = 0; goalY = 0; lensGoal = 0; wake();
}

viewport.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointer) return;
  const tile = event.target.closest('.project-tile');
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: goalX, startY: goalY,
    project: tile ? Number(tile.dataset.project) : null, distance: 0 };
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.add('is-dragging');
});
viewport.addEventListener('pointermove', event => {
  if (event.pointerType === 'mouse') {
    const bounds = viewport.getBoundingClientRect();
    cursorX = event.clientX - bounds.left - width / 2;
    cursorY = event.clientY - bounds.top - height / 2;
    lensGoal = effects && !reducedMotion.matches ? 1 : 0;
    wake();
  }
  if (!pointer || pointer.id !== event.pointerId) return;
  const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
  pointer.distance = Math.max(pointer.distance, Math.hypot(dx, dy));
  const speed = event.pointerType === 'touch' ? 1.65 : 1.3;
  goalX = pointer.startX + dx * speed;
  goalY = pointer.startY + dy * speed;
  wake();
});
function releasePointer(event, cancelled = false) {
  if (!pointer || pointer.id !== event.pointerId) return;
  const previous = pointer;
  pointer = null;
  viewport.classList.remove('is-dragging');
  if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
  if (!cancelled && previous.distance < 7 && previous.project !== null) openProject(previous.project);
  wake();
}
viewport.addEventListener('pointerup', event => releasePointer(event));
viewport.addEventListener('pointercancel', event => releasePointer(event, true));
viewport.addEventListener('lostpointercapture', event => releasePointer(event, true));
viewport.addEventListener('pointerleave', () => { lensGoal = 0; wake(); });
$('.gallery').addEventListener('wheel', event => {
  if (event.ctrlKey) return;
  if (projectDialog.open || searchDialog.open || contactDialog.open) return;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
  moveBy(-event.deltaX * unit, -event.deltaY * unit);
}, { passive: true });

const comparison = $('#comparison');
const comparisonRange = $('#comparison-range');
let processVersion = 0, comparing = false, sweep = 0;
let comparePosition = 50, compareGoal = 50, compareFrame = 0, compareTime = 0;
function showComparison(position) {
  comparePosition = position;
  comparison.style.setProperty('--compare-position', `${position.toFixed(3)}%`);
}
// The handle glides to the pointer instead of jumping to it.
function followComparison(now) {
  const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(now - compareTime, 50) / 45);
  compareTime = now;
  const gap = compareGoal - comparePosition;
  showComparison(Math.abs(gap) < .02 ? compareGoal : comparePosition + gap * blend);
  compareFrame = comparePosition === compareGoal ? 0 : requestAnimationFrame(followComparison);
}
// Slides the handle across once, to show that it moves. Any input from the visitor takes over.
function sweepComparison() {
  const startedAt = performance.now();
  const step = now => {
    const progress = clamp((now - startedAt) / 3600, 0, 1);
    const eased = progress * progress * progress * (progress * (progress * 6 - 15) + 10);
    showComparison(50 + Math.sin(eased * Math.PI * 2) * 30);
    sweep = progress < 1 ? requestAnimationFrame(step) : 0;
  };
  sweep = requestAnimationFrame(step);
}
const takeOver = () => {
  if (!sweep) return;
  cancelAnimationFrame(sweep); sweep = 0;
  comparisonRange.value = compareGoal = comparePosition;
};
comparisonRange.addEventListener('pointerdown', () => { takeOver(); comparing = true; });
comparisonRange.addEventListener('keydown', takeOver);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { comparing = false; });
comparisonRange.addEventListener('input', () => {
  const value = Number(comparisonRange.value);
  takeOver();
  comparisonRange.value = compareGoal = value;
  if (!compareFrame) { compareTime = performance.now(); compareFrame = requestAnimationFrame(followComparison); }
  comparisonRange.setAttribute('aria-valuetext', `Showing ${Math.round(compareGoal)}% of the before image`);
});
let comparisonVisible = !('IntersectionObserver' in window);
if (!comparisonVisible) new IntersectionObserver(([entry]) => { comparisonVisible = entry.isIntersecting; }).observe(comparison);
if (!reducedMotion.matches) setInterval(() => {
  if (comparing || sweep || !effects || !comparisonVisible) return;
  processVersion = (processVersion + 1) % 2;
  document.querySelectorAll('[data-process-pair]').forEach(pair => {
    const active = Number(pair.dataset.processPair) === processVersion;
    pair.classList.toggle('is-active', active);
    pair.setAttribute('aria-hidden', String(!active));
  });
}, 3000);

let reviews = [], reviewPage = 0, reviewsPerPage = 0;
const fittingReviews = () => matchMedia('(min-width: 1024px)').matches ? 3 : matchMedia('(min-width: 701px)').matches ? 2 : 1;
function renderReviews(direction = 0) {
  const perPage = reviewsPerPage = fittingReviews();
  const pages = Math.max(1, Math.ceil(reviews.length / perPage));
  reviewPage = clamp(reviewPage, 0, pages - 1);
  $('#review-page').textContent = `${reviewPage + 1} of ${pages}`;
  $('#review-prev').disabled = pages <= 1;
  $('#review-next').disabled = pages <= 1;
  const cards = $('#review-cards');
  cards.replaceChildren();
  for (const review of reviews.slice(reviewPage * perPage, (reviewPage + 1) * perPage)) {
    const card = document.createElement('article');
    card.className = 'review-card';
    const quote = document.createElement('span');
    quote.className = 'quote'; quote.textContent = '“'; quote.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('p'); copy.textContent = review.text;
    const author = document.createElement('div'); author.className = 'review-author';
    const avatar = document.createElement('img'); avatar.src = review.avatar; avatar.alt = '';
    const details = document.createElement('span');
    const name = document.createElement('strong'); name.textContent = review.name;
    const subs = document.createElement('small'); subs.textContent = `${review.subscribers} subscribers`;
    details.append(name, subs); author.append(avatar, details); card.append(quote, copy, author); cards.append(card);
  }
  if (direction && !reducedMotion.matches) [...cards.children].forEach((card, index) => card.animate(
    [{ opacity: 0, transform: `translateX(${direction * 44}px)` }, { opacity: 1, transform: 'none' }],
    { duration: 420, delay: index * 70, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
}
const turnReviews = step => { reviewPage = modulo(reviewPage + step, Math.max(1, Math.ceil(reviews.length / fittingReviews()))); renderReviews(step); };
$('#review-prev').addEventListener('click', () => turnReviews(-1));
$('#review-next').addEventListener('click', () => turnReviews(1));
fetch('reviews.json').then(response => response.json()).then(data => { reviews = data; renderReviews(); }).catch(() => { $('#review-page').textContent = 'Reviews unavailable'; });
addEventListener('resize', () => { if (fittingReviews() !== reviewsPerPage) renderReviews(); });

function renderClients(clients) {
  const grid = $('#client-grid');
  grid.replaceChildren();
  const subscriberCount = client => {
    if (Number(client.subscriberCount) > 0) return Number(client.subscriberCount);
    const match = String(client.subscriberLabel || '').replace(/,/g, '').match(/([\d.]+)\s*([KMB])?/i);
    if (!match) return 0;
    return Number(match[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[String(match[2] || '').toUpperCase()] || 1);
  };
  const extraCards = [];
  for (const [index, client] of [...clients].sort((a, b) => subscriberCount(b) - subscriberCount(a)).entries()) {
    const card = document.createElement('a');
    card.className = 'client-card';
    card.style.setProperty('--i', index % 7);
    if (index >= 7) { card.hidden = true; extraCards.push(card); }
    card.href = 'https://www.youtube.com/channel/' + encodeURIComponent(client.channelId);
    card.target = '_blank';
    card.rel = 'noopener noreferrer';
    const avatar = document.createElement('img');
    avatar.src = client.thumbnail;
    avatar.alt = client.name + ' channel profile';
    avatar.loading = 'lazy';
    avatar.decoding = 'async';
    const name = document.createElement('strong');
    name.textContent = client.name;
    const subscribers = document.createElement('span');
    subscribers.textContent = client.subscriberLabel || '';
    card.append(avatar, name, subscribers);
    grid.append(card);
  }
  const invite = document.createElement('a');
  invite.href = 'https://discord.com/users/918805964965171220';
  invite.target = '_blank';
  invite.rel = 'noopener noreferrer';
  invite.setAttribute('aria-label', 'Connect with Atomm on Discord');
  invite.className = 'client-card client-card--invite';
  invite.style.setProperty('--i', 7);
  const addMark = document.createElement('span');
  addMark.className = 'client-invite-mark';
  addMark.setAttribute('aria-hidden', 'true');
  addMark.textContent = '+';
  const inviteName = document.createElement('strong');
  inviteName.textContent = 'You?';
  const inviteSubscribers = document.createElement('span');
  inviteSubscribers.textContent = '??? subscribers';
  invite.append(addMark, inviteName, inviteSubscribers);
  grid.append(invite);
  const more = $('#clients-more');
  more.hidden = !extraCards.length;
  more.onclick = () => {
    const expand = more.getAttribute('aria-expanded') !== 'true';
    for (const card of extraCards) card.hidden = !expand;
    more.setAttribute('aria-expanded', String(expand));
    more.textContent = expand ? 'Show less' : 'Show more';
    if (!expand) more.scrollIntoView({ block: 'center' });
  };
}
fetch('clients.json').then(response => {
  if (!response.ok) throw new Error('Client data unavailable');
  return response.json();
}).then(renderClients).catch(() => {
  const message = document.createElement('p');
  message.className = 'clients-empty';
  message.textContent = 'Client list is unavailable right now.';
  $('#client-grid').replaceChildren(message);
});

const viewsCounter = $('#views-counter');
const animateViews = () => {
  if (reducedMotion.matches) {
    viewsCounter.textContent = '60';
    return;
  }
  const startedAt = performance.now();
  const duration = 1000;
  const step = now => {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    viewsCounter.textContent = String(Math.floor(eased * 60));
    if (progress < 1) requestAnimationFrame(step);
    else viewsCounter.textContent = '60';
  };
  requestAnimationFrame(step);
};
if ('IntersectionObserver' in window) {
  const impactObserver = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    impactObserver.disconnect();
    animateViews();
  }, { threshold: 0.35 });
  impactObserver.observe($('.impact-stat'));
} else {
  animateViews();
}

function openProject(index) {
  if (!projects.length) return;
  activeProject = modulo(index, projects.length);
  const project = projects[activeProject];
  $('#project-image').src = project.image;
  $('#project-image').alt = `${project.title} artwork`;
  lensGoal = 0;
  wake();
  if (!projectDialog.open) projectDialog.showModal();
}

const searchInput = $('#search-input');
const searchResults = $('#search-results');
let searchSelection = 0;
let shownSearchItems = [];
const searchPages = [
  { label: 'Portfolio', type: 'PAGE', target: '#work' },
  { label: 'Testimonials', type: 'PAGE', target: '#testimonials' },
  { label: 'Reviews', type: 'PAGE', target: '#reviews' },
  { label: 'Behind the Layers', type: 'PAGE', target: '#mdh' },
  { label: 'About Atom', type: 'PAGE', target: '#about' },
  { label: 'Questions? Answers.', type: 'PAGE', target: '#faq' },
  { label: 'Contact Atom', type: 'WINDOW', action: 'contact' },
];
function chooseSearchItem(index) {
  const item = shownSearchItems[index];
  if (!item) return;
  searchDialog.close();
  if (item.projectIndex !== undefined) {
    openProject(item.projectIndex);
  } else if (item.action === 'contact') {
    contactDialog.showModal();
  } else {
    document.querySelector(item.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
function renderSearch() {
  const query = searchInput.value.trim().toLowerCase();
  searchResults.replaceChildren();
  shownSearchItems = searchPages.filter(item => item.label.toLowerCase().includes(query));
  searchSelection = clamp(searchSelection, 0, Math.max(0, shownSearchItems.length - 1));
  shownSearchItems.forEach((item, index) => {
    const result = document.createElement('button');
    result.className = 'command-result';
    result.type = 'button';
    result.dataset.index = String(index);
    result.setAttribute('role', 'option');
    result.setAttribute('aria-selected', String(index === searchSelection));
    const name = document.createElement('span');
    name.textContent = item.label;
    const meta = document.createElement('span');
    meta.className = 'command-result-meta';
    const type = document.createElement('span');
    type.className = 'command-result-type';
    type.textContent = item.type;
    meta.append(type);
    if (index === searchSelection) {
      const enter = document.createElement('span');
      enter.className = 'command-enter';
      enter.textContent = 'Enter';
      meta.append(enter);
    }
    result.append(name, meta);
    result.addEventListener('mouseenter', () => {
      searchSelection = index;
      searchResults.querySelectorAll('.command-result').forEach((row, rowIndex) => {
        row.setAttribute('aria-selected', String(rowIndex === index));
        const meta = row.querySelector('.command-result-meta');
        meta.querySelector('.command-enter')?.remove();
        if (rowIndex === index) {
          const enter = document.createElement('span');
          enter.className = 'command-enter'; enter.textContent = 'Enter'; meta.append(enter);
        }
      });
    });
    result.addEventListener('click', () => chooseSearchItem(index));
    searchResults.append(result);
  });
  if (!searchResults.childElementCount) {
    const empty = document.createElement('p');
    empty.className = 'command-empty';
    empty.textContent = 'No results found.';
    searchResults.append(empty);
  }
}
function openSearch() {
  if (searchDialog.open) return;
  searchInput.value = '';
  searchSelection = 0;
  renderSearch();
  searchDialog.showModal();
  searchInput.focus();
}
$('#search-open').addEventListener('click', openSearch);
searchInput.addEventListener('input', () => { searchSelection = 0; renderSearch(); });
searchInput.addEventListener('keydown', event => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    searchSelection = modulo(searchSelection + direction, Math.max(1, shownSearchItems.length));
    renderSearch();
    searchResults.querySelector(`[data-index="${searchSelection}"]`)?.scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'Enter') {
    event.preventDefault();
    chooseSearchItem(searchSelection);
  }
});
$('#contact-open').addEventListener('click', () => contactDialog.showModal());
for (const selector of ['#home', '#reset', '#reset-top']) $(selector).addEventListener('click', resetView);
$('#previous').addEventListener('click', () => moveBy(stepX, 0));
$('#next').addEventListener('click', () => moveBy(-stepX, 0));
$('#motion-toggle').addEventListener('click', event => {
  effects = !effects;
  lensGoal = 0;
  document.documentElement.classList.toggle('motion-paused', !effects);
  const button = event.currentTarget;
  button.setAttribute('aria-pressed', String(!effects));
  button.setAttribute('aria-label', effects ? 'Pause motion' : 'Resume motion');
  button.title = effects ? 'Pause motion' : 'Resume motion';
  button.querySelector('path').setAttribute('d', effects ? 'M9 5v14M15 5v14' : 'M8 5l11 7-11 7z');
  wake();
});
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
}));
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
    event.preventDefault(); openSearch(); return;
  }
  // Past the gallery, or on a slider, these keys keep their normal job.
  if (!galleryVisible || event.target.closest?.('input') || document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey) return;
  const moves = { ArrowLeft: [stepX * .7, 0], ArrowRight: [-stepX * .7, 0], ArrowUp: [0, stepY * .7], ArrowDown: [0, -stepY * .7] };
  if (moves[event.key]) { event.preventDefault(); moveBy(...moves[event.key]); }
  else if (event.key === 'Home') { event.preventDefault(); resetView(); }
});
const loadStartedAt = performance.now();
async function loadProjects() {
  const status = $('#gallery-status');
  try {
    let response;
    // Only the local server has this route; asking for it on the live site just delays the gallery.
    if (['localhost', '127.0.0.1'].includes(location.hostname)) {
      try { response = await fetch('/api/projects', { cache: 'no-store' }); } catch { /* Use the static data file below. */ }
    }
    if (!response?.ok) response = await fetch('data/projects.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Project data unavailable');
    const data = await response.json();
    const next = (data.projects || []).filter(project => project.image || project.imageUrl).map(project => ({
      id: project.id, title: project.title || 'Untitled thumbnail', kind: 'Thumbnail', image: project.image || project.imageUrl,
    }));
    const snapshot = JSON.stringify(next);
    if (snapshot === projectSnapshot) return;
    const currentId = projects[activeProject]?.id;
    projects = next;
    projectSnapshot = snapshot;
    tiles.forEach(tile => { tile.index = -1; tile.visible = null; });
    status.hidden = projects.length > 0;
    status.classList.toggle('sr-only', projects.length > 0);
    plane.hidden = !projects.length;
    status.textContent = projects.length ? '' : 'No thumbnails here yet.';
    if (!columns) measure();
    else paint();
    // If the skeleton is already showing, thumbnails fade into it instead of the whole gallery zooming in.
    if (performance.now() - loadStartedAt < SKELETON_DELAY) plane.classList.add('is-ready');
    wake();
    if (searchDialog.open) renderSearch();
    if (projectDialog.open) {
      const index = projects.findIndex(project => project.id === currentId);
      if (index < 0) projectDialog.close();
      else openProject(index);
    }
  } catch {
    if (!projects.length) {
      status.hidden = false;
      status.classList.remove('sr-only');
      plane.hidden = true;
      status.textContent = 'The thumbnails could not load. Refresh the page to try again.';
    }
  }
}
addEventListener('resize', measure);
measure();
loadProjects();
setInterval(() => { if (!document.hidden) loadProjects(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { loadProjects(); wake(); } });
plane.addEventListener('focusout', wake);
document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('close', wake));
if (hireCta && 'IntersectionObserver' in window) {
  const galleryObserver = new IntersectionObserver(([entry]) => {
    hireCta.hidden = entry.isIntersecting;
    galleryVisible = entry.isIntersecting;
    viewport.parentElement.classList.toggle('is-away', !galleryVisible);
    if (galleryVisible) wake();
  }, { threshold: 0 });
  galleryObserver.observe(viewport);
}
// The dotted background: waves of light run slowly over a grid of dots. The canvas has one pixel per dot; styles.css turns them into dots.
{
  const sheet = $('#dots'), canvas = sheet.firstElementChild, context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  const spacing = 16, black = 10; // The sheet is #0a0a0a.
  let across = 0, down = 0, first = 0, picture, pixels, bright, falling, rising, time = 0, last = performance.now();

  const layout = () => {
    const page = document.documentElement.clientWidth, box = sheet.getBoundingClientRect();
    const marginX = page % spacing / 2, marginY = box.height % spacing / 2;
    first = Math.max(0, Math.ceil((box.left - marginX - 2) / spacing));
    across = Math.min(Math.floor(page / spacing), Math.floor((box.right - marginX + 2) / spacing)) - first + 1;
    down = Math.floor(box.height / spacing) + 1;
    sheet.style.setProperty('--x', `${marginX + first * spacing - box.left - spacing / 2}px`);
    sheet.style.setProperty('--y', `${marginY - spacing / 2}px`);
    canvas.width = across; canvas.height = down;
    canvas.style.width = `${across * spacing}px`; canvas.style.height = `${down * spacing}px`;
    picture = context.createImageData(across, down);
    pixels = new Uint32Array(picture.data.buffer);
    falling = new Float32Array(across + down); rising = new Float32Array(across + down);
    // A few dots always shine at full strength.
    bright = Uint8Array.from(pixels, (_, k) => {
      const spark = Math.sin((first + k % across) * 12.34) * Math.cos(Math.floor(k / across) * 56.78);
      return spark > .98 ? 101 : spark < -.98 ? 93 : 0;
    });
    draw();
  };
  const draw = () => {
    for (let n = 0; n < across + down; n++) {
      const up = n + first - down;
      falling[n] = .5 * Math.sin((n + first) * .1 + time * .2);
      rising[n] = .5 * Math.sin(up * .1 + time * .8) + Math.sin(up * .05 + time * .8);
    }
    for (let row = 0, k = 0; row < down; row++) {
      for (let col = 0; col < across; col++, k++) {
        const wave = falling[col + row] + rising[col - row + down] - .1;
        const level = wave <= 0 ? black : bright[k] || black + 121 * Math.min(.6, wave * .8);
        pixels[k] = 0xff000000 + (level | 0) * 0x010101;
      }
    }
    context.putImageData(picture, 0, 0);
  };
  layout();
  addEventListener('resize', layout);
  // 25 small steps a second look the same as redrawing for every screen refresh.
  setInterval(() => {
    const now = performance.now(), passed = Math.min(now - last, 100);
    last = now;
    if (!effects || document.hidden || reducedMotion.matches) return;
    time += passed * .0016;
    draw();
  }, 40);
}
// Behind the Layers: each thumbnail opens into its layers, listed here from back to front.
// images/layers/<id>.webp is the finished thumbnail and <id>-<layer>.webp is one of its layers, with a preview of it in images/layers/small.
// The last layer is drawn in CSS from tint and at.
const layerSets = [
  { id: 'army', tint: '214 40 255', at: '50% 27%', alt: 'Finished Minecraft thumbnail: a character in black holds a purple mace between two armies, with a castle in a purple cave behind', layers: [
    ['cave', 'Cave', 'Vines and webs, far away'], ['castle', 'Castle', 'Frames the character’s head'], ['armies', 'Armies', 'Both rows lead to the middle'],
    ['character', 'Character', 'Cut out, so it stays sharp'], ['', 'Colour and light', 'Purple glow, dark edges']] },
  { id: 'lucky', tint: '255 206 84', at: '47% 38%', alt: 'Finished Minecraft thumbnail: an orange character with a pickaxe stands on a lucky block high above the land', layers: [
    ['world', 'World', 'Tiny, so it feels far below'], ['mist', 'Mist', 'Softens the ground'], ['blocks', 'Lucky blocks', 'Gold, so they stand out'],
    ['character', 'Character', 'Big and in the middle'], ['', 'Colour and light', 'Warm glow, dark edges']] },
  { id: 'runner', tint: '255 246 214', at: '24% 12%', alt: 'Finished Minecraft thumbnail: a red character runs away from a huge crowd between stone towers', layers: [
    ['sky', 'Sky', 'Blue, so the red stands out'], ['towers', 'Towers', 'Add height and depth'], ['crowd', 'Crowd', 'The reason to run'],
    ['character', 'Character', 'Huge, so you see it first'], ['', 'Colour and light', 'Bright daylight']] },
];
{
  const section = $('#mdh'), stage = $('#layers-stage'), stack = $('#layers-stack'), rows = $('#layers-rows');
  const pull = $('#layers-pull'), back = $('#layers-back'), next = $('#layers-next'), count = $('#layers-count');
  const smooth = 'cubic-bezier(.2,.8,.2,1)', depth = layerSets[0].layers.length;
  const wait = ms => new Promise(resolve => setTimeout(resolve, reducedMotion.matches ? 0 : ms));
  const pictures = {};
  let whole = stage.querySelector('.layers-whole');
  let current = 0, turn = 0, started = false, closing = false, touched = false, auto = true;
  let open = 0, goal = 0, tiltX = 0, tiltY = 0, aimX = 0, aimY = 0, last = 0, running = false;

  const picture = name => pictures[name] ??= (async () => {
    const image = new Image(1280, 720);
    image.src = `images/layers/${name}.webp`;
    try { await image.decode(); } catch (error) { delete pictures[name]; throw error; }
    return image;
  })();
  const loadLayers = set => Promise.all(set.layers.filter(([file]) => file).map(([file]) => picture(`${set.id}-${file}`)));

  stack.innerHTML = layerSets[0].layers.map(([file], i) => `<div class="layers-pane" style="--z:${i - 2}"><div class="layers-sheet">${file && '<img alt="" decoding="async" />'}</div><span class="layers-tag"></span></div>`).join('');
  rows.innerHTML = layerSets[0].layers.map(([file], i) => `<li><button class="layers-row" type="button" data-layer="${i}" aria-pressed="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 20 20 4"/></svg><span class="layers-mini">${file && '<img alt="" loading="lazy" decoding="async" />'}</span><span><strong></strong><small></small></span></button></li>`).reverse().join('');
  const rowOf = i => rows.children[depth - 1 - i].firstElementChild;

  // Fills the list, then the layers themselves, for one thumbnail.
  const fillRows = set => {
    section.style.setProperty('--tint', set.tint);
    section.style.setProperty('--at', set.at);
    count.textContent = `${layerSets.indexOf(set) + 1} / ${layerSets.length}`;
    set.layers.forEach(([file, name, note], i) => {
      const row = rowOf(i);
      row.setAttribute('aria-pressed', 'true');
      row.querySelector('strong').textContent = name;
      row.querySelector('small').textContent = note;
      if (file) row.querySelector('img').src = `images/layers/small/${set.id}-${file}.webp`;
    });
  };
  const fillStack = set => set.layers.forEach(([file, name], i) => {
    const pane = stack.children[i];
    pane.classList.remove('is-off');
    pane.querySelector('.layers-tag').textContent = name;
    if (file) pane.querySelector('img').src = `images/layers/${set.id}-${file}.webp`;
  });

  const draw = () => {
    const shown = [...stack.children].map(pane => !pane.classList.contains('is-off'));
    stack.style.setProperty('--o', open.toFixed(4));
    stack.style.setProperty('--t', Math.max(0, open * 4 - 3).toFixed(3));
    stack.style.transform = `translateY(${(-4.5 * open).toFixed(3)}%) rotateX(${((tiltX - 15.5) * open).toFixed(3)}deg) rotateY(${((tiltY - 36) * open).toFixed(3)}deg) scale(${(1 - .2 * open).toFixed(4)})`;
    // Fully together with every layer on, the finished thumbnail itself is shown.
    whole.style.opacity = shown.every(Boolean) ? Math.max(0, 1 - open / .06) : 0;
    stage.style.setProperty('--gap', shown[0] ? 0 : Math.max(0, 1 - open * 4));
    stage.classList.toggle('is-flat', !shown[depth - 1]);
    if (!touched) pull.value = open * 100;
    pull.style.setProperty('--p', `${pull.value}%`);
    pull.setAttribute('aria-valuetext', `${Math.round(pull.value)}% apart`);
  };
  const tick = now => {
    const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(50, now - last) / 150);
    last = now;
    open += (goal - open) * blend; tiltX += (aimX - tiltX) * blend; tiltY += (aimY - tiltY) * blend;
    running = Math.abs(goal - open) + (Math.abs(aimX - tiltX) + Math.abs(aimY - tiltY)) / 40 > .0008;
    if (!running) { open = goal; tiltX = aimX; tiltY = aimY; }
    draw();
    if (running) requestAnimationFrame(tick);
  };
  const move = () => { if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick); } };
  // Resolves when the layers are back together, or when something newer has started.
  const together = id => new Promise(resolve => { const check = () => open < .02 || id !== turn ? resolve() : requestAnimationFrame(check); check(); });
  // The ring on the next arrow is the timer: when it is full, the thumbnail changes. CSS pauses it.
  const timer = on => {
    next.classList.remove('is-timing');
    if (on && !reducedMotion.matches) { void next.offsetWidth; next.classList.add('is-timing'); }
  };
  // Once a visitor uses the slider or the list, it stops changing by itself until they press an arrow.
  const takeOver = () => { auto = false; timer(false); if (closing) { closing = false; turn++; } };
  const lift = i => {
    const active = i >= 0 && open > .3;
    stack.classList.toggle('is-picking', active);
    [...stack.children].forEach((pane, n) => pane.classList.toggle('is-lifted', active && n === i));
  };

  // Shows the finished thumbnail for a moment, then pulls it apart.
  async function present() {
    const id = turn;
    try { await loadLayers(layerSets[current]); } catch { return; }
    await wait(900);
    if (id !== turn || touched) return;
    goal = 1; move(); timer(auto);
    const following = layerSets[modulo(current + 1, layerSets.length)];
    Promise.all([picture(following.id), loadLayers(following)]).catch(() => {});
  }
  async function change(step, byItself = false) {
    const id = ++turn;
    timer(false);
    if (byItself) {
      closing = true; goal = 0; move();
      await together(id);
      if (id !== turn) return;
      closing = false;
    } else auto = true;
    const target = modulo(current + step, layerSets.length), set = layerSets[target];
    stage.classList.add('is-busy');
    const finished = await picture(set.id).catch(() => null);
    if (id !== turn) return;
    stage.classList.remove('is-busy');
    if (!finished) { goal = 1; move(); return; }
    current = target;
    const card = finished.cloneNode();
    card.className = 'layers-whole'; card.alt = set.alt;
    back.before(card);
    stage.classList.add('is-leaving');
    lift();
    count.setAttribute('aria-live', byItself ? 'off' : 'polite');
    fillRows(set);
    if (!reducedMotion.matches) {
      [...rows.children].forEach((item, i) => item.firstElementChild.animate([{ opacity: 0, transform: `translateX(${step * 18}px)` }, { opacity: 1, transform: 'none' }], { duration: 340, delay: i * 45, easing: smooth, fill: 'backwards' }));
      await card.animate([{ opacity: 0, transform: `translateX(${step * 14}%) scale(.96)` }, { opacity: 1, transform: 'none' }], { duration: 480, easing: smooth }).finished.catch(() => {});
      if (id !== turn) return;
    }
    stage.querySelectorAll('.layers-whole').forEach(old => { if (old !== card) old.remove(); });
    whole = card; touched = false; open = goal = 0;
    fillStack(set); draw();
    stage.classList.remove('is-leaving');
    present();
  }

  back.addEventListener('click', () => change(-1));
  next.addEventListener('click', () => change(1));
  next.addEventListener('animationend', event => { if (event.animationName === 'layers-timer') change(1, true); });
  pull.addEventListener('input', () => { takeOver(); touched = true; goal = pull.value / 100; move(); });
  rows.addEventListener('click', event => {
    const row = event.target.closest('.layers-row');
    if (!row) return;
    takeOver();
    const show = row.getAttribute('aria-pressed') !== 'true';
    row.setAttribute('aria-pressed', String(show));
    stack.children[row.dataset.layer].classList.toggle('is-off', !show);
    if (!show) lift();
    draw();
  });
  const liftRow = event => { const row = event.target.closest('.layers-row'); if (row?.getAttribute('aria-pressed') === 'true') lift(Number(row.dataset.layer)); };
  rows.addEventListener('pointerover', event => { if (event.pointerType === 'mouse') liftRow(event); });
  rows.addEventListener('focusin', event => { if (event.target.matches(':focus-visible')) liftRow(event); });
  for (const type of ['pointerleave', 'focusout']) rows.addEventListener(type, () => lift());
  stage.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || !effects || reducedMotion.matches) return;
    const box = stage.getBoundingClientRect();
    aimY = ((event.clientX - box.left) / box.width - .5) * 14; aimX = (.5 - (event.clientY - box.top) / box.height) * 9;
    move();
  });
  stage.addEventListener('pointerleave', () => { aimX = aimY = 0; move(); });
  // On touch screens a sideways swipe over the picture changes it too.
  let swipe = null;
  stage.addEventListener('pointerdown', event => { swipe = event.pointerType === 'touch' ? event : null; });
  stage.addEventListener('pointerup', event => {
    if (!swipe) return;
    const dx = event.clientX - swipe.clientX, dy = event.clientY - swipe.clientY;
    swipe = null;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.5) change(dx < 0 ? 1 : -1);
  });

  whole.alt = layerSets[0].alt;
  fillRows(layerSets[0]);
  draw();
  const near = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    near.disconnect();
    fillStack(layerSets[current]);
    loadLayers(layerSets[current]).catch(() => {});
  }, { rootMargin: '700px' });
  near.observe(stage);
  new IntersectionObserver(([entry]) => {
    section.classList.toggle('is-live', entry.isIntersecting);
    if (entry.isIntersecting && !started) { started = true; present(); }
  }, { threshold: .55 }).observe(stage);
}

// Sections animate in the first time they are reached. Without JavaScript or with reduced motion, everything is simply visible.
if (!reducedMotion.matches && 'IntersectionObserver' in window) {
  const reveal = (selector, className, threshold = .2) => {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      entry.target.classList.add('is-in');
      // Reviews are rebuilt on resize, which would otherwise replay their entrance.
      if (entry.target.id === 'review-cards') setTimeout(() => entry.target.classList.remove('reveal-group', 'is-in'), 1500);
    }), { threshold });
    document.querySelectorAll(selector).forEach(element => { element.classList.add(className); observer.observe(element); });
  };
  reveal('#clients-title, #process-title, .content-section h2, .layers-top, .about-section p, .social-chips', 'reveal');
  reveal('.about-section > img', 'reveal-photo');
  reveal('#client-grid, #review-cards, #layers-rows, .faq-list', 'reveal-group', .05);
  const sweepObserver = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    sweepObserver.disconnect();
    if (effects) sweepComparison();
  }, { threshold: .55 });
  sweepObserver.observe(comparison);
}

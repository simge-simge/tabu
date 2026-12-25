const categories = [
  { id: 'klasik', name: 'Klasik', detail: 'Yasaklı kelimeleri kullanmadan anlat.', icon: '✦', color: 'orange' },
  { id: 'cizim', name: 'Çizim', detail: 'Konuşmadan çizerek anlat.', icon: '✎', color: 'purple' },
  { id: 'kukla', name: 'Kukla', detail: 'Kelimeyi kuklayla canlandır.', icon: '✋︎', color: 'green' },
  { id: '15_kelime', name: '15 Kelime', detail: 'En fazla 15 kelimeyle anlat.', icon: '15', color: 'yellow' },
];

// The numbered route in oyun_tahtasi.pdf, indexed from Başla to Bitiş.
// Each entry gives a column, row, and category index in the seven-by-seven artwork.
const boardRoute = [
  [0, 6, 0],
  [1, 6, 0], [2, 6, 0], [3, 6, 0],
  [4, 6, 1], [5, 6, 1], [6, 6, 1],
  [6, 5, 2], [6, 4, 2], [6, 3, 2],
  [6, 2, 3], [6, 1, 3], [6, 0, 3],
  [5, 0, 1], [4, 0, 0], [3, 0, 0], [2, 0, 1], [1, 0, 1],
  [0, 0, 2], [0, 1, 2], [0, 2, 3], [0, 3, 3],
  [0, 4, 0], [1, 4, 0], [2, 4, 0], [3, 4, 1], [4, 4, 1],
  [4, 3, 2], [4, 2, 2], [3, 2, 3], [2, 2, 3],
  [2, 3],
];
const finishPosition = boardRoute.length - 1;

const app = document.querySelector('#app');
const dialog = document.querySelector('#confirm-dialog');
const storageKey = 'tabu.game.v1';
const initialSettings = { duration: 60, passLimit: 3 };
const cards = new Map();
const decks = new Map(categories.map(({ id }) => [id, []]));
let { game = null, draft = null } = load();

function load() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

function save() {
  try {
    if (game || draft) localStorage.setItem(storageKey, JSON.stringify({ game, draft }));
    else localStorage.removeItem(storageKey);
  } catch {
    // The current tab still works when browser storage is unavailable.
  }
}

function replaceScreen(html, moveFocus = true) {
  app.innerHTML = html;
  if (moveFocus) app.querySelector('h1').focus();
}

function artwork() {
  return `<div class="artwork" aria-hidden="true">
    <div class="art-card art-back"><span>✦</span></div>
    <div class="art-card art-middle"><span>✳</span></div>
    <div class="art-card art-front"><span class="art-corner">✦</span><span class="art-center">✿</span><span class="art-corner">✦</span></div>
    <span class="art-spark first">✧</span><span class="art-spark second">✦</span>
  </div>`;
}

function settingsForm(mode, moveFocus = true) {
  const editing = mode === 'edit';
  const settings = editing ? game.settings : draft?.settings ?? initialSettings;
  replaceScreen(`<section class="setup-layout">
    <div class="setup-intro">
      <h1 tabindex="-1">${editing ? 'Tur ayarları' : 'Oyun kurulumu'}</h1>
      <p>${editing ? 'Değişiklikler bir sonraki turdan itibaren geçerli.' : 'Tur ayarlarını seç, takımları ekle ve oyuna başla.'}</p>
      ${artwork()}
    </div>
    <form id="settings-form" class="panel setup-form">
      ${editing ? '' : `<fieldset class="board-modes">
        <legend>Oyun modu</legend>
        <label class="board-mode">
          <input type="radio" name="boardMode" value="physical" checked>
          <span><strong>Basılı tahtayla</strong><small>Kategoriyi kendiniz seçin.</small></span>
        </label>
        <label class="board-mode">
          <input type="radio" name="boardMode" value="digital">
          <span><strong>Basılı tahta olmadan</strong><small>Tahtayı ve takım piyonlarını ekranda görün.</small></span>
        </label>
      </fieldset>`}
      <div id="rules"></div>
      ${editing ? '' : `<fieldset class="teams">
        <legend>Takımlar</legend>
        <div class="team-columns" aria-hidden="true"><span>Sıra</span><span>Takım adı</span></div>
        ${Array.from({ length: 4 }, (_, index) => {
          const number = index + 1;
          const required = number <= 2;
          return `<div class="team-row">
            <input type="number" name="order${number}" aria-label="${number}. takımın oyun sırası" min="1" max="999" step="1" value="${number}" ${required ? 'required' : ''}>
            <input type="text" name="team${number}" aria-label="${number}. takımın adı" placeholder="${number}. takım${required ? '' : ' (isteğe bağlı)'}" maxlength="32" ${required ? 'required' : ''}>
          </div>`;
        }).join('')}
      </fieldset>`}
      <div class="form-actions">
        ${editing ? '<button class="button ghost" type="button" data-action="cancel-settings">Vazgeç</button>' : ''}
        <button class="button primary" type="submit">${editing ? 'Kaydet' : 'Onayla'} <span aria-hidden="true">→</span></button>
      </div>
    </form>
  </section>`, moveFocus);

  const form = app.querySelector('form');
  form.querySelector('#rules').append(document.querySelector('#rules-template').content.cloneNode(true));
  form.querySelector(`[name="duration"][value="${settings.duration}"]`).checked = true;
  const passLimit = form.elements.passLimit;
  for (let limit = 0; limit <= 10; limit++) passLimit.add(new Option(limit, limit));
  passLimit.value = settings.passLimit;

  if (!editing && draft?.mode === 'digital') form.elements.boardMode.value = 'digital';
  if (!editing && draft?.teams) {
    draft.teams.forEach(({ name, order }, index) => {
      form.elements[`team${index + 1}`].value = name;
      form.elements[`order${index + 1}`].value = order;
    });
  }

  if (!editing) form.addEventListener('input', () => {
    clearTeamErrors(form);
    draft = { mode: form.elements.boardMode.value, settings: readSettings(form), teams: readTeamRows(form) };
    save();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (editing) {
      game.settings = readSettings(form);
    } else {
      const teams = readTeams(form);
      if (!teams) return;
      const boardMode = form.elements.boardMode.value;
      if (boardMode === 'digital') for (const team of teams) team.position = 0;
      game = { mode: boardMode, settings: readSettings(form), teams, turn: 0, roundNumber: 1, round: null, piles: {}, recent: [] };
      draft = null;
    }
    save();
    showBoard();
  });
}

function readSettings(form) {
  return { duration: Number(form.elements.duration.value), passLimit: Number(form.elements.passLimit.value) };
}

function readTeamRows(form) {
  return Array.from({ length: 4 }, (_, index) => ({
    name: form.elements[`team${index + 1}`].value,
    order: form.elements[`order${index + 1}`].value,
  }));
}

function clearTeamErrors(form) {
  for (const input of form.querySelectorAll('.team-row input')) input.setCustomValidity('');
}

function readTeams(form) {
  const teams = [];
  const rows = readTeamRows(form);
  for (const [index, row] of rows.entries()) {
    const name = row.name.trim();
    const order = Number(row.order);
    if (!name && index >= 2) continue;
    if (!name) {
      form.elements[`team${index + 1}`].setCustomValidity('Bir takım adı girin.');
      form.reportValidity();
      return null;
    }
    if (!Number.isInteger(order) || order < 1 || teams.some((team) => team.order === order)) {
      form.elements[`order${index + 1}`].setCustomValidity('Her takım için farklı bir pozitif sıra numarası girin.');
      form.reportValidity();
      return null;
    }
    teams.push({ name, order, points: 0 });
  }
  return teams.sort((first, second) => first.order - second.order);
}

function showBoard(moveFocus = true) {
  const digital = game.mode === 'digital';
  const currentTeam = game.teams[game.turn];
  const won = digital && currentTeam.position === finishPosition;
  const nextCategory = digital ? categories[boardRoute[currentTeam.position][2]] : null;
  replaceScreen(`<section class="board">
    <div class="view-tools">
      <span class="turn-pill"><span class="turn-dot"></span><b id="board-team"></b></span>
      <div class="tool-actions">
        ${won ? '' : '<button class="button ghost" data-action="settings">Ayarlar</button>'}
        <button class="button ghost" data-action="exit">Çıkış</button>
      </div>
    </div>
    <div class="board-heading">
      <h1 tabindex="-1">${digital ? 'Oyun tahtası' : 'Kategori seç'}</h1>
      ${won ? '' : `<p>${game.roundNumber}. tur <span aria-hidden="true">·</span> ${game.settings.duration} sn <span aria-hidden="true">·</span> ${game.settings.passLimit} pas hakkı</p>`}
    </div>
    ${digital ? digitalBoard(nextCategory) : `<div class="category-grid">
      ${categories.map(({ id, name, detail, icon, color }) => `<button class="category ${color}" data-category="${id}">
        <span class="category-icon" aria-hidden="true">${icon}</span><span class="category-arrow" aria-hidden="true">↗</span>
        <strong>${name}</strong><span>${detail}</span>
      </button>`).join('')}
    </div>`}
    <ul class="team-totals" aria-label="${digital ? 'Takım konumları ve puanları' : 'Takım puanları'}"></ul>
  </section>`, false);
  app.querySelector('#board-team').textContent = won ? `Kazanan takım: ${currentTeam.name}` : `Sıra ${currentTeam.name} takımında`;
  const totals = app.querySelector('.team-totals');
  for (const [index, team] of game.teams.entries()) {
    const item = document.createElement('li');
    item.classList.toggle('current-team', index === game.turn);
    const name = document.createElement('span');
    name.textContent = team.name;
    const points = document.createElement('strong');
    if (digital) {
      const token = document.createElement('span');
      token.className = `board-token token-${index}`;
      token.textContent = index + 1;
      token.setAttribute('aria-hidden', 'true');
      item.append(token);
    }
    points.textContent = digital ? `${positionLabel(team.position)} · ${team.points} puan` : `${team.points} puan`;
    item.append(name, points);
    totals.append(item);
  }
  if (moveFocus) app.querySelector('h1').focus();
}

function positionLabel(position) {
  if (position === 0) return 'Başla';
  if (position === finishPosition) return 'Bitiş';
  return `${position}. kare`;
}

function digitalBoard(category) {
  const occupied = new Map();
  for (const [index, team] of game.teams.entries()) {
    if (!occupied.has(team.position)) occupied.set(team.position, []);
    occupied.get(team.position).push(index);
  }
  return `<div class="digital-board ${category ? '' : 'board-finished'}">
    ${category ? `<section class="board-turn panel" aria-label="Sıradaki tur">
      <span class="word-category ${category.color}"><span aria-hidden="true">${category.icon}</span> ${category.name}</span>
      <p>${category.detail}</p>
      <button class="button primary" data-category="${category.id}">Turu başlat <span aria-hidden="true">→</span></button>
    </section>` : ''}
    <div class="board-map">
      <img src="./oyun_tahtasi.png" width="1325" height="1325" alt="Başla ve Bitiş arasında 1’den 30’a numaralanmış kareleri gösteren oyun tahtası">
      ${Array.from(occupied, ([position, teams]) => {
        const [column, row] = boardRoute[position];
        return `<div class="board-markers" aria-hidden="true" style="--marker-x: ${10.34 + column * 13.21}%; --marker-y: ${21.5 + row * 11.14}%">
          ${teams.map((index) => `<span class="board-token token-${index}">${index + 1}</span>`).join('')}
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

function shuffled(ids) {
  const result = [...ids];
  for (let index = result.length - 1; index > 0; index--) {
    const random = Math.floor(Math.random() * (index + 1));
    [result[index], result[random]] = [result[random], result[index]];
  }
  return result;
}

function drawCard(category) {
  if (!game.piles[category]?.length) game.piles[category] = shuffled(decks.get(category));
  const pile = game.piles[category];
  // Keep the shuffled order unless a different category recently showed the same word.
  const candidate = pile.findLastIndex((id) => !game.recent.includes(cards.get(id).key));
  const id = candidate === -1 ? pile.pop() : pile.splice(candidate, 1)[0];
  game.recent.push(cards.get(id).key);
  if (game.recent.length > 12) game.recent.shift();
  return id;
}

function startRound(category) {
  const countdownEnds = Date.now() + 3000;
  game.round = {
    category, countdownEnds, ends: countdownEnds + game.settings.duration * 1000, paused: null,
    correct: 0, violations: 0, passes: 0, card: null,
  };
  save();
  showCountdown();
}

function showCountdown(moveFocus = true) {
  replaceScreen(`<section class="countdown panel">
    <h1 tabindex="-1">Hazır ol!</h1>
    <p id="countdown-team"></p>
    <div class="countdown-number" id="countdown-number" aria-live="polite"></div>
  </section>`, false);
  app.querySelector('#countdown-team').textContent = game.teams[game.turn].name;
  paintClock(Date.now());
  if (moveFocus) app.querySelector('h1').focus();
}

function showRound(moveFocus = true) {
  const category = categories.find(({ id }) => id === game.round.category);
  replaceScreen(`<section class="round-layout">
    <header class="round-header panel">
      <div class="round-top">
        <div class="playing-team"><span>Oynayan takım</span><strong id="playing-team"></strong></div>
        <div class="round-clock" id="round-clock" role="timer" aria-label="Kalan süre"></div>
        <div class="tool-actions">
          <button class="button ghost" data-action="pause"></button>
          <button class="button ghost" data-action="end">Turu bitir</button>
          <button class="button ghost" data-action="exit">Çıkış</button>
        </div>
      </div>
      <dl class="round-stats" aria-label="Tur durumu" aria-live="polite">
        <div><dt>Toplam puan</dt><dd id="points"></dd></div>
        <div><dt>Doğru</dt><dd id="correct"></dd></div>
        <div><dt>Tabu</dt><dd id="violations"></dd></div>
        <div><dt>Kalan pas</dt><dd id="passes"></dd></div>
      </dl>
    </header>
    <article class="word-card panel ${category.color}">
      <span class="word-category"><span aria-hidden="true">${category.icon}</span> ${category.name}</span>
      <div class="word-body">
        <h1 id="round-word" tabindex="-1" aria-live="polite"></h1>
        <table id="forbidden" class="forbidden" hidden>
          <caption>Yasaklı kelimeler</caption>
          <tbody></tbody>
        </table>
      </div>
    </article>
    <footer class="round-actions">
      <button class="button score tabu" data-score="violations"><span aria-hidden="true">×</span> Tabu</button>
      <button class="button score pass" data-score="passes"><span aria-hidden="true">↪</span> Pas</button>
      <button class="button score correct" data-score="correct"><span aria-hidden="true">✓</span> Doğru</button>
    </footer>
  </section>`, false);
  app.querySelector('#playing-team').textContent = game.teams[game.turn].name;
  paintRound();
  if (moveFocus) app.querySelector('h1').focus();
}

function setText(element, value) {
  const label = String(value);
  if (element && element.textContent !== label) element.textContent = label;
}

function paintRound() {
  const round = game.round;
  const paused = round.paused !== null;
  const card = cards.get(round.card);
  setText(app.querySelector('#round-word'), paused ? 'Tur duraklatıldı' : card.word);
  const forbidden = app.querySelector('#forbidden');
  forbidden.hidden = paused || card.forbidden_words.length === 0;
  const rows = forbidden.tBodies[0];
  rows.replaceChildren();
  if (!forbidden.hidden) {
    for (const word of card.forbidden_words) {
      rows.insertRow().insertCell().textContent = word;
    }
  }
  setText(app.querySelector('[data-action="pause"]'), paused ? 'Devam et' : 'Duraklat');
  setText(app.querySelector('#points'), game.teams[game.turn].points);
  setText(app.querySelector('#correct'), round.correct);
  setText(app.querySelector('#violations'), round.violations);
  setText(app.querySelector('#passes'), `${game.settings.passLimit - round.passes}/${game.settings.passLimit}`);
  for (const button of app.querySelectorAll('[data-score]')) {
    button.disabled = paused || (button.dataset.score === 'passes' && round.passes >= game.settings.passLimit);
  }
  paintClock(Date.now());
}

function paintClock(now) {
  const { countdownEnds, ends, paused } = game.round;
  const countdown = Math.ceil((countdownEnds - now) / 1000);
  setText(app.querySelector('#countdown-number'), Math.max(1, countdown));
  const seconds = Math.max(0, Math.ceil((paused ?? (ends - now)) / 1000));
  const clock = app.querySelector('#round-clock');
  if (clock) {
    setText(clock, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    clock.classList.toggle('ending', seconds <= 10);
  }
}

function tick(moveFocus = true) {
  const round = game?.round;
  if (!round) return;
  const now = Date.now();
  if (round.paused === null && now >= round.ends) {
    finishRound(moveFocus);
    return;
  }
  if (!round.card && now >= round.countdownEnds) {
    round.card = drawCard(round.category);
    save();
    showRound(moveFocus);
    return;
  }
  paintClock(now);
}

function togglePause() {
  tick();
  const round = game.round;
  if (!round) return;
  const now = Date.now();
  if (round.paused === null) {
    if (now >= round.ends) return finishRound();
    round.paused = round.ends - now;
  } else {
    round.ends = now + round.paused;
    round.paused = null;
  }
  save();
  paintRound();
}

function score(action) {
  tick();
  const round = game.round;
  if (!round?.card || round.paused !== null) return;
  if (action === 'passes' && round.passes >= game.settings.passLimit) return;
  round[action]++;
  if (action === 'correct') game.teams[game.turn].points++;
  if (action === 'violations') game.teams[game.turn].points--;
  round.card = drawCard(round.category);
  save();
  paintRound();
}

function finishRound(moveFocus = true) {
  if (dialog.open) dialog.close('cancel');
  const team = game.teams[game.turn];
  if (game.mode === 'digital') {
    const { correct, violations } = game.round;
    team.position = Math.min(finishPosition, Math.max(0, team.position + correct - violations));
  }
  game.round = null;
  if (team.position !== finishPosition) {
    game.turn = (game.turn + 1) % game.teams.length;
    game.roundNumber++;
  }
  save();
  showBoard(moveFocus);
}

function confirmAction(action) {
  const exiting = action === 'exit';
  setText(dialog.querySelector('#dialog-title'), exiting ? 'Oyundan çıkılsın mı?' : 'Tur bitirilsin mi?');
  setText(dialog.querySelector('#dialog-description'), exiting ? 'Takımlar ve puanlar silinecek.' : 'Sıra bir sonraki takıma geçecek.');
  setText(dialog.querySelector('#dialog-accept'), exiting ? 'Oyundan çık' : 'Turu bitir');
  dialog.dataset.action = action;
  dialog.returnValue = 'cancel';
  dialog.showModal();
}

app.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.category) startRound(button.dataset.category);
  if (button.dataset.score) score(button.dataset.score);
  switch (button.dataset.action) {
    case 'settings': settingsForm('edit'); break;
    case 'cancel-settings': showBoard(); break;
    case 'pause': togglePause(); break;
    case 'end':
    case 'exit': confirmAction(button.dataset.action); break;
  }
});

dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'confirm') return;
  if (dialog.dataset.action === 'exit') {
    game = null;
    draft = null;
    save();
    settingsForm('start');
  } else if (game.round) {
    finishRound();
  }
});

async function init() {
  try {
    const response = await fetch('./kelime_kartlari_2000.json');
    if (!response.ok) throw new Error(`Deck request failed (${response.status})`);
    for (const card of await response.json()) {
      if (!decks.has(card.category)) continue;
      cards.set(card.id, { ...card, key: card.word.normalize('NFC').trim().toLocaleLowerCase('tr') });
      decks.get(card.category).push(card.id);
    }
    if ([...decks.values()].some((deck) => !deck.length)) throw new Error('A category has no cards');
  } catch {
    app.innerHTML = '<section class="panel notice"><h1>Kartlar yüklenemedi</h1><button type="button" class="button primary">Tekrar dene</button></section>';
    app.querySelector('button').addEventListener('click', () => location.reload());
    return;
  } finally {
    app.removeAttribute('aria-busy');
  }

  if (!game) settingsForm('start', false);
  else if (!game.round) showBoard(false);
  else if (game.round.paused === null && Date.now() >= game.round.ends) finishRound(false);
  else if (game.round.card) showRound(false);
  else if (Date.now() >= game.round.countdownEnds) tick(false);
  else showCountdown(false);

  setInterval(tick, 100);
  document.addEventListener('visibilitychange', () => tick(false));
  window.addEventListener('pageshow', () => tick(false));
}

init();

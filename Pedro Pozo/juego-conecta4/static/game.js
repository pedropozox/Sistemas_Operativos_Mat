'use strict';
const $ = id => document.getElementById(id);
const apiBase = new URL('./api/', location.href);
const pageUrl = new URL('./', location.href);
const storageKey = 'cuatro:sala:' + pageUrl.pathname;
let session = null, current = null, busy = false, polling = false;
const columnButtons = [], cells = [];
const example = [[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[0,0,0,2,0,0,0],[0,0,1,1,0,0,0],[0,2,2,1,2,0,0],[1,1,2,2,1,2,1]];
function message(text, error = false) { $('message').textContent = text; $('message').classList.toggle('error', error); }
function online(value) { $('connection').className = 'connection ' + (value ? 'online' : 'offline'); $('connection').replaceChildren(); const dot = document.createElement('i'); $('connection').append(dot, document.createTextNode(value ? 'Servidor conectado' : 'Sin conexión')); }
async function api(path, data, token) {
  const headers = {};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  let response;
  try {
    response = await fetch(new URL(path, apiBase), {method: data === undefined ? 'GET' : 'POST', headers, body: data === undefined ? undefined : JSON.stringify(data), signal: controller.signal, cache: 'no-store'});
  } catch (_) { online(false); throw new Error('No llegamos al servidor. Revisa la red y que Ubuntu esté encendido.'); }
  finally { clearTimeout(timer); }
  online(true);
  let result;
  try { result = await response.json(); } catch (_) { throw new Error('El servidor no devolvió una respuesta del juego. Revisa la dirección.'); }
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la solicitud.');
  return result;
}
for (let col = 0; col < 7; col++) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'column'; button.textContent = '↓';
  button.setAttribute('aria-label', 'Poner ficha en la columna ' + (col + 1));
  button.title = 'Columna ' + (col + 1); button.disabled = true;
  button.addEventListener('click', () => move(col));
  $('columns').append(button); columnButtons.push(button);
}
for (let row = 0; row < 6; row++) {
  const rowElement = document.createElement('div'); rowElement.className = 'board-row'; rowElement.setAttribute('role', 'row');
  cells[row] = [];
  for (let col = 0; col < 7; col++) {
    const cell = document.createElement('div'); cell.setAttribute('role', 'cell');
    rowElement.append(cell); cells[row][col] = cell;
  }
  $('board').append(rowElement);
}
function paint(board, winning = []) {
  const win = new Set(winning.map(([r,c]) => r + ':' + c));
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    cells[r][c].className = 'cell' + (board[r][c] ? ' p' + board[r][c] : '') + (win.has(r + ':' + c) ? ' winning' : '');
    cells[r][c].setAttribute('aria-label', `Fila ${r + 1}, columna ${c + 1}: ${board[r][c] ? 'jugador ' + board[r][c] : 'vacía'}`);
  }
}
function enableColumns() {
  columnButtons.forEach((button, c) => { button.disabled = busy || !session || !current || current.status !== 'playing' || current.turn !== session.seat || !!current.board[0][c]; });
}
function renderRoom(room) {
  if (current?.code === room.code && current.version > room.version) return;
  current = room;
  $('lobby').hidden = true; $('room-panel').hidden = false;
  $('active-code').textContent = room.code; $('your-seat').textContent = 'JUGADOR ' + session.seat;
  const player = seat => room.players.find(p => p.seat === seat)?.name || 'Esperando a tu compa';
  $('player-one').textContent = player(1); $('player-two').textContent = player(2);
  $('move-count').textContent = String(room.board.flat().filter(Boolean).length).padStart(2, '0') + ' jugadas';
  if (room.status === 'waiting') $('turn').textContent = 'Esperando al segundo jugador…';
  else if (room.status === 'won') $('turn').textContent = `¡${player(room.winner)} conectó cuatro y ganó!`;
  else if (room.status === 'draw') $('turn').textContent = 'Tablero lleno. ¡Empate!';
  else $('turn').textContent = room.turn === session.seat ? 'Tu turno. Elige una de las flechas.' : `Turno de ${player(room.turn)}. Mira su siguiente movimiento.`;
  $('room-help').textContent = room.status === 'waiting' ? 'Tu compa abre el enlace, escribe su nombre y pulsa Entrar.' : 'Ambos ven la misma partida. Se actualiza aproximadamente cada segundo.';
  paint(room.board, room.winning); enableColumns();
}
function save(result) {
  session = {code: result.room.code, token: result.token, seat: result.seat};
  try { localStorage.setItem(storageKey, JSON.stringify(session)); } catch (_) { message('Esta pestaña conserva tu acceso. El navegador no permitió guardarlo para después.'); }
  renderRoom(result.room);
}
function showLobby() {
  session = null; current = null;
  try { localStorage.removeItem(storageKey); } catch (_) {}
  $('lobby').hidden = false; $('room-panel').hidden = true;
  $('player-one').textContent = 'Jugador 1'; $('player-two').textContent = 'Jugador 2';
  $('turn').textContent = 'Tablero de muestra. Crea una sala para empezar.';
  $('move-count').textContent = 'VISTA PREVIA'; paint(example); enableColumns();
}
async function enterRoom(joining) {
  if (busy || !$('room-form').reportValidity()) return;
  const code = $('code').value.trim().toUpperCase();
  if (joining && !/^[A-Z2-9]{6}$/.test(code)) return message('El código de la sala tiene 6 letras o números.', true);
  busy = true; $('create').disabled = $('join').disabled = true; message('Conectando con la sala…');
  try {
    const result = await api(joining ? `rooms/${code}/join` : 'rooms', {name: $('name').value.trim()});
    message(joining ? '¡Dentro! Ya pueden jugar desde las dos computadoras.' : 'Sala creada. Comparte el código o el enlace con tu compa.');
    save(result);
  } catch (error) { message(error.message, true); }
  finally { busy = false; $('create').disabled = $('join').disabled = false; enableColumns(); }
}
$('room-form').addEventListener('submit', event => { event.preventDefault(); enterRoom(false); });
$('join').addEventListener('click', () => enterRoom(true));
$('code').addEventListener('input', () => { $('code').value = $('code').value.toUpperCase().replace(/[^A-Z2-9]/g, ''); });
$('code').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); enterRoom(true); } });
async function move(column) {
  if (busy || !session || !current || current.turn !== session.seat) return;
  busy = true; enableColumns(); const code = session.code;
  try {
    const result = await api(`rooms/${code}/moves`, {column, version: current.version}, session.token);
    if (session?.code === code) { renderRoom(result.room); message('Ficha guardada en el servidor.'); }
  } catch (error) { message(error.message, true); await poll(); }
  finally { busy = false; enableColumns(); }
}
async function poll() {
  if (!session || polling) return;
  polling = true; const code = session.code;
  try { const result = await api(`rooms/${code}`); if (session?.code === code) renderRoom(result.room); }
  catch (error) { message(error.message + ' Volveremos a intentarlo.', true); }
  finally { polling = false; }
}
$('leave').addEventListener('click', () => {
  const finished = current && ['won', 'draw'].includes(current.status);
  if (!finished && !confirm('Salir no borra la partida, pero este navegador dejará de recordar tu asiento. ¿Quieres salir?')) return;
  showLobby(); message('Ya puedes crear otra sala. La partida anterior queda guardada.');
});
async function copy(text) {
  try { if (!navigator.clipboard) throw new Error(); await navigator.clipboard.writeText(text); message('Enlace copiado. Envíalo a tu compa.'); }
  catch (_) { message('Copia este enlace: ' + text); }
}
$('share-url').textContent = location.protocol === 'file:' ? 'http://IP-DE-UBUNTU/juego/' : pageUrl.href;
$('copy-url').addEventListener('click', () => copy($('share-url').textContent));
$('copy-link').addEventListener('click', () => { if (session) { const link = new URL(pageUrl); link.searchParams.set('sala', session.code); copy(link.href); } });
const requested = new URL(location.href).searchParams.get('sala');
if (requested && /^[A-Z2-9]{6}$/.test(requested)) $('code').value = requested;
let remembered;
try { remembered = JSON.parse(localStorage.getItem(storageKey) || 'null'); } catch (_) {}
showLobby();
if (remembered && /^[A-Z2-9]{6}$/.test(remembered.code) && [1,2].includes(remembered.seat) && typeof remembered.token === 'string') {
  if (!requested || requested === remembered.code) {
    session = remembered;
    try { localStorage.setItem(storageKey, JSON.stringify(session)); } catch (_) {}
    poll();
  }
}
if (location.protocol === 'file:') { online(false); message('Vista del HTML. Para jugar entre computadoras, abre la dirección del servidor Ubuntu.', true); }
else { api('health').catch(error => message(error.message, true)); setInterval(() => { if (session) poll(); else api('health').catch(() => {}); }, 1400); }

const questions = [
  {q:'Tu compa escribe localhost en su PC. ¿A qué equipo está entrando?', a:['A tu máquina virtual Ubuntu','A su propio computador','Al router de la red'], correct:1, why:'localhost siempre apunta al equipo donde se abre el navegador. Tu compa necesita la IP de la VM, seguida de /juego/.'},
  {q:'¿Quién recibe la conexión del navegador en el puerto 80?', a:['nginx','SQLite','El editor de código'], correct:0, why:'nginx es la puerta de entrada. Reenvía las peticiones de /juego/ a Gunicorn, que escucha dentro de Ubuntu en 127.0.0.1:8001.'},
  {q:'Cerramos la terminal. ¿Qué mantiene el juego ejecutándose?', a:['La pestaña del navegador','Un archivo HTML abierto','El servicio de systemd'], correct:2, why:'systemd administra el proceso. El servicio conecta4 está configurado para iniciarse al arrancar Ubuntu y reiniciarse si falla.'},
  {q:'¿Dónde quedan las fichas después de recargar la página?', a:['Solo en una variable de JavaScript','En SQLite dentro del servidor','En la caché del router'], correct:1, why:'Flask guarda salas, jugadores y movimientos en SQLite. El navegador recuerda su credencial, pero el tablero lo recupera del servidor.'},
  {q:'¿Qué significa chmod 700 en la carpeta de datos?', a:['Todos pueden modificarla','Solo permite 700 archivos','Solo el propietario puede leer, escribir y acceder'], correct:2, why:'El 7 da lectura, escritura y acceso al propietario. Los dos ceros dejan sin permisos al grupo y a los demás usuarios.'},
  {q:'Test-NetConnection IP -Port 80 devuelve True. ¿Qué demuestra?', a:['Que se pudo conectar por TCP a ese puerto','Que ya jugaron una partida completa','Que el servidor está publicado en Internet'], correct:0, why:'True confirma la conexión TCP. Todavía hay que abrir el juego y probar los turnos desde los dos navegadores; no demuestra acceso desde Internet.'}
];
let questionIndex = 0, score = 0, answered = false;
function renderQuiz() {
  answered = false; $('quiz-options').replaceChildren(); $('quiz-feedback').textContent = ''; $('quiz-next').hidden = true;
  $('quiz-score').textContent = `${score} ${score === 1 ? 'ACIERTO' : 'ACIERTOS'}`;
  $('quiz-bar').value = questionIndex;
  if (questionIndex === questions.length) {
    $('quiz-progress').textContent = 'RETO COMPLETADO'; $('quiz-question').textContent = `${score} de 6. Ahora sí, al tablero.`;
    $('quiz-feedback').textContent = score === 6 ? '¡Todas correctas! Ya sabes qué pasa cuando tu compa pone una ficha.' : 'Buen intento. Puedes repetirlo y revisar las explicaciones sin perder la partida.';
    $('quiz-next').textContent = 'Volver a intentarlo ↻'; $('quiz-next').hidden = false; return;
  }
  const question = questions[questionIndex];
  $('quiz-progress').textContent = `PREGUNTA ${String(questionIndex + 1).padStart(2,'0')} / 06`;
  $('quiz-question').textContent = question.q;
  question.a.forEach((option, index) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'quiz-option'; button.textContent = `${String.fromCharCode(65 + index)}. ${option}`;
    button.addEventListener('click', () => {
      if (answered) return; answered = true;
      if (index === question.correct) score++;
      [...$('quiz-options').children].forEach((item, i) => { item.disabled = true; if (i === question.correct) item.classList.add('correct'); else if (i === index) item.classList.add('wrong'); });
      $('quiz-feedback').textContent = (index === question.correct ? '¡Correcto! ' : 'Casi. ') + question.why;
      $('quiz-score').textContent = `${score} ${score === 1 ? 'ACIERTO' : 'ACIERTOS'}`;
      $('quiz-bar').value = questionIndex + 1; $('quiz-next').textContent = questionIndex === 5 ? 'Ver mi resultado →' : 'Siguiente pregunta →'; $('quiz-next').hidden = false;
    });
    $('quiz-options').append(button);
  });
}
$('quiz-next').addEventListener('click', () => { if (questionIndex === questions.length) { questionIndex = 0; score = 0; } else if (answered) questionIndex++; renderQuiz(); });
renderQuiz();

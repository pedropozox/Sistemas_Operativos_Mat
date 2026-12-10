"""Conecta 4 para dos navegadores. El servidor valida cada jugada."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
from datetime import datetime, timezone
from contextlib import contextmanager

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException

ROOT = Path(__file__).resolve().parent
ROWS, COLS = 6, 7


def winning_line(board, row, col, seat):
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        line = [[row, col]]
        for direction in (-1, 1):
            r, c = row + dr * direction, col + dc * direction
            while 0 <= r < ROWS and 0 <= c < COLS and board[r][c] == seat:
                line.append([r, c])
                r, c = r + dr * direction, c + dc * direction
        if len(line) >= 4:
            return line
    return []


def create_app(config=None):
    app = Flask(__name__, static_folder='static')
    app.config.update(DATA_DIR=os.environ.get('DATA_DIR', str(ROOT / '.data')),
                      MAX_CONTENT_LENGTH=2048, TESTING=False)
    app.config.update(config or {})
    data_dir = Path(app.config['DATA_DIR'])
    data_dir.mkdir(parents=True, exist_ok=True)
    database = data_dir / 'conecta4.db'

    @contextmanager
    def connect():
        db = sqlite3.connect(database, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        try:
            with db:
                yield db
        finally:
            db.close()

    with connect() as db:
        db.execute('PRAGMA journal_mode=WAL')
        db.executescript('''
        CREATE TABLE IF NOT EXISTS rooms (
            code TEXT PRIMARY KEY, board TEXT NOT NULL,
            turn INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'waiting',
            winner INTEGER, winning TEXT NOT NULL DEFAULT '[]',
            version INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS players (
            id INTEGER PRIMARY KEY, room_code TEXT NOT NULL REFERENCES rooms(code),
            seat INTEGER NOT NULL CHECK(seat IN (1,2)), name TEXT NOT NULL,
            token_hash TEXT NOT NULL, UNIQUE(room_code, seat)
        );
        CREATE TABLE IF NOT EXISTS moves (
            id INTEGER PRIMARY KEY, room_code TEXT NOT NULL REFERENCES rooms(code),
            seat INTEGER NOT NULL, row INTEGER NOT NULL, col INTEGER NOT NULL,
            sequence INTEGER NOT NULL, created_at TEXT NOT NULL,
            UNIQUE(room_code, sequence)
        );
        ''')
    if os.name != 'nt':
        database.chmod(0o600)

    def now():
        return datetime.now(timezone.utc).isoformat(timespec='seconds')

    def body():
        value = request.get_json(silent=True)
        if not isinstance(value, dict):
            raise ValueError('Envía un objeto JSON válido.')
        return value

    def name_from(data):
        name = data.get('name')
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 24:
            raise ValueError('Escribe un nombre de 2 a 24 caracteres.')
        if any(ord(c) < 32 for c in name):
            raise ValueError('El nombre contiene caracteres no válidos.')
        return name.strip()

    def room_from(db, code):
        if not re.fullmatch('[A-Z2-9]{6}', code):
            return None
        return db.execute('SELECT * FROM rooms WHERE code=?', (code,)).fetchone()

    def state(db, room):
        return dict(code=room['code'], board=json.loads(room['board']),
                    turn=room['turn'], status=room['status'], winner=room['winner'],
                    winning=json.loads(room['winning']), version=room['version'],
                    players=[dict(p) for p in db.execute(
                        'SELECT seat,name FROM players WHERE room_code=? ORDER BY seat', (room['code'],))],
                    updated_at=room['updated_at'])

    def player_from(db, code):
        auth = request.headers.get('Authorization', '')
        if not auth.startswith('Bearer ') or len(auth) > 200:
            return None
        hashed = hashlib.sha256(auth[7:].encode()).hexdigest()
        return db.execute('SELECT seat FROM players WHERE room_code=? AND token_hash=?',
                          (code, hashed)).fetchone()

    def insert_player(db, code, seat, name):
        token = secrets.token_urlsafe(32)
        db.execute('INSERT INTO players(room_code,seat,name,token_hash) VALUES(?,?,?,?)',
                   (code, seat, name, hashlib.sha256(token.encode()).hexdigest()))
        return token

    @app.errorhandler(ValueError)
    def bad_input(error):
        return jsonify(error=str(error)), 400

    @app.errorhandler(HTTPException)
    def http_error(error):
        return jsonify(error='Solicitud no válida.' if error.code != 404 else 'No encontramos esa dirección.'), error.code

    @app.after_request
    def headers(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'same-origin'
        response.headers['Content-Security-Policy'] = "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        if request.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        return response

    @app.get('/')
    def index():
        return send_from_directory(ROOT, 'index.html')

    @app.get('/api/health')
    def health():
        with connect() as db:
            db.execute('SELECT COUNT(*) FROM rooms').fetchone()
        return jsonify(ok=True, service='conecta4')

    @app.post('/api/rooms')
    def create_room():
        name = name_from(body())
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if db.execute('SELECT COUNT(*) FROM rooms').fetchone()[0] >= 5000:
                return jsonify(error='El servidor llegó al límite de salas de esta práctica.'), 503
            for _ in range(10):
                code = ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(6))
                if not room_from(db, code):
                    break
            else:
                return jsonify(error='Intenta crear la sala otra vez.'), 503
            stamp = now()
            db.execute('INSERT INTO rooms(code,board,created_at,updated_at) VALUES(?,?,?,?)',
                       (code, json.dumps([[0] * COLS for _ in range(ROWS)]), stamp, stamp))
            token = insert_player(db, code, 1, name)
            result = state(db, room_from(db, code))
        return jsonify(room=result, token=token, seat=1), 201

    @app.post('/api/rooms/<code>/join')
    def join_room(code):
        name = name_from(body())
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            room = room_from(db, code)
            if room is None:
                return jsonify(error='No existe esa sala. Revisa las seis letras del código.'), 404
            if room['status'] != 'waiting':
                return jsonify(error='Esta sala ya tiene dos jugadores. Crea otra para jugar.'), 409
            token = insert_player(db, code, 2, name)
            db.execute("UPDATE rooms SET status='playing',version=version+1,updated_at=? WHERE code=?", (now(), code))
            result = state(db, room_from(db, code))
        return jsonify(room=result, token=token, seat=2)

    @app.get('/api/rooms/<code>')
    def get_room(code):
        with connect() as db:
            room = room_from(db, code)
            if room is None:
                return jsonify(error='No encontramos esa sala.'), 404
            return jsonify(room=state(db, room))

    @app.post('/api/rooms/<code>/moves')
    def make_move(code):
        data = body()
        col, version = data.get('column'), data.get('version')
        if type(col) is not int or not 0 <= col < COLS or type(version) is not int:
            raise ValueError('La columna o la versión de la partida no son válidas.')
        with connect() as db:
            db.execute('BEGIN IMMEDIATE')
            room = room_from(db, code)
            if room is None:
                return jsonify(error='No encontramos esa sala.'), 404
            player = player_from(db, code)
            if player is None:
                return jsonify(error='Solo los jugadores de esta sala pueden poner fichas.'), 403
            if room['status'] != 'playing':
                return jsonify(error='La partida todavía no empieza o ya terminó.'), 409
            if room['version'] != version:
                return jsonify(error='El tablero cambió. Ya lo estamos actualizando.'), 409
            seat = player['seat']
            if room['turn'] != seat:
                return jsonify(error='Espera el turno de tu compañero.'), 409
            board = json.loads(room['board'])
            row = next((r for r in range(ROWS - 1, -1, -1) if not board[r][col]), None)
            if row is None:
                return jsonify(error='Esa columna está llena. Elige otra.'), 409
            board[row][col] = seat
            winning = winning_line(board, row, col, seat)
            status = 'won' if winning else ('draw' if all(board[0]) else 'playing')
            stamp = now()
            db.execute('UPDATE rooms SET board=?,turn=?,status=?,winner=?,winning=?,version=version+1,updated_at=? WHERE code=?',
                       (json.dumps(board), 3 - seat, status, seat if winning else None, json.dumps(winning), stamp, code))
            db.execute('INSERT INTO moves(room_code,seat,row,col,sequence,created_at) VALUES(?,?,?,?,?,?)',
                       (code, seat, row, col, room['version'] + 1, stamp))
            result = state(db, room_from(db, code))
        return jsonify(room=result)

    return app


app = create_app()
if __name__ == '__main__':
    app.run(host='127.0.0.1', port=int(os.environ.get('PORT', '5055')), debug=False)

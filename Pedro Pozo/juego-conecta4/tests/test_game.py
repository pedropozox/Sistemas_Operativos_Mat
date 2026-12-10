import concurrent.futures
import os
import json
import sqlite3
from pathlib import Path
import tempfile
import unittest

os.environ.setdefault('DATA_DIR', tempfile.mkdtemp(prefix='conecta4-import-'))
from app import create_app, winning_line


class GameTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.app = create_app({'TESTING': True, 'DATA_DIR': self.directory.name})
        self.client = self.app.test_client()

    def tearDown(self):
        self.directory.cleanup()

    def start(self):
        self.first = self.client.post('/api/rooms', json={'name': 'Pedro Pozo'}).get_json()
        self.code = self.first['room']['code']
        self.second = self.client.post(f'/api/rooms/{self.code}/join', json={'name': 'Jessica Ortiz'}).get_json()
        self.version = self.second['room']['version']
        self.turn = 1

    def move(self, col, player=None, version=None):
        player = player or self.turn
        token = (self.first if player == 1 else self.second)['token']
        result = self.client.post(f'/api/rooms/{self.code}/moves', json={'column': col, 'version': self.version if version is None else version}, headers={'Authorization': f'Bearer {token}'})
        if result.status_code == 200:
            self.version = result.json['room']['version']
            self.turn = result.json['room']['turn']
        return result

    def test_page_health_and_prefix_assets(self):
        with self.client.get('/') as response:
            self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get('/api/health').json['ok'], True)
        with self.client.get('/static/game.js') as response:
            self.assertEqual(response.status_code, 200)

    def test_waiting_room_and_full_room(self):
        self.start()
        self.assertEqual(self.first['room']['status'], 'waiting')
        self.assertEqual(self.client.post(f'/api/rooms/{self.code}/join', json={'name': 'Tercero'}).status_code, 409)

    def test_turns_and_gravity(self):
        self.start()
        self.assertEqual(self.move(0, 2).status_code, 409)
        self.assertEqual(self.move(0).json['room']['board'][5][0], 1)
        self.assertEqual(self.move(0).json['room']['board'][4][0], 2)

    def test_full_column_does_not_change_turn(self):
        self.start()
        for _ in range(6):
            self.assertEqual(self.move(0).status_code, 200)
        before = self.version
        self.assertEqual(self.move(0).status_code, 409)
        self.assertEqual(self.client.get(f'/api/rooms/{self.code}').json['room']['version'], before)

    def test_vertical_victory_and_finished_game(self):
        self.start()
        for col in (0, 1, 0, 1, 0, 1, 0):
            result = self.move(col)
        self.assertEqual(result.json['room']['winner'], 1)
        self.assertEqual(len(result.json['room']['winning']), 4)
        self.assertEqual(self.move(2).status_code, 409)

    def test_horizontal_victory(self):
        self.start()
        for col in (0, 0, 1, 1, 2, 2, 3):
            result = self.move(col)
        self.assertEqual(result.json['room']['status'], 'won')

    def test_both_diagonals(self):
        for coords in (((5, 0), (4, 1), (3, 2), (2, 3)), ((2, 0), (3, 1), (4, 2), (5, 3))):
            board = [[0] * 7 for _ in range(6)]
            for r, c in coords:
                board[r][c] = 2
            self.assertEqual(len(winning_line(board, *coords[1], 2)), 4)

    def test_no_wraparound_victory(self):
        board = [[0] * 7 for _ in range(6)]
        for r, c in ((5, 5), (5, 6), (4, 0), (4, 1)):
            board[r][c] = 1
        self.assertEqual(winning_line(board, 5, 6, 1), [])

    def test_authorization_and_no_token_disclosure(self):
        self.start()
        response = self.client.post(f'/api/rooms/{self.code}/moves', json={'column': 0, 'version': self.version})
        self.assertEqual(response.status_code, 403)
        public = self.client.get(f'/api/rooms/{self.code}').get_data(as_text=True)
        self.assertNotIn(self.first['token'], public)
        self.assertNotIn('token_hash', public)

    def test_invalid_inputs_and_unknown_room(self):
        self.assertEqual(self.client.post('/api/rooms', json={'name': 'x'}).status_code, 400)
        self.assertEqual(self.client.post('/api/rooms', json=[]).status_code, 400)
        self.assertEqual(self.client.get('/api/rooms/ABCDEF').status_code, 404)
        self.start()
        self.assertEqual(self.move(True).status_code, 400)
        self.assertEqual(self.move(-1).status_code, 400)
        self.assertEqual(self.move(7).status_code, 400)

    def test_stale_and_simultaneous_move(self):
        self.start()
        endpoint = f'/api/rooms/{self.code}/moves'
        def send():
            with self.app.test_client() as client:
                return client.post(endpoint, json={'column': 3, 'version': self.version}, headers={'Authorization': 'Bearer ' + self.first['token']}).status_code
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            statuses = list(pool.map(lambda _: send(), range(2)))
        self.assertEqual(sorted(statuses), [200, 409])

    def test_game_survives_new_application_instance(self):
        self.start()
        self.move(3)
        new_app = create_app({'TESTING': True, 'DATA_DIR': self.directory.name})
        restored = new_app.test_client().get(f'/api/rooms/{self.code}').json['room']
        self.assertEqual(restored['board'][5][3], 1)
        self.assertEqual(restored['players'][1]['name'], 'Jessica Ortiz')
        self.assertEqual(restored['version'], self.version)

    def test_draw_on_last_free_cell(self):
        self.start()
        board = [[int(c) for c in pattern] for pattern in ('1122112', '2211221') * 3]
        for r in range(6):
            for c in range(7):
                self.assertEqual(winning_line(board, r, c, board[r][c]), [])
        board[0][2] = 0
        db = sqlite3.connect(Path(self.directory.name) / 'conecta4.db')
        try:
            db.execute('UPDATE rooms SET board=?,turn=2 WHERE code=?', (json.dumps(board), self.code))
            db.commit()
        finally:
            db.close()
        result = self.move(2, player=2)
        self.assertEqual(result.json['room']['status'], 'draw')
        self.assertIsNone(result.json['room']['winner'])

    def test_cannot_play_before_second_player(self):
        first = self.client.post('/api/rooms', json={'name': 'Pedro'}).json
        result = self.client.post(f"/api/rooms/{first['room']['code']}/moves", json={'column': 0, 'version': 0}, headers={'Authorization': 'Bearer ' + first['token']})
        self.assertEqual(result.status_code, 409)

    def test_token_from_other_room_cannot_play(self):
        self.start()
        other = self.client.post('/api/rooms', json={'name': 'Otro'}).json
        result = self.client.post(f'/api/rooms/{self.code}/moves', json={'column': 0, 'version': self.version}, headers={'Authorization': 'Bearer ' + other['token']})
        self.assertEqual(result.status_code, 403)


if __name__ == '__main__':
    unittest.main()

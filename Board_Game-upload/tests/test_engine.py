import random
import unittest

from app import app
from game import analyst, engine

TWO = [{"name": "A"}, {"name": "B"}]


class Dice(random.Random):
    """Random generator whose die rolls are scripted."""
    def __init__(self, *rolls):
        super().__init__(1)
        self.rolls = list(rolls)

    def randint(self, a, b):
        return self.rolls.pop(0) if (a, b) == (1, 6) else super().randint(a, b)


def empty_game(chaos=False):
    state = engine.new_game(TWO, chaos, random.Random(1))
    state["board"] = {"bugs": [], "boosts": [], "coffee": []}
    return state


class EngineTests(unittest.TestCase):
    def test_boards_are_valid(self):
        for seed in range(500):
            board = engine.make_board(random.Random(seed))
            ends = [x[k] for x in board["bugs"] + board["boosts"] for k in ("from", "to")]
            ends += board["coffee"]
            self.assertEqual(len(ends), len(set(ends)))
            self.assertNotIn(1, ends)
            self.assertNotIn(100, ends)
            self.assertTrue(all(b["from"] > b["to"] for b in board["bugs"]))
            self.assertTrue(all(b["from"] < b["to"] for b in board["boosts"]))

    def test_bounce_and_exact_win(self):
        state = empty_game()
        state["players"][0]["pos"] = 98
        engine.play_turn(state, rng=Dice(5))
        self.assertEqual(state["players"][0]["pos"], 97)
        state["players"][1]["pos"] = 97
        engine.play_turn(state, rng=Dice(3))
        self.assertEqual(state["winner"], 1)
        with self.assertRaises(ValueError):
            engine.play_turn(state)

    def test_shield_blocks_one_bug(self):
        state = empty_game()
        state["board"]["bugs"] = [{"from": 3, "to": 2, "name": "x"}]
        state["players"][0]["shield"] = True
        engine.play_turn(state, rng=Dice(3))
        self.assertEqual(state["players"][0]["pos"], 3)
        self.assertFalse(state["players"][0]["shield"])

    def test_turbo_takes_higher_and_is_limited(self):
        state = empty_game()
        for _ in range(2):
            engine.play_turn(state, turbo=True, rng=Dice(2, 5))
            engine.play_turn(state, rng=Dice(1))
        self.assertEqual(state["players"][0]["pos"], 10)
        engine.play_turn(state, turbo=True, rng=Dice(2))
        self.assertEqual(state["players"][0]["pos"], 12)

    def test_three_sixes_loses_turn(self):
        state = empty_game()
        for _ in range(3):
            engine.play_turn(state, rng=Dice(6))
        self.assertEqual(state["players"][0]["pos"], 12)
        self.assertEqual(state["turn"], 1)

    def test_refactor_after_five_rounds(self):
        state = empty_game(chaos=True)
        events = []
        for _ in range(10):
            events = engine.play_turn(state, rng=Dice(1))
        self.assertIn("refactor", [e["type"] for e in events])
        self.assertEqual(state["round"], 6)

    def test_full_random_games_finish(self):
        for seed in range(200):
            rng = random.Random(seed)
            state = engine.new_game(TWO * 2, True, rng)
            for _ in range(20000):
                engine.play_turn(state, rng=rng)
                if state["winner"] is not None:
                    break
            self.assertIsNotNone(state["winner"], seed)


class AnalystTests(unittest.TestCase):
    def test_odds_add_to_one_and_favour_the_leader(self):
        state = empty_game()
        first, second = analyst.win_odds(state)
        self.assertAlmostEqual(first + second, 1)
        self.assertGreater(first, second)          # moving first is an edge
        state["players"][1]["pos"] = 90
        self.assertGreater(analyst.win_odds(state)[1], 0.8)

    def test_odds_match_simulated_games(self):
        state = engine.new_game(TWO, False, random.Random(3))
        state["board"]["coffee"] = []
        predicted = analyst.win_odds(state)[0]
        rng, wins, games = random.Random(9), 0, 4000
        moves = analyst.jumps(state["board"])
        for _ in range(games):
            pos, turn = [0, 0], 0
            while 100 not in pos:
                pos[turn] = analyst.land(pos[turn], rng.randint(1, 6), moves)
                turn = 1 - turn
            wins += pos[0] == 100
        self.assertAlmostEqual(predicted, wins / games, delta=0.03)

    def test_turbo_helps_on_an_empty_board(self):
        self.assertGreater(analyst.turbo_gain(empty_game()), 0)


class ApiTests(unittest.TestCase):
    def test_new_and_roll(self):
        client = app.test_client()
        game = client.post("/api/new", json={"players": TWO}).get_json()
        res = client.post("/api/roll", json={"id": game["id"]})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.get_json()["events"][0]["type"], "roll")

    def test_bad_requests(self):
        client = app.test_client()
        self.assertEqual(client.post("/api/new", json={"players": [{}]}).status_code, 400)
        self.assertEqual(client.post("/api/new", json={"players": "ab"}).status_code, 400)
        self.assertEqual(client.post("/api/roll", json={"id": "nope"}).status_code, 404)


if __name__ == "__main__":
    unittest.main()

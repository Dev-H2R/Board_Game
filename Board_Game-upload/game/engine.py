"""Ship It! game rules. Pure Python, no web code, so it is easy to test."""
import random

SIZE = 100
TURBOS = 2
REFACTOR_EVERY = 5          # rounds between board reshuffles
COFFEE_COUNT = 3

BUG_NAMES = ["Merge Conflict", "Null Pointer", "Memory Leak", "Infinite Loop",
             "Segfault", "Prod Hotfix at 3 AM", "Missing Semicolon", "Scope Creep"]
BOOST_NAMES = ["CI Passed", "Found it on Stack Overflow", "Clean Refactor", "Senior Review",
               "Tests All Green", "Good Docs", "Cache Hit", "Pair Programming"]
COLORS = ["#e4572e", "#2e86ab", "#3b8c5a", "#8e5bb5"]


def row(n):
    return (n - 1) // 10


def col(n):
    r = (n - 1) % 10
    return 9 - r if row(n) % 2 else r


def make_board(rng, occupied=()):
    """Random bugs, boosts and coffee. No square is used twice, so no chains.
    Squares in `occupied` get nothing new (no surprise under a waiting player)."""
    used = {1, SIZE, *occupied}

    def pick_pair():
        while True:
            a, b = rng.randint(2, 99), rng.randint(2, 99)
            low, high = min(a, b), max(a, b)
            if low in used or high in used:
                continue
            if not (1 <= row(high) - row(low) <= 4) or abs(col(high) - col(low)) > 3:
                continue
            used.update((low, high))
            return low, high

    bugs, boosts = [], []
    for i in range(7):
        low, high = pick_pair()
        bugs.append({"from": high, "to": low, "name": BUG_NAMES[i]})
        low, high = pick_pair()
        boosts.append({"from": low, "to": high, "name": BOOST_NAMES[i]})
    free = [n for n in range(5, 96) if n not in used]
    coffee = sorted(rng.sample(free, COFFEE_COUNT))
    return {"bugs": bugs, "boosts": boosts, "coffee": coffee}


def new_game(players, chaos=True, rng=None):
    """players: list of {"name": str, "bot": bool}, 2 to 4 entries."""
    rng = rng or random.Random()
    if not 2 <= len(players) <= 4:
        raise ValueError("Need 2 to 4 players")
    roster = []
    for i, p in enumerate(players):
        name = str(p.get("name") or f"Dev {i + 1}").strip()[:14] or f"Dev {i + 1}"
        roster.append({"name": name, "bot": bool(p.get("bot")), "color": COLORS[i],
                       "pos": 0, "shield": False, "turbos": TURBOS})
    return {"players": roster, "turn": 0, "round": 1, "sixes": 0,
            "chaos": bool(chaos), "winner": None, "board": make_board(rng)}


def refactor_in(state):
    """Rounds left before the board reshuffles (None in classic mode)."""
    if not state["chaos"]:
        return None
    return REFACTOR_EVERY - (state["round"] - 1) % REFACTOR_EVERY


def play_turn(state, turbo=False, rng=None):
    """Play one roll for the current player. Changes `state`, returns events."""
    rng = rng or random.Random()
    if state["winner"] is not None:
        raise ValueError("Game is already over")

    idx = state["turn"]
    player = state["players"][idx]
    events = []

    rolls = [rng.randint(1, 6)]
    if turbo and player["turbos"] > 0:
        player["turbos"] -= 1
        rolls.append(rng.randint(1, 6))
    die = max(rolls)
    events.append({"type": "roll", "player": idx, "value": die, "rolls": rolls})

    state["sixes"] = state["sixes"] + 1 if die == 6 else 0
    if state["sixes"] == 3:
        events.append({"type": "burnout", "player": idx})
        _next_player(state, events, rng)
        return events

    _move(state, idx, die, events)

    if player["pos"] == SIZE:
        state["winner"] = idx
        events.append({"type": "win", "player": idx})
    elif die == 6:
        events.append({"type": "again", "player": idx})
    else:
        _next_player(state, events, rng)
    return events


def _move(state, idx, die, events):
    player, board = state["players"][idx], state["board"]
    pos, step, path = player["pos"], 1, []
    for _ in range(die):
        if pos == SIZE:            # overshoot: bounce back
            step = -1
        pos += step
        path.append(pos)
    player["pos"] = pos
    events.append({"type": "move", "player": idx, "path": path, "bounced": step == -1})

    for bug in board["bugs"]:
        if bug["from"] == pos:
            if player["shield"]:
                player["shield"] = False
                events.append({"type": "blocked", "player": idx, "name": bug["name"]})
            else:
                player["pos"] = bug["to"]
                events.append({"type": "bug", "player": idx, **bug})
            return
    for boost in board["boosts"]:
        if boost["from"] == pos:
            player["pos"] = boost["to"]
            events.append({"type": "boost", "player": idx, **boost})
            return
    if pos in board["coffee"] and not player["shield"]:
        player["shield"] = True
        events.append({"type": "coffee", "player": idx})


def _next_player(state, events, rng):
    state["sixes"] = 0
    state["turn"] = (state["turn"] + 1) % len(state["players"])
    if state["turn"] == 0:
        state["round"] += 1
        if state["chaos"] and (state["round"] - 1) % REFACTOR_EVERY == 0:
            occupied = [p["pos"] for p in state["players"]]
            state["board"] = make_board(rng, occupied)
            events.append({"type": "refactor", "board": state["board"]})
    events.append({"type": "turn", "player": state["turn"]})

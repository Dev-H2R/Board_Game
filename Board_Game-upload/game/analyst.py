"""The analyst: treats the board as a Markov chain.

Each square is a state and each die roll is a random jump. From that we get:
  * every player's chance of winning, and
  * how much a Turbo roll would help the player whose turn it is.

Simplified model: coffee shields, extra turns on a six, remaining Turbos and
future refactors are ignored.
"""
SIZE = 100
NORMAL = [1 / 6] * 6                                    # chance of rolling 1..6
TURBO = [(2 * k - 1) / 36 for k in range(1, 7)]         # higher of two dice


def jumps(board):
    return {x["from"]: x["to"] for x in board["bugs"] + board["boosts"]}


def land(pos, die, moves):
    """Square you end on after rolling `die` from `pos`."""
    target = pos + die
    if target > SIZE:
        target = 2 * SIZE - target
    return moves.get(target, target)


def finish_curve(start, moves, turns=400):
    """done[t] = chance of having reached 100 within t turns."""
    chances, finished, done = {start: 1.0}, 0.0, [0.0]
    for _ in range(turns):
        after = {}
        for pos, p in chances.items():
            for die in range(1, 7):
                sq = land(pos, die, moves)
                if sq == SIZE:
                    finished += p / 6
                else:
                    after[sq] = after.get(sq, 0.0) + p / 6
        chances = after
        done.append(finished)
        if finished > 0.9999:
            break
    return done


def win_odds(state):
    """Chance of winning for each player, in player order."""
    count = len(state["players"])
    if state["winner"] is not None:
        return [1.0 if i == state["winner"] else 0.0 for i in range(count)]
    moves = jumps(state["board"])
    order = [(state["turn"] + k) % count for k in range(count)]
    curves = [finish_curve(state["players"][i]["pos"], moves) for i in order]
    length = max(len(c) for c in curves)
    curves = [c + [c[-1]] * (length - len(c)) for c in curves]

    odds = [0.0] * count
    for t in range(1, length):
        for k, player in enumerate(order):
            chance = curves[k][t] - curves[k][t - 1]    # finishes on turn t
            for j in range(count):
                if j != k:                              # nobody beat them to it
                    chance *= 1 - curves[j][t if j < k else t - 1]
            odds[player] += chance
    total = sum(odds) or 1
    return [o / total for o in odds]


def expected_turns(moves, sweeps=300):
    """Average turns still needed from every square (value iteration)."""
    value = [0.0] * (SIZE + 1)
    for _ in range(sweeps):
        biggest = 0.0
        for pos in range(SIZE - 1, -1, -1):
            new = 1 + sum(value[land(pos, d, moves)] for d in range(1, 7)) / 6
            biggest = max(biggest, abs(new - value[pos]))
            value[pos] = new
        if biggest < 0.001:
            break
    return value


def turbo_gain(state):
    """Turns saved, on average, by using Turbo right now (can be negative)."""
    moves = jumps(state["board"])
    value = expected_turns(moves)
    pos = state["players"][state["turn"]]["pos"]
    after = lambda odds: sum(p * value[land(pos, d, moves)] for d, p in enumerate(odds, 1))
    return after(NORMAL) - after(TURBO)


def report(state):
    return {"odds": [round(o, 4) for o in win_odds(state)],
            "turboGain": 0.0 if state["winner"] is not None else round(turbo_gain(state), 2)}

"""Ship It! web server.  Run:  python app.py  then open http://127.0.0.1:5000"""
import os
import uuid

from flask import Flask, jsonify, render_template, request

from game import analyst, engine

app = Flask(__name__)
GAMES = {}              # game id -> state (in memory, cleared on restart)
MAX_GAMES = 500


def reply(game_id, state, events=()):
    return jsonify(id=game_id, state=state, events=list(events),
                   refactorIn=engine.refactor_in(state), **analyst.report(state))


@app.get("/")
def home():
    return render_template("index.html")


@app.post("/api/new")
def new():
    data = request.get_json(silent=True) or {}
    players = data.get("players")
    if not isinstance(players, list) or not all(isinstance(p, dict) for p in players):
        return jsonify(error="players must be a list"), 400
    try:
        state = engine.new_game(players, data.get("chaos", True))
    except ValueError as err:
        return jsonify(error=str(err)), 400
    if len(GAMES) >= MAX_GAMES:
        GAMES.pop(next(iter(GAMES)))
    game_id = uuid.uuid4().hex
    GAMES[game_id] = state
    return reply(game_id, state)


@app.post("/api/roll")
def roll():
    data = request.get_json(silent=True) or {}
    state = GAMES.get(str(data.get("id")))
    if state is None:
        return jsonify(error="Game not found. Start a new one."), 404
    try:
        events = engine.play_turn(state, bool(data.get("turbo")))
    except ValueError as err:
        return jsonify(error=str(err)), 409
    return reply(data["id"], state, events)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))

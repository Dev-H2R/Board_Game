# Ship It!

Snakes and ladders for developers. Bugs are snakes, boosts are ladders, square 100 is Production.

## Run it

Windows: double-click `run.bat`. Any system:

    pip install -r requirements.txt
    python app.py

Open http://127.0.0.1:5000. No Python? Open `dist/play.html` in a browser.

## What makes it different

- The board spins 360 degrees on every turn change (drag it to rotate by hand)
- Refactor mode: bugs, boosts and coffee move every 5 rounds
- Coffee gives a shield against one bug
- Two Turbo rolls per player (two dice, keep the higher)
- 2 to 4 players, any of them a bot
- A Markov chain analyst shows win chances and tells bots when to use Turbo
- Soundtrack and effects synthesised live: tempo follows the leader, stereo follows the board

## Files

| Path | What it does |
|---|---|
| `game/engine.py` | All game rules, in pure Python |
| `game/analyst.py` | Win chances and Turbo value (Markov chain) |
| `static/js/sound.js` | Soundtrack, effects and commentator |
| `app.py` | Flask server with `/api/new` and `/api/roll` |
| `templates/index.html` | The website |
| `static/css/style.css` | Look and animations |
| `static/js/game.js` | Board drawing (SVG), spin, dice, sound |
| `static/js/engine.js` | Offline copy of the rules; keep in step with `engine.py` |
| `build_single.py` | Rebuilds `dist/play.html` |
| `tests/test_engine.py` | Tests: `python -m unittest discover -s tests -t .` |

## Put it online (Render)

Push to GitHub, create a new Web Service, then use
build command `pip install -r requirements.txt` and
start command `gunicorn -w 1 app:app`.
Keep one worker: games are held in memory.

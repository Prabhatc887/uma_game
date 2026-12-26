# Byte Battle

A real-time quiz for up to 50 people, including the host. It has 320 questions: 120 from the supplied *Unified Memory Architecture* speaker’s guide and 200 based on the [original project](https://github.com/dragonlord1129/Unified-memory-architecture), its documentation and the general concepts behind it. Every answer has an explanation and a source.

## Host from this Mac

1. For friends on other networks, double-click **Host Online.command** in Finder. To play on one Wi-Fi network, open **Byte Battle.command** and choose **1**. Option **2** also starts online hosting.
2. Enter your name and choose **Create room**. The dice button changes your robot.
3. For online play, wait for **Online · Link checked**. Use **Copy invite link** or click the QR code to enlarge it. Share the full HTTPS link, including the room code. The address bar on the laptop points to the local controls. Players can open the invite on a phone or computer, enter a name and choose **Join room**.
4. Choose the question count and time limit. **Play as host** lets you compete. Turn it off for a projector view with no answer box. Wait for the roster, then press **Start game**. New players can join only in the lobby.
5. Leave the computer awake and the terminal running. At the end, everyone can use **Save review** to keep a text copy. **Play again** returns everyone to the lobby and clears the previous results. **End room** closes the room. Press **Control+C** in the hosting terminal to stop the server and any temporary link.

You can practice alone with **Play as host** enabled. The defaults are 10 questions and 20 seconds each. Select 5 to 320 questions. The bank has 40 questions in each of eight topics, including 20 simple calculations. The first questions focus on CPU pipelines, GPU execution, memory and UMA. Other topics cover the controller, benchmarks, testing and FPGA implementation.

**Play again** keeps using unseen questions until all 320 have appeared. That gives you 32 10-question games in a fresh rotation. A game spanning two rotations still has no duplicate prompts. The host’s browser also remembers previously shown question numbers for new rooms at the same address when local storage is available. A new tunnel address, port, or browser can start a fresh rotation.

## Where the link works

- **Wi-Fi** requires a network that permits connections between devices. Allow incoming connections for Node if macOS asks. If campus or guest Wi-Fi isolates devices, use online mode or a shared hotspot. A localhost address opens on the host computer only. The lobby's invite link uses the LAN address.
- **Online** starts a separate server and a [Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Create the room in the new window. Share its new invite link. It can take a minute or two for the link to become reachable. Anyone with that link can join the lobby and see player names. Use nicknames. Stopping the terminal ends the link. This temporary service is intended for short sessions and has no uptime guarantee.
- **Reconnect** by refreshing the same browser tab. A submitted answer stays locked. Sessions and scores live in memory. An absent host’s room expires after 30 minutes. A disconnected guest’s spot in the lobby is held for about two minutes.

## If a friend cannot open the game

- Check the laptop’s lobby. The launcher sends a test request through the public link and verifies that it reaches this game. It rechecks roughly every 20 seconds. When the check fails, sharing pauses and retries automatically.
- Every new hosting session gets a different temporary internet address. Copy a fresh invite from the current lobby after restarting. A link from an earlier session or a different room can stop working.
- Opening **Host Online.command** twice reuses the existing online process. Opening the [host page](http://127.0.0.1:31376/) again in the same browser profile restores your active room when local storage is available.
- If the link works on mobile data but fails on one Wi-Fi network, the network may filter temporary tunnel addresses. If the site opens but reports that a game is in progress, wait for the host to select **Play again**.

## Scoring

All players receive the same prompt and server deadline. Submit one word, acronym or number with Enter or **Submit**. Matching ignores capitalization, spacing, punctuation and plurals, and accepts numbers written as words. It also forgives small typos: one slip in a 4–6 letter answer, two in 7–10 letters and three in longer ones. Shorter answers such as CPU must be exact. A different known term, such as *lane* for *line*, is still wrong, and numbers must be correct.

A correct answer earns 500 plus 500 times the fraction of time left, rounded to the nearest point. A correct answer received after 5 seconds of a 20-second round earns 875. A wrong, late or missing answer earns zero. The server uses arrival time, so poor connectivity can affect the bonus. Equal totals share a rank.

The answer appears for four seconds when everyone has replied or time runs out. Final results include the standings, all correct answers, explanations and sources. Players see their own submissions, response times and points.

## Terminal commands

Requires Node.js 22 or later on the host. Local play has no npm dependencies or remote asset requests.

| Command | Purpose |
| --- | --- |
| `npm start` | Start local play at [localhost on port 3000](http://localhost:3000). |
| `PORT=0 npm start` | Pick a free port and print the host and LAN addresses. |
| `npm run online` | Start or reopen online hosting on loopback port 31376. Use `PORT=0 npm run online` for a separate instance. |
| `npm test` | Run the game logic and HTTP integration tests on loopback. |

On this Apple Silicon Mac, online mode uses the local, git-ignored `.tools/cloudflared` from [Cloudflare’s release](https://github.com/cloudflare/cloudflared/releases/tag/2026.12.2). On a fresh checkout or another computer, [install cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) on the host’s PATH for online mode. The game uses server-sent events locally and long polling through Quick Tunnels.

For an existing reverse proxy, set `PUBLIC_URL` to the full origin serving this app and forward the site root and API. The origin controls invite links only. For example, use `PUBLIC_URL=https://quiz.example.org npm start` after configuring the proxy. For multiple LAN adapters, you can likewise set `PUBLIC_URL` to the preferred LAN origin and port.

## Files

- `questions.js` and the `extra-*.js` files contain the private question bank, accepted answers and source references. The original speaker’s script is never served.
- `answers.js` decides whether a typed answer is close enough to an accepted one.
- `game.js` manages rooms, shuffling, timing and scoring. `server.js` serves only the files in `public/` and the game API.
- `public/` contains the browser app, original pixel artwork, sound effects and local fonts. DM Sans and Press Start 2P are distributed under the SIL Open Font License. The QR encoder is qrcode-generator 2.0.4 by Kazuhiko Arase. License files are alongside the assets.

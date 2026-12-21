# Pictionary-ESC

A voice-guessing drawing game powered by Google's [Quick, Draw! dataset](https://github.com/googlecreativelab/quickdraw-dataset).

## Getting started

You need Node.js and npm installed.

```sh
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser. The server listens on port `3000`.

For development with automatic server restarts, run:

```sh
npm run dev
```

## How to play

1. Select **START!** and allow microphone access.
2. Watch 20 drawings of the same word, changing every second.
3. Say guesses aloud. Incorrect guesses do not end the round; keep trying.
4. A correct guess or the 20-second timeout reveals the result. Select **NEW GAME** to play again.

Profanity in recognized guesses is ignored.

## Browser and microphone

Speech recognition uses the browser's built-in Web Speech API, so results can vary between browsers. Safari works really well for this game. Allow microphone access when prompted.

## Drawing data

The server fetches the category list and drawing samples from the Quick, Draw! dataset when the game runs, so an internet connection is required. Each round loads 20 unique drawings from the selected category.

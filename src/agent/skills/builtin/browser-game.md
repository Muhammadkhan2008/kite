---
name: browser-game
description: Make a small 2D game that runs in the browser and on phones.
icon: play_circle_outline
words: game
---

1. The core first: what the player does every second and why it is fun. One screen, one rule, playable in the first ten minutes of work. Then levels, points, sound.
2. Canvas with plain JavaScript for small games, Phaser for more. A loop with requestAnimationFrame and a fixed time step for movement, so that it is equally fast on 60 and 120 Hz.
3. Touch and keyboard from the start. Big touch zones, no scrolling or zooming while playing (touch-action: none). Pause when the page is hidden.
4. Feel: quick start, short restart, small shakes, sounds and particles as an answer to actions. A curve that begins easy.
5. Sharp on phones: canvas size times devicePixelRatio, at most 2. No new objects in the loop.
6. Best score in localStorage. Everything drawn or made by you or with a free licence that you name.
7. Test: play it yourself through the screen of the VM or read the state with preview_page: start, lose, start again, turn the phone.

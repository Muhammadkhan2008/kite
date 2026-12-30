---
name: discord-bot
description: Make a Discord bot with slash commands and keep it running.
icon: chat_bubble
words: discord
---

1. The user makes an application at the Discord developer portal and puts DISCORD_TOKEN, CLIENT_ID and, for tests, GUILD_ID in .env. The invite link needs the scopes bot and applications.commands and only the rights the bot uses.
2. Node: discord.js. Python: discord.py. Only the intents that are needed; reading message text needs a switch in the portal.
3. Slash commands: register them for one server while testing (at once), for all when ready. Answer within 3 seconds or call deferReply first.
4. Check rights in the code too, not only in the command's settings. Answers that only concern one person are ephemeral.
5. Data in SQLite with the server's id as key. Catch errors per command and tell the person something useful.
6. Run it as a service, restart it once, check that it is online again.

---
name: telegram-bot
description: Make a Telegram bot and keep it running.
icon: telegram
words: telegram
---

1. The user gets a token from @BotFather and puts it in .env as TELEGRAM_BOT_TOKEN; it never goes into the code or the chat. Check it with getMe.
2. Node: grammY. Python: python-telegram-bot or aiogram. Begin with long polling: it needs no domain and no open port. A webhook only with HTTPS.
3. /start says in one or two lines what it does and shows the main actions as buttons. /help. Every input gets an answer, also wrong input. Slow work: send "typing" and an edited message at the end.
4. Keep data in SQLite with the chat id as key. Only the owner's id may use admin commands.
5. Limits: about 30 messages a second in all and 1 a second per chat; wait as long as retry_after says. Never message people who did not start the bot.
6. Catch errors per message so that one bad message does not stop the bot. Run it as a service (service_create on the VM), restart it once and check that it still answers.

# Change Log

## Next version

- **The agent finishes its plan.** Some models stop after "Now I will write the page" and leave the rest of the checklist open. Kite sends them on, up to three times in a task, unless they ask you something.
- **OpenCode starts without an API key.** It has free models of its own, so Kite no longer asks for a Claude key first.
- **Long files are written in parts sooner.** When a provider cuts a long file off without saying so, the agent now hears why and does not send the same file again.

## v1.0.2

The agent gets hundreds of tools, skills, connectors and a cloud computer of your own.

### Your own cloud VM
- **Add a Linux server in Settings › AI Agent › Cloud VMs**: address, user name and password or key. Any provider works. Kite checks the login and shows the system, memory and free disk. The password is encrypted by the phone and never goes to a model.
- **Local or Cloud, for each chat.** Tap **Local** in the chat and pick the VM. Files, commands and programs of that chat are then on the VM, also with the phone's own terminal not installed.
- **Its screen.** The agent can start a desktop with a browser there, look at it and use it with mouse and keys. It needs a model that sees pictures.
- **Websites on the VM open on the phone** through the SSH connection, without an open port. The agent looks at them itself, as a phone and as a desktop.
- Commands that can lock you out of the VM, erase it or its data ask every time, in every mode.
- SSH: the first login no longer fails when you take your time to read the fingerprint.

### Tools
- **More than 450 ready-made tools** for Git, GitHub, npm, Python, databases, Docker, web servers, services, networks, pictures, video, archives and more. The agent looks up the ones for a job. They work in the phone's terminal and on a VM, install what they need and say why something failed.

### Agents in the terminal (Codex, Claude Code, Qwen, Hermes and others)
- **They know where they are.** "Create a game and open it here" now means Kite: the agent saves the files in the project you have open and shows them in the explorer, the editor or the preview.
- **They can use what you connected.** Supabase, GitHub, Vercel and every other connector, your MCP servers and all skills. Kite adds the login, so an agent never sees a token, and asks you once for each service.
- **A page or game without a server.** `kite preview game.html` shows an HTML file or a folder. The agent also gets a picture of it and the errors.
- **Connected before the first start, however you installed them**: Claude Code, Codex, Gemini, Qwen, OpenCode, Kilo, Copilot, Cline, Cursor CLI, Crush, Kimi, Hermes and Goose.

### Safety
- **Programs in the terminal cannot reach Kite itself.** The app's settings, extensions, keys and the rest of its private folder are not there for them any more, so neither an agent nor a package from the internet can change Kite. Your projects, the phone's storage and Alpine are as before.
- New installs keep settings and extensions in Kite's private folder on every Android version, where no other app can change them.
- **Kite Cloud: the daily limit cannot be passed** with a changed app, many requests at once, stopped requests or a new account for the same mailbox. The sign-in page warns about links that someone else sent you.
- **Extensions can no longer read your API keys and sign-ins from the phone's secure storage.** Kite asks before it installs an extension that is not from its store: extensions run inside Kite, so take only ones you trust.

### Skills
- **29 skills made by Kite**: website, landing page, full stack app, API, database, Android app, bots, security check, tests and others. Kite gives the agent up to three that fit your message, and the chat names them.
- Write or paste your own, get one from an address, or ask the agent to keep how you do something. Skills in a project (`.claude/skills`, `.cursor/skills`, `.agents/skills`, `.kite/skills`) are read too.

### Connectors
- **34 services with a token of your own account**: GitHub, Supabase, Render, Vercel, Netlify, Cloudflare, Stripe, Notion, Slack, Telegram and others, and any API by its address. The agent uses them without ever seeing the token. A wrong token is told before it is saved. The list shows the logo of each service, and every setting and skill of the agent has its icon. The agents in Extensions have their real logos too.

### The agent
- With Kite Cloud the agent no longer writes the same `.env` file again and again: it now sees the names in it, with hidden values.
- **Kite Cloud no longer says "Failed to fetch" in chats with some code.** A firewall in front of the server took lines such as `DROP TABLE` or `../../etc/passwd` for an attack. The app now sends the chat packed, which also uses less mobile data.
- Long tasks: after 200 steps it pauses and offers **Continue**. It keeps its plan and its skills until the end.
- Full paths such as `/home/me/app/index.html` are understood. Before, a file could end in a wrong folder of the project.
- A file that is open in the editor can be written again after a command deleted it. Every try showed "No such file".
- It puts steps that do not wait for each other into one request, so free plans last longer.
- It reads several files with one call. Small models read them one by one before, and each one was a request of your daily limit.
- On a VM it no longer looks for the file that is open on the phone.
- A page an agent wants to show while you are in another app opens when you are back.
- It repairs a project instead of deleting it to start over.
- Kite tells you when a reseller of models drops Kite's instructions.
- A step with a long title no longer makes the chat scroll sideways.
- You can write a message while the agent changes files. The keyboard closed at each file and the next letters were lost.

### Smaller things
- **Kite Cloud** stands next to the provider in the AI settings when you chose it, so signing in is easy to find.
- **Kite Cloud:** you are signed in as soon as you are back from the browser. It could take more than a minute.
- Many files deleted by a command are told in one message.
- "Left today" of Kite Cloud says 0 when the tokens of the day are used up, not only the requests.
- Pages the agent shows you while it works open in one browser screen. They lay on top of each other, and you had to go back through all of them.
- **The agent no longer goes in circles at your expense.** When a model looks at the same page or runs the same command again and again, Kite tells it to go on. If that does not help, the task pauses and you decide.
- "Left today" counts the day's tokens too. Long tasks use them up first, and the number stayed high until the limit came without warning.
- **Zen Mode** fills the whole screen.
- The first connection to a server waits while you compare its fingerprint. After ten seconds it ended with "Failed to connect", also when you trusted the server then.
- Fields for keys and tokens are hidden while you type. An address of a provider needs no `https://`.
- **Kite opens faster:** the pages for the browser and the settings load when they are needed.

### Other computers

- **The agent can use Windows, Mac, Linux and an Android emulator.** Ask it to test your project on one of them. The machines are those of GitHub Actions in your own repository, so the project has to be on GitHub and Dev Tools needs a GitHub token with the scopes "repo" and "workflow". Kite asks before each run. Your project goes to a branch of its own as it is now, and the branch is removed after the run. Your branches stay as they are, your other workflows do not start, and new or changed files that look secret, such as `.env`, are not sent. Public repositories run for free; private ones use the minutes of your GitHub plan, and a Mac minute uses the most.

## v1.0.1

What came out of the first recordings from a real phone, and new features.

### The agent
- **What a task cost.** Under a longer task you see how many tokens the model read, how many of them came from its cache, and how many it wrote. The numbers are the provider's own; when it sends none, Kite shows none.
- **It goes on when you leave Kite.** Android keeps Kite awake while the agent works, and a notification shows the step and has Stop. Questions come as a notification with Allow and Deny, and so does the result. A locked phone allows nothing. A step that can do harm can be denied from the notification, but only allowed in Kite.
- Swiping Kite away during a task no longer leaves "Agent is working" behind for good.
- With the chat closed, a mark on the menu button shows that the agent works, asks or is done. A bar over the editor opens the question or the result.
- **Talk to it while it works.** What you send waits above the message box and is read after the running step. You can take it back until then. Before, a message sent during a task was ignored without a word.
- **Go back to an earlier message.** The pencil on a message takes the chat back to before it, to change it and send it again. The files can go back too. What you wrote since is never overwritten, and the chat as it was stays in the list.
- **Plan first.** A new mode for bigger tasks: the agent reads the project and shows you a plan. It cannot change a file or run a command until you tap **Build it**, or you say what should be different.
- **Apply an answer.** Under an answer with code in Ask, **Apply with agent** puts it into the right files, with the diff and Undo. A code block shows which file it is for.
- What you are writing in the message box is no longer lost when a button elsewhere, such as **Fix with agent**, asks the agent.
- **Commands with `/`.** Type `/` in the message box: review, fix, tests, explain, commit and rules. A project can bring its own as text files in `.kite/commands`, and those made for Claude Code, Cursor and Copilot work too.
- **Name a file with `@`.** The message box lists the project's files and folders. In Ask, the text of the named files goes with the question.
- **Free models keep going.** When a provider says that it has room again within a minute, the agent waits and goes on. With Groq and Gemini it stopped with an error, because their message also names billing. It waits for a busy Kite Cloud in the same way. Plans of Gemini 2.5 Flash are shown too.
- A server of your own asks which model to use. Kite guessed a name there, and the first message failed.
- The chat goes down to the buttons under a finished answer. They were hidden behind the message box.
- Ask no longer shows the permission mode of the agent.
- Copy buttons on every question and answer. A long message of yours is folded, with **Show all**.
- **New task** in Ask no longer stops what the agent is doing.
- **Edits fail less often.** When a model gets the spaces of a line wrong, Kite finds the place if only one can be meant, and keeps the file's own indentation. Otherwise the model sees the closest lines and corrects itself in one step. It can also rename something in the whole file at once.
- **Security: a link in a project no longer leads out of it.** A project from someone else can hold a link with a harmless name that points to your SSH key. The agent's file tools and the previews followed it. They refuse it now and say why; links inside a project work as before.
- **Security: the agent asks before it opens a web address of its own.** A text in a project could talk a model into putting a key into an address and opening it. Addresses from you, from a search or from a page it read open as before, and so do your own servers and well-known documentation. **Always** counts for one site.
- A folder that cannot be read no longer ends a search of the whole project, and pictures are not sent to the model as text.
- The diff of a large file takes a tenth of the time and memory. It could make Kite run out of memory.
- Answers appear while they are written. A command shows its output and its time, one step can be stopped alone, and a command that failed looks failed.
- Finished steps fold into one line, such as "Edited 2 files · ran 3 commands", with the lines added and removed. The chat keeps its place when you close and open it.
- **Security: Git's own files.** The agent's file tools no longer change anything in `.git`: its settings name programs that Git starts. A command can still do it, and you are asked about commands.
- **Security:** Kite Cloud no longer gets a token that is part of a Git remote's address, nor `.git/config` and similar files.
- **Deny** stays on the screen when the project has a long name. It was pushed out at the left, and only Allow was left.
- Kite asks for Android's "All files access" when a command needs it, instead of failing with "Permission denied".
- npm projects in the phone's storage: that storage has no links, so `npm install` can fail there. Kite says so and copies the project to a folder where it works.
- The preview opens the port that the server really uses.
- The preview server of Kite sent the length of a file twice. Browsers accept that, but Node and tools made with it refused the answer.

### Change code with your own words (new)
- Select code and tap **Edit with AI**, or press Alt-K: say what should change and look at the diff. Use it, or ask for more. One Undo takes it back.
- Fix, refactor, comments, types and faster use the same view. Before, they replaced code you had not seen.
- An answer that was cut off is refused. It could replace half of a file.
- **The agent checks its own code.** After a change it asks the editor's language servers for errors, in JavaScript, TypeScript, HTML, CSS and JSON without installing anything, and fixes them before it says it is done. When no server knows a file, it says so instead of calling it clean. In a terminal: `kite problems app.js`.
- The agent no longer says that it opened a file that does not exist.
- **Stop** in the notification also takes the agent's open question away. It stayed there, and its button did nothing.
- **Fix problems with one tap.** On the Problems page, **Fix with agent** hands the errors and warnings of a file to the agent.
- **Security:** these actions no longer send a secret file such as `.env` to Kite Cloud. The agent and Tab already did not.

### Kite Cloud
- **Ask for a bigger plan.** The Kite Cloud page shows where to write, with your account and plan already in the mail. The message about a used-up limit says it too.
- The page loads again by itself when the internet is back.
- The sign-in is easy to find: on Home, in Profile, in Settings and in the agent. A provider you added yourself is counted as connected.

### Terminal
- **Fix with agent.** Hold on an error in the terminal, choose how much of it to select, and give it to the agent.
- The tab of a finished installation becomes a shell. It stayed as a dead tab.
- A command that needs a package runs by itself after the package was installed.
- The terminal panel no longer opens empty.
- The Install and Uninstall buttons of Codex, Claude Code and the others take every tap. The page made them anew all the time, and some taps were lost.
- `kite-home` copies a project out of the phone's storage, for tools that need links.

### Source control
- **Clone a repository without the terminal.** On Home, in Source control, in Dev Tools or from the command list: type `owner/repo` or an address, or pick one of your own when you are signed in to GitHub. Kite installs Git when it is missing, shows how far it is, and opens the folder as your project. You can stop it, and nothing half done stays behind.
- **Resolve conflicts with taps.** When a pull or a merge has conflicts, tap a file: the editor opens at the first one, with buttons over each of them for **Current**, **Incoming** or **Both**. You can also take one side of a whole file, or let the agent resolve them. Tapping such a file did nothing before.
- The keyboard no longer closes while you write the commit message, and a tap is not lost, when the panel looks at the repository again.
- **A rebase can be finished.** Kite only offered to abort it after a conflict. Now there is **Continue rebase**.
- A merge brings its own commit message.
- **Review with agent.** Before you commit, the agent reads your changes and the code around them and lists the mistakes it finds. It changes nothing.
- **A folder from someone else can no longer start a program just because you look at it.** Its Git settings can name programs (`filter`, a check of signatures, the settings of a submodule), and Git ran them as soon as Source control showed the project.
- **The AI writes the commit message.** Tap the button next to Commit: it reads the changes and writes a message in the style of your earlier commits. You can stop it and change the text. Of a secret file such as `.env` it only gets the name.

### Editor and app
- The headings of the Kite Cloud and Offline AI pages scroll with the page. They stayed on top of the text.
- The Problems page says when there are no problems. It was an empty page.
- **Reopen a closed tab** with Ctrl-Shift-T, from the command list or by holding a tab. It opens at the line where you left it, up to twenty tabs back.
- **Kite indents like the file.** The Tab key and Format use the tabs, two or four spaces that a file already has. Before, they always used the settings, which broke Makefiles and Python files of others. Go files and Makefiles start with tabs. Settings › Editor › Indent like the file turns it off.
- **`.editorconfig` is read.** In an open project its indentation counts for the Tab key and Format, its line length for Format, and saving takes away spaces at the end of lines and adds the last line break if it says so.
- **Format keeps your place.** The cursor jumped to the start of the file each time, also with format on save. Folded parts stay folded.
- When an agent or a command writes the file you look at, only the changed lines are replaced. Before, the editor took the keyboard, so what you typed in the terminal or the chat could end up in your code.
- A tap on the Emmet suggestion inserts it.
- Messages such as "Python is not installed" no longer lie over the key row. A tap for Tab or Ctrl hit them and started an install. They have an **Install** button now.
- Problems are a button in the header with the number of errors and warnings. The red button at the edge covered code. The page shows errors first.
- The command "Open file explorer" (Ctrl-Shift-E) opens what you choose. Before, nothing happened.
- Choosing no folder for a backup is no error any more, and a file that could not be inserted into a folder says why.
- **Phones with an old Android System WebView:** the terminal panel was wider than the screen, so the ends of lines were cut off, and the agent's chat had no colours behind buttons and messages.
- **Android 11:** the phone's back, home and recents buttons can be seen on a light theme. They were white on white.
- A theme extension has **Use this theme** on its page.
- One start screen without the grey flash or light bars around it, and no more messages at every start.

## v1.0.0

The first public release of Kite. It follows beta 1.7.0; the build number is 1042, so it installs over it as an update.

### Source control (new)
- A Git panel in the sidebar: changed files, branch, how far you are ahead or behind, commit, pull and push.
- Tap a file to see its changes, and stage, unstage or discard **one part** of it.
- Conflicts are listed, and a file cannot be marked as resolved while the conflict marks are still in it.
- **Git works in the phone's storage.** `git add` and `git commit` failed there with "unable to write file", because that storage has no links and the terminal had already moved the file away. The same happened to a file you made a link of with `ln`: it seemed to be gone. It now stays where it is.
- **Git in the terminal also works there.** It refused such a project with "dubious ownership", for you and for agents like Claude Code.
- A folder's own Git settings cannot start a program when you open the panel.
- The last discard can be undone. Creating a repository, branches and history are there too.
- Works for projects in phone storage or in the terminal's folders, and offers to install Git the first time.

### Agents in the terminal work with Kite (new)
- Claude Code, Codex, OpenCode, Gemini, Qwen and Copilot can now **control the editor**: open a project they made in the explorer, open a file at a line, read the errors, run a command in a terminal you can see, start and stop servers, and show the preview.
- Agents installed from Extensions are connected by themselves. For others: **Settings › AI Agent › Connect agents in the terminal**, or type `kite connect`.
- **Termux works too**: allow it in the same settings, copy the command and paste it into Termux once.
- `kite` in any terminal opens files and folders (`kite .`, `kite src/app.js:12`) and has `run`, `preview`, `problems`, `status` and `help`. It also works inside scripts and agents.
- Only programs with Kite's key get in; web pages are refused. Kite asks before every command from another app, and before dangerous ones from its own terminal.
- A command Kite types into an open terminal arrives whole. Its first letter was lost when it came right behind Ctrl+C.
- On phones whose graphics driver draws only half of each letter, the terminal draws its text another way.

### Show the agent a picture (new)
- The picture button in the message box adds up to three pictures: a design to build, or a screenshot of an error. Paste works too. It is in the agent, in Ask and on the start page.
- Kite makes them smaller first and sends only the newest ones again, so a long task does not cost more with every step.
- A model that cannot see pictures is told so and still answers; Kite says which kind of model to pick.

### Your chats stay (new)
- **The conversation is back when you open Kite again**, also when Android ended the app in the middle of a task: Kite shows the finished steps and offers **Continue**. Undo of the agent's edits still works then.
- The clock icon in the AI panel lists your last 50 chats. Open one to go on with it, or delete it. Chats are kept only on the phone.
- The project under the message box is right after a restart and when a folder opens or closes. The Git panel looks again when the project changed while it was reading.

### Kite stays open when the phone changes
- **Another text size, display size, language direction, SIM card, mouse or dock no longer restarts Kite.** The whole app loaded again each time.
- A new wallpaper or theme on Android 12 and newer still makes a new window, which no app can decline. What you typed just before is now saved first, and the new window waits for it.
- The same when you leave Kite with Back right after typing: the window closes when the text is safe.
- **Text typed into a file that another app opened in Kite is back after Android ended Kite.** It was lost, because such a tab does not come back by itself.
- **Kite no longer hangs at its start on a busy phone.** Android can report the start of a page after the page made its first calls. Kite threw those calls away, and the start screen stayed: "Kite is taking too long to start". Every page now has its own number, so nothing it asks for is lost, and it never gets an answer that was meant for the page before.
- **An update of Google Play services no longer closes Kite.** Android's WebView opens some of its fonts at the start, and up to Android 14 it keeps that connection. Android ends every app that has one when Play services restarts, so a terminal or the agent could stop in the middle of its work. Kite now has the connection closed a few seconds after the start.
- The preview's servers free their ports when a window closes, so the next one can use them.
- The **Problems** button at the edge grows with the phone's text size. Its text ran out of the screen.

### Run page
- **Pages called `a#b.html` or `50%.html` open in the preview.** They ended in "File not found".
- A page that asks for a `.md` file gets its text, as sites made with docsify need. It waited forever unless that file was open in a tab.
- Scripts from other servers load in the preview as they do in any browser. Kite added `crossorigin` to them, and servers without CORS then refused.
- A server's output shows the newest line. It jumped back to the first line with every new one, so you never saw what came last. Scroll up to read, and it stays there.
- A port that does not exist, such as 70000, is refused when you type it.
- Video and audio in a preview: the server no longer promises more bytes than a file has, and it can send only the end of a file.

### The explorer and the editor follow the disk (new)
- Files and folders that a terminal, an agent or Git adds, renames or removes show up by themselves.
- An open file that changed on disk is updated in place and keeps the cursor. Unsaved work is never replaced: you choose.
- A folder you open shows its files at once. After a restart it is open or closed as you left it.
- Find file and Search in files know files that a terminal or an agent just made, also in folders you never opened.
- A file that is read while a program still writes it is read again. On Android 11 it could stay empty in the editor, because older phones tell a file's time only in whole seconds.
- **A full phone no longer costs you a file.** When there is no room to save, the file on disk keeps its old content, your text stays open, and Kite says that space is missing.
- **Replace in all files works on the files as they are now.** With "Use index" on, it used the text from the last time Kite looked, so lines that a program had added since then were lost.
- **Files in an older encoding stay whole.** The agent turned letters such as é into � when it edited them. With the encoding on "auto", Urdu, Hindi or Arabic files could open as unreadable signs.
- Opening a Python or TypeScript file before the terminal is set up shows a short note once, not an error to click away.
- **Android 13 and newer: folders in the phone's storage open in the explorer again.** "All files access" was not looked at, so the folder stayed empty with "An error occurred". When access is missing, Kite now says which switch to turn on.
- **Internal storage is in the file browser on Android 11 and newer** and opens with one tap, without Android's folder picker. SD cards too. Without "All files access", a tap asks for it.
- The list under Find file goes away with the field, and filters also when Android sends no focus event.
- A swipe right after opening a file is kept. The text jumped back to where you were last time.
- **Save works again right after a save that failed.** After "no space left", Kite was still busy with its own copy and ignored the next Save without a word. What you type during a slow save is saved too when you press Save again.
- **Kite no longer keeps the processor busy while it waits.** The turning circle of a "Loading" box kept a processor core more than half busy, and one of them went on turning, unseen, for as long as Kite was open.
- Saving a large file no longer warns that somebody else changed it: Kite took its own save for a change.

### Renaming, copying and moving
- **Renaming never replaces another file.** Giving a file the name of one that is there already deleted that one without a word. Kite now refuses.
- **A folder with open files can be renamed.** Kite looked for the files of its subfolders in the wrong place afterwards. Open files of a folder with a similar name ("shop-old" next to "shop") were sent to the wrong place too.
- Pasting over a file or folder keeps the old one until the new one is complete, so a full phone costs you neither. In the explorer, overwriting always failed on the phone's own storage.
- Pasting next to the original makes a second one ("notes 2.txt"). The file browser did nothing before.
- New project: with a name that was taken, "Loading..." stayed for good and the Back key was dead. The next free name is now proposed.
- A new file or folder with a name that is taken says so. A folder tapped twice opens once.
- Deleting a folder in Termux or in the terminal's storage never follows a link out of it.
- **Deleting a folder leaves what its links point to.** Deleting `node_modules` of a project with workspaces emptied the source folders of the packages it links to.
- A copy has the same links and runnable programs as the original. A link back to its own folder was copied again and again, and a Python `venv` could not be copied at all.
- A file is never copied over another one in a folder whose name has a space.
- Folders such as `C# Projects` and `50% off` work everywhere: changes from outside show up there, and the terminal and the agent can use them.

### AI Tab (new)
- **The AI suggests the next lines while you type**, in grey at the cursor. Tab takes them, on the keyboard or in the row of keys above it, and so does a tap on the grey text. Go on typing and it goes away.
- It is off at first: turn it on in **Settings › AI Agent › AI Tab**, where you can also pick a small, fast model for it. It works with your own provider. On Kite Cloud it only answers when you ask, with **AI: Suggest code at cursor**, so typing does not use up your limit.
- Files with secrets, such as `.env`, are never sent.

### Outside tools: MCP (new)
- **The agent can use tools of other services**, such as an issue tracker, a database or your company's own server, through the Model Context Protocol. Add servers in **Settings › AI Agent › Outside tools (MCP)**: by address, as a program that runs in the terminal, or paste the `mcpServers` configuration you have from Cursor or Claude.
- Kite shows what a server offers as soon as you add it. When it does not work, it says why, and the agent goes on without it.
- **The agent asks before it uses an outside tool**, and shows what it sends and where to. Only "Full auto" skips that.
- Tokens are encrypted on the phone and never go to another server than the one you entered.
- Not supported yet: signing in with a browser window (OAuth), and servers with the old SSE connection.

### Make Android apps on the phone
- **New: `kite-apk` makes a real, signed APK in Kite's terminal**, without Android Studio, Gradle or a computer. Any folder with an `index.html` becomes an app; Java and Kotlin projects with layouts, texts and pictures work too.
- Start one with **Run › Android app (APK)** or `kite-apk new web my-app`, build it with `kite-apk build`, and `kite-apk install` opens Android's installer. A small app is about 25 KB.
- The first time it asks before it downloads Java and Google's Android parts (about 240 MB). Libraries from Gradle, such as androidx, are not supported, and it says so.
- Tap an `.apk` file in the explorer to install it, or type `kite install app.apk`. Android always asks you first.
- The build names what a page uses that older phones do not know, with file and line. Such an app works on your phone and stays empty on another one.

### Project rules
- **The agent follows your project's own rules.** Put them in `AGENTS.md` in the project's folder, and the agent and Ask read them before every task. `CLAUDE.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `GEMINI.md` and `.cursor/rules` work too, so a project from Cursor or Claude Code keeps its rules.
- The chat says which file is followed, with a button to open it. "Write project rules" in a new chat lets the agent write one for you.
- Rules cannot give the agent permissions: approvals stay as you set them. You can switch rules off in AI settings.

### FTP servers
- **The password no longer travels with the address.** With a file of an FTP server open, the AI and agents in the terminal were told its address with the password in it; Copy URI and the recent files had it too. Passwords are now kept apart, encrypted by the phone, and saved servers are changed over by themselves. If you used the AI with an FTP file open, change that password.
- **FTPS really encrypts now.** You could choose it, but Kite connected without encryption, so your password and files could be read on the way. Commands, lists and files are encrypted now, or Kite does not connect.
- A certificate that Android does not know is shown to you once, with its fingerprint. When it changes, you are asked again. The same goes for an SSH server with a new key, which was locked out for good before.
- **Kite says when the server refuses.** Deleting, renaming or making a folder was called a success although nothing had happened.
- Deleting a link deletes the link, not what it leads to.
- An empty folder can be renamed, folders such as "[id]" open, and names in Urdu, Hindi and other scripts stay whole.
- Two files made at the same time do not get each other's text, and answers of operations at the same time are not mixed up.
- After a break Kite connects again by itself. "Active" mode works. An empty port means 21.
- Copying on an FTP server also works when no folders are excluded.
- A file with `%`, `?` or `\` in its name opens. Kite failed, or asked the server for another file.

### SFTP servers
- **Deleting a link deletes only the link.** Kite emptied the folder it leads to, for example the live release behind `current`.
- **Two servers open at the same time do not mix.** An operation could reach the wrong server, and connecting to one cut the upload to the other.
- **A pasted file arrives as it is.** Kite wrote its bytes as base64 text.
- Renaming or creating never replaces another file, and never moves a file into a folder with that name.
- When the network goes away without a word, Kite says so after 30 seconds. It waited forever.
- Links show where they lead, also relative and broken ones. Names with `+`, `%`, quotes and backticks work.

### Extensions and zip files
- **New: Package Updates.** It shows newer versions of the packages in `package.json` or `requirements.txt`, says which ones may need changes in your code or are no longer maintained, and writes the versions you pick into the file.
- **HTTP Client works on phones.** The lines of an answer were glued together, so the status was 0 and the headers and the text were lost. Addresses with `[ ]` or `{ }` work, a request can be stopped, and the list of recent requests can be cleared.
- **A newer version of Kite's own extensions can arrive without an app update.** The version in the app still installs without internet.
- A CSS file could run its own script inside Kite when you previewed its animation. The preview is now closed off.
- Regex Tester: a pattern that would run for hours no longer freezes Kite; it says so after a moment.
- JSON Tools keep big numbers, `1.0` and repeated names as they are. CSS Units no longer changes names such as `.mt-10px`. The line, case and encoder tools work with Windows line breaks, accents and other scripts, and none of the tools changes a read-only file.
- Code Snapshot works on Android 11 with an old WebView. File Stats counts files with hundreds of thousands of lines and words in Hindi and similar scripts. TODO Finder goes on after a file it cannot read.
- The Coding Pet walks above the quick tools. It sat on the Esc key.
- **An update that does not work leaves you the old version.** It deleted the extension before. The old one is put back and runs on.
- On a full phone an extension was called installed although files were missing, and installing it again did not help. Kite now says so, and installing again repairs every file.
- **Cancel stops an installation**, also while it still downloads. An empty or wrong download says what is wrong with it.
- **Compress really compresses**, counts up instead of down, names the zip after the folder and never leaves a cut zip behind.
- An imported project gets the name of its zip and lies directly in its folder, also when it comes from GitHub. When the import fails or you cancel it, nothing stays behind.

### Works with nearly any AI provider
- **Claude costs less in long tasks.** Kite marks what Claude already read, so with your own Anthropic key each further step reads it from Claude's cache instead of paying for it in full again. A server that does not know the marks is asked without them.
- Requests to your provider now go through the phone's own HTTP client. Servers and relays without browser (CORS) support, and computers on your network, no longer fail with "Failed to fetch".
- When a provider refuses a request, Kite reads why and asks again the way it wants: other token names and limits, no temperature, streams only, no system message, the Responses API (Codex) or the Messages API (Claude). It remembers this for each model.
- **Models without tool calling can run the agent too**: Kite describes the tools in text and reads the calls from the answer, in the formats of Qwen, Kimi, DeepSeek, Mistral, Llama and others.
- Kimi, DeepSeek and Gemini 3 get their thoughts and signatures back, which they need to continue after a tool.
- Endpoint URL accepts what a provider's docs show, with or without `/v1` or `/chat/completions`. The model list comes from the provider.
- **Your key stays with the server you entered.** When a provider sends Kite on to another server, Kite names it and asks you to enter it. A move on the same server, or from http to https, just works; it failed before.
- **Test connection** also checks that the agent can use its tools with the model.
- Claude Code, Codex CLI and Qwen Code can use your custom provider. Codex works again with its current version, which removed an option Kite used.
- **Long tasks go on with small models.** When a conversation gets too long for the model, Kite leaves out old steps or asks for a shorter answer and carries on. What you asked first and last always stays. It used to stop with an error.
- After a stopped or failed task you can write again with models that want strict turns, such as Gemma and Mistral.
- **A provider that does not answer no longer looks like a hang.** The chat counts the wait and says who is silent. The agent waited up to 40 minutes before; now it stops after the first long silence, and offers another model.
- When a gateway gives up on a slow model (504, 524), Kite asks for a stream, which such gateways let through.
- The AI settings no longer stay open twice when you tap the next row while a slow phone still saves the last change.
- **Test connection** ends after a minute, and Stop works at once while Kite waits for a rate limit.
- **A busy provider no longer ends the agent's task.** When it says "rate limit" without a time, Kite waits a little and goes on, up to three times. A used up quota is told at once.
- Some relays send such an error inside of an answer. The agent called it an "invalid response", and Ask showed an empty answer.
- When a provider keeps answering 503, Kite says that it may not have the model you picked, and where to pick another.

### The agent uses your app (new)
- After a change the agent can now **use** the page it built: press buttons, type in fields, press keys, play a round of a game, and read the result. It sees script errors, failed files and dialogs on the way.
- The page opens at its real address, so saved data (`localStorage`), modules from Vite and page addresses work in the check. They used to be reported as errors in apps that were fine.
- Checking a page works on phones: the agent got "Cannot read property 'replace' of undefined" there for every page that opened fine.
- It only does this on your own local pages, never on websites, and the page cannot reach Kite's data.
- A page that hangs in an endless loop is reported after ten seconds, and Stop works while a page is checked.

### Agent: safer with your files
- Files with Windows line breaks can be edited over several lines, keep their line breaks, and are undone without a false "changed after the agent" warning.
- A call without the file's content no longer empties the file; the model is asked to send it again. JSON sent as an object is written as JSON.
- When a file could not be saved, the agent hears so. It used to report "Wrote".
- A file a command just changed is read again before the agent edits it.
- With Kite Cloud, text you selected in a secret file such as `.env` is not sent, in Agent and in Ask mode.
- **Secrets do not follow you to Kite Cloud.** After switching from your own key to Kite Cloud in the middle of a chat, a `.env` file read earlier was sent along. What a command prints of `.env` values and private keys is blanked out too.
- **Continue after Stop goes on with the task.** The model only read that you had stopped it, and ended the task there. A command that you stopped half way is no longer called "not run".

### Offline AI page
- A download goes on showing its progress after you leave the page and come back. The numbers stood still.
- A model you name yourself is in the list while it downloads, with **Cancel**.
- Downloaded models are listed also while Ollama is stopped. They looked as if they were gone.
- When you delete the model you were using, another downloaded one takes over, or Kite asks you to choose.

### Your choices stay
- **An editor theme you choose is kept when the app theme is System**, also after a restart. System is the default, so an installed theme was lost each time Kite started, and Settings refused to change it.
- When the chosen project was closed, Source control and Run ask which one to use. Source control had only "Try again", which could not help.
- A mistake in a hand-edited `settings.json` no longer costs you every setting: your file is kept as `settings.broken.json`, and Kite says so.

### Preview errors (new)
- When a previewed page throws an error, rejects a promise or cannot load a file, it shows on the **Problems** page with file and line.
- Tap it to open the file at that line, or tap **Fix with agent** to hand over the whole list.
- Works for Run (▶) and for static files started in the Run panel. The list of a page is cleared when it loads again.
- Pages without a `<head>` keep their layout in the preview: Kite no longer puts its script in front of the DOCTYPE.
- The preview's console works on phones with an old Android WebView (before version 86). It stayed empty there.
- A link to a folder without the last `/`, short links such as `/about`, and files with `#` or `%` in their name open in the preview. One missing file in a folder from another app no longer blocks all files after it.

### Kite Cloud
- Your profile shows the plan of your Kite Cloud account and the requests left today.
- Admin page: **Load models** asks a provider which models it has, so you tick them instead of typing their names.
- Admin page: a saved provider key is only ever sent to the server it was saved for. Another address needs the key again; a team member could have had it sent to a server of their own.
- A provider's limit for requests at once holds when many arrive together. When a provider no longer has a model, the next one is asked, and one user's flagged message no longer pauses a key for everybody.
- The server passes on only what a plan pays for. A request that asked for fifty answers at once, a longer answer under another name, or a paid web search went to the provider as it was.
- The app now connects to Kite's own server: sign in on the Kite Cloud page and use the agent without your own key. The page says when the service is not open yet.
- Announcements and planned maintenance show above the chat. You can close an announcement; it does not come back.
- Shows your plan, what is left today and when it resets. Each problem has its own clear message.
- A lost connection does not count a request twice, and Stop frees your place at once.
- Ask mode with Kite Cloud no longer shows an empty answer.
- When the server is still starting, the app says so and waits up to 90 seconds instead of failing. A dropped connection no longer ends the sign-in.

### Safer
- **Websites cannot reach the AI on your phone.** Kite started Ollama open to every page in the phone's browser, which could use, download and delete models.
- **Dev Tools: a token no longer stays in the terminal** when signing in to GitHub or Docker fails. Every program started there afterwards could read it.
- "Leave empty to remove" works for saved API keys and tokens. OK stayed grey until you typed something.
- **Previews keep your secrets.** The preview servers gave `.env` files, private keys and Git's own folder to every app that asked, and answered a website that led its own name to your phone. Now they refuse both, and the Run page says so in the output.
- API keys, access tokens and the Kite Cloud sign-in are now **encrypted with the Android Keystore**. Keys from older versions move over by themselves.
- A phone whose secure storage opens slowly no longer looks as if its keys are gone.
- **The terminal server asks for a key.** Before, any app on the phone, and any web page open in a browser, could run commands in Kite's terminal and read its files.
- Native functions answer only Kite's own page. A web page the agent checks can no longer reach them.
- Documentation from language servers is cleaned before it is shown: code hidden in a project's comments no longer runs in Kite.
- A link on a web page can no longer install an extension without asking you.
- **Other apps stay in your files.** An app that you gave one of Kite's folders could reach out of it, to Kite's own files and the installed Linux. Now it gets what is in `public` and nothing else. Deleting a folder from another app works too, and never follows links.
- Kite's data is left out of Android's cloud backup.
- Key files that a killed command left behind are removed at the next start. They are no longer written to shared storage, which other apps could read on Android 10 and older.
- New installs on Android 10 and older keep plugins, settings and unsaved text in private storage.
- The app's local web server lets go of requests that are never answered, limits their size and no longer keeps a core busy while it waits.
- The agent asks every time, also in Full auto, before commands that stop programs by name, delete outside the project, force-push, reset or run a script from the internet.
- About has a **Privacy** page and the **open-source licences**.

### Terminal
- **Closing a terminal tab no longer ends the shells of the panel at the bottom.** When it was the last tab, also the one that says "Linux is ready", a server running in the panel stopped with it.
- Setting up Linux happens once, also when two parts of Kite ask for it at the same time: the second one used to delete the files of the first. You can close its tab; it goes on and says when it is ready.
- **"Open in Terminal" is there for projects in phone storage**, also when you chose them with the Android folder picker. Only folders inside Kite had it.
- "Open in Terminal" in the explorer works with every folder name. A folder with `$(...)` in its name could run a command.
- Closing a full-screen terminal while its shell or SSH connection starts ends that shell. It used to run on without a tab.
- Programs that use the whole screen, such as Vim and Claude Code, always know its exact width. Lines could break one column too early after a zoom.
- A terminal keeps its name after a restart of Kite, two opened at once get different numbers, and a pinned SSH tab is no longer looked for on the phone.
- The round button for the quick tools comes back when a terminal closes.
- **Restoring a backup of the terminal is safe.** A damaged, incomplete or wrong file used to delete the whole Linux and then show "Loading" for ever. Now the backup is unpacked and checked first, and nothing changes when it is not good.
- A backup works on Android 11. An older backup in the same folder stays until the new one is complete, the file gets exactly its name, and folders inside a picked storage can be chosen.
- A backup that could not be saved, for example on a full card, no longer says "successful". It also leaves no second copy inside Kite, which took hundreds of megabytes.
- Uninstalling Linux works with packages that have write-protected folders, and never ends in "Loading" for ever.
- **A long press selects the whole word in every language**, for example in Urdu or Russian, and the right one behind wide signs such as ✅. It also works on short names at the start of a line.
- When a call or the back gesture interrupts you while you select text, the handles no longer get stuck.
- Saving in the terminal's folders works on phones with an old Android WebView (before version 92).
- Closing the question Node.js or browser preview runs nothing. It used to open the preview.
- The first command in a new panel no longer loses the project folder.
- **Commands keep their line breaks and their last lines.** On a phone the output of Git, of agents in the chat and of the agent's own commands arrived as one long line, and its end could be missing. Source control could not show a repository because of it.
- If the shell never connects, Kite says that nothing was run instead of losing the command.
- A tab that is closing says so. A shell the terminal server forgot, but that still runs, is no longer reported as stopped.
- Closing a tab while its shell starts ends that shell. A stop that is not confirmed offers Check status and Retry.
- Restart keeps the tab's name and place. Panel tabs and full-screen terminals have different names.
- The paste dialog names the target, shows the text and never presses Enter.
- Hiding the panel does not open the keyboard.
- `/root` and `/home` open the right folder. They are the same place as `/public`.
- The terminal works on Chromebooks, Intel tablets and emulators. Its setup stopped there with "can't fork: Function not implemented".

### Bug reports
- **A report has the error you just saw.** The last half minute of the log was missing.
- The log keeps every entry. Two in the same moment became one, so the line that says what failed was often lost.
- Passwords in FTP and SFTP addresses are taken out of the log before it is written.
- The log stays below 1 MB. It grew to 10 MB, and all of it was read and written again every 30 seconds.

### Lists, tokens and references
- Searching the references of a name again in a tab shows the new result. The old list stayed.
- The sound player shows play or pause as it really is, also after a phone call, and says when a sound cannot be played.
- The outline and the references open in their place again after you dragged them away. They came back below the edge of the screen, and opened again quickly not at all.
- A slow search for references no longer shows its result under the name of the next one. Types such as `Map<string>` are shown whole.
- **Lists show code as it is.** A bookmark or TODO on a line such as `<div class="card">`, a commit called `Use <T>` or a file named `<b>.txt` was empty or cut, because the text was read as HTML.
- "Find references" of names like `name`, `type` or `string` no longer breaks the lines it shows.
- Dev Tools: the npm and Hugging Face tokens you save now reach npm and the Hugging Face programs. Nothing used them. Removing a token can also sign you out in the terminal.
- Dev Tools: "Use a server" for Docker stays on for new terminals, and a server on its own port is not added to the known hosts again each time.

### Search, Markdown and extension pages
- **The search bar finds and writes exactly what you type.** `C:\new` or `"\n"` was not found, and as a replacement it put a line break into your file. The number of the current match is right for matches that touch, and the arrow keys start with your last search instead of the oldest.
- **Kite knows that the keyboard closed while the phone lies on its side**, and when turning the phone closed it. It took that for an open keyboard, so the editor and the menus did not react. The height comes from Android's public interface now, not from a hidden one that new versions may take away.
- **Enter in the command palette and in Find file runs what you typed.** Pressed quickly, it ran the first entry of the older list, for example the command you used last. The palette also shows the last used command first.
- **The tap that closes a menu does nothing else.** A slightly longer tap also pressed what lay below the menu, such as Run or a tab's close button.
- Searching a list for `c++` or `(` works; it stopped with an error. Notifications show text with `<` and `&` as it is, two short messages no longer lie on top of each other, and the recent files keep ten entries.
- **The Back key closes the message or list you see**, also when two are open on top of each other. It closed the one below, and then nothing happened.
- The preview's console shows what is in lists, objects, maps and errors, draws `console.table`, moves groups to the right, and understands styled messages. They were shown as `Array`, `Object` or HTML code.
- The console shows texts that are thrown and promises that fail. Both were missing.
- `console.log` of an object without a class, of a symbol, and `console.timeEnd` with an unknown name no longer stop the page's script.
- A JavaScript file that writes more than 100 lines a second shows all of them. After 5,000 lines Kite says how many are left out.
- Urdu and other letters in a page's scripts are right in the phone's browser too, also when the page has no `<meta charset>`.
- FTP and SFTP folders: after a file or folder gets another name or moves, Find file and the search know its new address and forget the old one. A new `node_modules` folder is left out like the others.
- Format works the first time: the file is formatted as soon as a formatter is chosen. It had to be pressed twice.
- Format follows a project's `.prettierrc` in YAML too, and its `overrides`. Kite says so when it cannot read the settings; before, it used its own without a word.
- A language chosen for a file without an ending, such as `deploy`, is for that name only. It was used for every such file: `Makefile`, `LICENSE`, `.gitignore`.
- Choosing another encoding works on files that were never saved, and Kite says so when a file cannot be read again. Both did nothing.
- File info counts lines and words right: blank lines count, the end of the file is not a word. It no longer leaves a copy of a server's file in Kite's cache.
- Forms keep OK switched off while any of their fields is wrong, not only the last one you changed.
- **A held shortcut button stops when you let go.** With "Shortcut key trigger" set to click it went on until the next tap: arrows ran away, Tab and Delete kept changing the file. Buttons that do not repeat now do nothing when held. Enter on a button works from a keyboard.
- **"Whole word" in Search in files works in every language.** It found nothing for a word in Urdu or for `$price`, and it took "sum" inside "résumé" for a word. With `one|two` as an expression it holds for both.
- Replacing text in files on a server writes `$&` and `$1` as you typed them, unless you search with an expression.
- **The Markdown preview shows pictures and opens links whose names have spaces, Urdu letters or a `#`**, also SVG pictures and pictures of a README copied from GitHub. A picture that is missing shows its description.
- `.markdown` files have a preview too, and links and code are readable in dark themes.
- **A file that cannot be opened says why.** A tap on one that is gone, or on a server that does not answer, did nothing at all.
- An extension without a README, an author or a picture has a page again, with the button that removes it. Its page shows its own pictures.
- **An extension can need another one from Kite's own store.** Kite looked only in the store of the original editor. That store is no longer told an id of your phone when something is installed from it.
- Pictures, videos and sounds you closed no longer stay in the memory.
- The explorer no longer misses a file that an agent or the terminal makes right after you open a folder, or while the folder is being read.
- **Run works for Kotlin files.** Kite asked Alpine for a package that does not exist. It now gets the compiler from Maven Central after you say yes, and checks every file it downloads. For Dart, which has nothing for Alpine, it says so instead of offering a download that fails.

### Text tools
- JSON: Format, Minify and Sort keys keep every number, text and name as you wrote it. Before, a long id like 12345678901234567890 was rounded and repeated names were dropped.
- Base64 also works for big files and reads the kind used in web addresses. HTML: Unescape no longer cuts the text at a `</textarea>`.
- The letter case commands change the word at the cursor instead of turning the whole file into one name, keep lines and indentation, and know letters with accents.
- Sort, reverse, number and join lines take whole lines and leave the line break at the end of the file alone. Tabs and spaces follow the tab size you set.
- The Markdown table of contents links to the same names as the preview and GitHub, also for repeated headings.
- A bookmark opens its file again when it was closed. Commands say so when a file is read-only or a package name or address is wrong.

### Settings and fonts
- **The default editor font is really Roboto Mono now.** A limit in its style sheet kept it for a few old Cyrillic letters, so everything else was drawn with the phone's own font.
- **A terminal font, theme or text size picked outside the Terminal settings page is saved.** It was forgotten at the next start until that page had been opened once.
- Terminal settings also reach the shells in the panel at the bottom at once, not only the terminals in editor tabs, and the rows are fitted again when the letters change size.
- The first start and the second start look the same: Kite wrote "dark" into the settings while it showed the theme of the phone.
- Two changes shortly after each other are saved in their order, a mistake in an extension no longer keeps a setting from being saved, and a folder added to the excluded folders counts at once.
- "Restore default settings" really brings the defaults back, also the second time, and keeps your language.
- Two fonts of your own with names in Urdu or Arabic of the same length no longer replace each other. A font name may start with a digit.
- "Custom" in the quick list of app themes opens the custom theme page. Nothing happened before.
- **A tap on a row of a quick list picks it** (commands, find file, themes, encodings). The list closed under the finger and nothing was picked. This came with an earlier fix for that list.
- The terminal theme can be changed while the app theme is "System", which is how Kite starts. An app theme you pick also brings its terminal theme, and with "System" the terminal follows light and dark mode.
- Shortcut buttons can be dragged every time. Every second drag did nothing.

### Easier to read
- A page you closed cannot stay behind the next one when the phone is busy, and closing twice no longer breaks the Back button.
- Run notices a port that is taken by a program that does not answer, and a server that could not start is not shown as starting.
- An offline model whose download was cut off is not shown as complete. Starting it again goes on where it stopped.
- The bars at the top and bottom dim like the page behind a dialog, instead of turning brown.
- Status colours, faded texts and buttons on the Settings, About, Kite Cloud and Source control pages have enough contrast in light and dark themes.

## v1.7.0

Fixes from the tester's fourth review, a review card for the agent's edits, Kite Cloud, release signing and in-app updates.

### Agent: review every change
- When a task ends, a card lists every file it changed with +/- counts and a line diff.
- **Keep** or **Undo** each file, or **Undo all** / **Keep all**. Undo puts files back as they were before the task and removes files the agent created.
- If you edited a file after the agent, Undo asks first. The agent is told which files you undid.
- The card also appears after an error or Stop, so half-finished work can be undone.

### Kite Cloud (no API key)
- Sign in with GitHub (a code; only your username is kept) and use the agent without your own key.
- Shows the model, the daily limit, today's usage and the reset time. When the limit is used up the agent says so and when it resets.
- Clear boundary: your project and commands stay on the phone; secret files (.env, keys, keystores) are never sent.
- Delete your account and its usage list from the app.
- Shown as Coming soon until the Kite Cloud server is live. The server is in `cloud/`.

### Release signing and updates
- Signed with Kite's release key (fingerprint in `release/signing-cert.sha256`). Moving from 1.6.0 needs a one-time reinstall: see `release/README.md`.
- Kite checks for a new version (once a day when allowed, or Settings › App settings › Check for updates now), downloads it from GitHub, checks its SHA-256 and opens the installer.

### Review 4 fixes
- A stopped Run task started again on another port now really uses the new port (card URL, PORT, readiness check, Copy URL). Static files too.
- Restart keeps the terminal panel open, even with one tab, and offers Retry if the new shell fails.
- Two quick taps on + with seven tabs open stop at eight.
- A model answer whose body drops after the first bytes is retried like a lost connection.
- A failed web search (429, 503, captcha page) is reported as a failure, not as "No results".

## v1.6.0

Fixes from the tester's third review, a smarter agent, terminal tabs and a built-in browser for the agent.

### Agent: gets unstuck
- A 502, a gateway error or a dropped connection is retried automatically (up to 4 tries) and the chat says so.
- An answer cut off at the token limit continues by itself. A file write that was cut off is not run half-done; the agent is told to write in smaller parts.
- The agent shows a live **Plan** checklist for bigger tasks.
- It starts with a look at the project tree and the open file, so it does not waste steps.
- Old command output is shortened in later requests, so long tasks stay fast.
- If the same action fails twice, the agent is told to change approach instead of repeating it.

### Agent: built-in browser
- **web_search** and **read_url**: the agent can look up docs and error messages and read pages as text.
- **preview_page**: the agent opens its own web app in a hidden, sandboxed browser and sees the title, the text on screen, script errors (with line numbers) and files that failed to load. The sandbox cannot reach Kite's storage or your keys.

### Terminal
- The bottom terminal panel has **tabs**: +, tap to switch, tap the active tab to rename, bin to close. Every shell keeps running in the background.

### Run panel (review 3)
- The agent only sees and stops servers of its own project. Another project's server is refused.
- Tapping Run twice quickly starts one server, not two.
- If Stop cannot be confirmed, the card keeps the process: Restart and Run stay blocked, with **Retry stop** and **Check status**.
- **Serve static files** no longer needs Python: Kite's own server serves the folder with UTF-8.
- Agent "Always" approvals reset on any permission-mode change, even Ask → Edits → Ask.
- `kite .` requests split anywhere in the output (even inside the marker) are no longer lost.

## v1.5.0

Fixes from the tester's second review, plus the Run panel.

### Run panel (new)
- One place for every server Kite starts: project, folder, command, address (127.0.0.1), start time, status and live output.
- Open, Copy URL, Restart and Stop per server. Stop ends only that server; other apps and terminals are left alone.
- Running the same server again reuses the one that is already running.
- If a port is used by something Kite did not start, Kite says so and offers a free port. It never kills it.
- Static sites are served with UTF-8, so Hindi and other scripts show correctly.
- Open it with Ctrl-Alt-R, or from Run project for dev servers. The agent uses it too (start_server, stop_server).

### Project and Stop
- Commands typed into the terminal by Kite (Run project, Git) run nothing if the project folder cannot be opened.
- Closing the chosen project no longer silently picks another one. The chip shows "(closed)" until you choose.
- Retry will not move a failed request to a different project; it offers to switch back or start a new task.
- "Always" approvals reset when the permission mode changes, even mid-task.
- Stop shows "Stop requested…" and tells you if Kite could not confirm the command ended.

### Search, CLIs, launcher
- Search says when matches were cut off, even inside one file, and says "No files could be searched" instead of "No matches" when nothing was readable.
- CLI install and repair use the program's own exit code; a broken CLI is never marked installed. A failed npm uninstall keeps it listed with the error.
- `kite .` requests split across output chunks are no longer lost, and the agent sees whether Kite opened the folder.

### Other
- Dev Tools (Ctrl-Alt-D) and Offline AI (Ctrl-Alt-O) shortcuts now open their pages.
- Ollama install checks that the program starts and shows its package version.
- Unit tests run on every push; the APK is published only when they pass.

## v1.4.0

Fixes from the tester's review of 1.3.0.

### Agent: right project, real Stop, Retry
- The agent works in the project you pick: tap the folder chip under the prompt to switch. With no pick it uses the folder of the open file, not just the first folder.
- When the open file is in another project, the chat says so and offers to switch.
- Commands never run in a different folder. If the project cannot be reached, nothing runs and the agent says why.
- Approval cards show the folder a command runs in. "Always" now covers one action in one project only, and resets when you change project or permission mode.
- Stop really stops: the running command is ended, and no further action starts.
- After a network error (502, "Failed to fetch") or Stop, a **Retry/Resume** button continues from the last finished step without repeating it.
- Search reports how many files it checked and says when it was incomplete, instead of a wrong "No matches".
- The agent is told never to kill processes by name, only the ones it started.
- Tables in replies show as cards that fit the phone.

### Terminal
- Pasting code no longer floods the terminal with install suggestions. Words like `const`, `age:` or `Create` get a plain "command not found".
- Pasting several lines asks first: run in terminal, paste into a new file, or send to the agent.
- Installing a missing package always asks first (default is No).
- `kite .` from agent commands and CLI chats now opens the folder in Kite. Where nothing can receive it, `kite` fails with a clear message instead of pretending it worked. Existing phones get the new launcher automatically.

### Run
- Plain `.js` files ask: Node.js in the terminal or browser preview.
- Missing languages are downloaded only after you say yes. Two runs never share the same build file.

### Agent CLIs
- Install only counts as done when the program exists and starts. Failed removals keep the CLI listed and show the error.
- The extension page checks Alpine each time it opens.
- Each CLI shows what it does on its own, and the first chat asks once to confirm.
- CLIs refuse to start in the wrong folder.

### Offline AI
- Asks before downloading Ollama and shows free space.
- A failed install shows the last lines of output.
- Stop only stops the Ollama that Kite started.

### Other
- Search results show the folder next to each file name.
- File Stats counts lines like `wc -l` (a final newline is not an extra line).
- The purchase notice shows only on paid plugins.
- Cloud "Notify me" is now "Remind me on this phone", because nothing is sent anywhere.

## v1.3.0

### Offline AI
- New **Offline AI** page (AI settings, Welcome, Dev Tools or Ctrl+Alt+O). One tap installs Ollama, then download a model with a live progress bar and use it with no internet.
- Fixed: Ollama would not install because Alpine 3.21 has no Ollama package. Kite now takes it from Alpine 3.23 together with the C++ runtime it needs.
- Kite starts Ollama by itself in the background when you send a message, and the model picker lists the models you downloaded.
- Six phone-sized models with size, RAM and "Agent + Ask" or "Ask only" labels.

### AI coding agents
- Each agent CLI has its own extension page with the official badge, which key it uses, and **Chat in sidebar**, **Run in terminal** and **Uninstall** buttons.
- After installing, its chat opens in the sidebar right away.
- **Run in terminal** opens the CLI's own full-screen interface in the terminal panel, with your key passed privately.
- New: **Qwen Code** (works with OpenRouter, including free models) and **GitHub Copilot CLI**.
- Claude Code now also works with an OpenRouter key.
- New icons for every CLI.

### Store: 30 extensions, all made for Kite
- Removed the third-party plugins that were written for another editor.
- New: TODO Finder (sidebar), HTTP Client, Color Palette, Code Snapshot, Share Server (public link through a Cloudflare tunnel), CSS Animation Preview, Regex Tester, JSON Tools, Encoders, Case Converter, Line Tools, Generators, File Stats, Coding Pet, and the Chai and Rose Dusk themes.
- Extensions can run commands in the terminal panel (`terminal.run`) and open files at a line (`openFile`).

### Shortcuts
- Ctrl+Alt+I AI agent panel, Ctrl+Alt+A give the agent a task, Ctrl+Alt+D Dev Tools, Ctrl+Alt+O Offline AI.
- Quick tools: new Run, Terminal, AI, Comment, Format and Find file buttons.

## v1.2.0

### Install anything in the terminal
- Type a missing command and Kite offers to install it: press Enter and it runs `apk add`, then runs your command.
- New `kite-install <name>`: finds the right Alpine package by command or package name.
- `sudo` works in install scripts, and `pip install` works without the "externally managed" error. Glibc programs can run after installing gcompat from Dev Tools.
- Tools installed by pip, npm, go, cargo, bun and deno are on the PATH.

### Dev Tools
- A new page (Welcome → Toolkit, Profile, or the command palette) with one-tap setup for:
  - **GitHub CLI:** sign in with a token, clone, list repos, set your git name and email.
  - **Docker CLI:** install, log in to Docker Hub, and run Docker on your VPS over SSH.
  - **Ollama:** install, start, download a model and use it as Kite's AI.
  - **VPS & SSH:** save servers, connect, make an SSH key and copy it to a server.
  - **Tokens:** GitHub, Docker Hub, Hugging Face and npm tokens stay on this device and never appear in the terminal.

### Fixes from screen recordings
- No more "keybinding conflict" toast after the update.
- Model picker with search and a free-models filter; tap the model name under the chat box to change it.
- Agent and Ask chats are separate, and errors show a button to fix them (choose another model, open AI settings).
- Rate limits wait and retry once. Empty replies show a clear error.
- Slimmer scrollbars, a shorter terminal welcome, friendly names in Running processes, and an "Add API key" button for agent CLIs.

## v1.1.1

- **Run any file:** the Run button now shows for Python, C, C++, Java, Go, Rust, Node, Ruby, PHP, Lua, shell and more. It saves the file and runs it in the terminal, installing the language with apk the first time.
- **Terminal panel:** a VS Code style terminal docked under the editor. Open it from the terminal button in the header, the welcome screen or Ctrl+`. Drag its top edge to resize.
- **Phone storage in the terminal:** Kite asks for "All files access" so Python and other tools can read files in /sdcard (fixes "Permission denied").
- **Agent errors explained:** a model without tool support now says so and tells you what to pick. On OpenRouter the model list shows only models that support tools, free ones first. When credit is low, Kite retries with fewer tokens.
- The in-app browser shows the Kite logo.

## v1.1.0

### New name and look
- CodeNova is now **Kite**. New kite logo, launcher icon, splash and notification icon.
- New default theme: slate with a coral accent, in dark and light, with matching editor and terminal colours.
- Compact command menus with icons, a cleaner Files panel and colour-coded icons for built-in extensions.

### Agent CLIs
- Install **Codex CLI**, **Claude Code**, **OpenCode** or **Gemini CLI** from Extensions → Agent CLIs. They install in the background in Alpine; no terminal needed.
- Each installed CLI gets its own chat in the sidebar. Messages run in the open folder and the replies stream back. Your own provider key is used and never shown in the process list.

### Extensions
- The store now lists 30 extensions: 14 Kite themes and tools that ship with the app and install offline, plus 16 community extensions that work with the new editor.

### Profile and help
- Profile button at the bottom of the sidebar: name, plan, connected AI providers and quick links.
- Help works offline: a user guide, FAQs and a bug report you can share from any app.
- Release notes are bundled with the app.

### Under the hood
- Release builds are no longer minified, so plugins and the native bridge always find what they look up.
- Every remaining old-brand reference in the interface, notifications, terminal and Android code was replaced.

## First beta (1.0.0)

The first beta of Kite, an AI agent code editor for Android with a real Linux terminal.

### Agent
- An AI agent that plans the work, creates and edits files in the open folder, searches the project and runs commands in the Alpine terminal.
- Three permission levels: **Ask first**, **Auto-edit** and **Full auto**. Every file change and command shows as a card you can expand.
- Bring your own key: Anthropic, OpenAI, Google, OpenRouter, Groq, DeepSeek, Mistral, xAI or any OpenAI-compatible server. Keys stay on the device.
- Ask mode for quick questions about the open file or selection.
- The terminal is installed automatically the first time the agent needs it.

### Editor
- Home screen with a composer: describe what to build and the agent starts.
- Kite Dark and Kite Light themes, with a matching terminal theme.
- 20+ built-in extensions: encoders, generators, snippets, scratchpad, TODO finder, markdown outline, terminal tools and more.
- Extension store that installs extensions from GitHub or any `.zip` link.
- FAQs ship with the app and work offline.

### Terminal
- Alpine Linux in proot, with `apk` packages, shared `/public` folder and storage access.


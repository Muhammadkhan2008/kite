# Examples

Two apps that Kite's agent wrote from one message each, with the tools it has on a phone.

| App | What it shows |
| --- | --- |
| [`kharcha`](kharcha) | An Android app for daily expenses: total of today and of the month, a chart by category, undo, export to CSV. No libraries, no internet permission. |
| [`studyboard`](studyboard) | A web app for Windows and Linux that needs only Node 18 or newer: a board for study tasks with drag and drop, due dates and search. |

Kharcha becomes an app on the phone itself. In Kite's terminal:

```sh
kite-apk build kharcha/app
kite install kharcha/app/build/Kharcha-1.0.0.apk
```

StudyBoard starts with `start.bat` on Windows and `./start.sh` on Linux.

[`examples.yml`](../.github/workflows/examples.yml) runs both on GitHub's Windows and Linux machines, and Kite's emulator checks build and use Kharcha.

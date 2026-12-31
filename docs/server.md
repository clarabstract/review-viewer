# The review server

How the review viewer's server behaves, whichever skill feeds it. A skill runs it through a small `review-server.mjs` of its own that hands over its adapter (see the [README](../README.md)); the commands below are that script's. The skill's own reference describes its answers and its addresses.

## Serving

The server serves the review page from the files, rendered fresh on each request by the adapter's renderer. When any file the adapter's `files.watch` names changes, the page says "The plan has changed." with Reload and Dismiss, plus "Reload and show changes" when there is something to compare with (it opens the reloaded page on the newest comparison, the revision's after a revision; see [What changed](#what-changed)). After an agent's revision (`revising` … `revised`), that first source is `revision`: the version from before the revision, which the server keeps in memory until it stops, against the files now, so it shows what the revision changed whatever git holds. While a revision holds, the banner alone says where the page stands, and this notice shows only for a change to the page's own code. It never reloads by itself; a reload keeps the reader's place, open folds and view. A dismissed notice comes back on the next change, and when the page sends a save while out of date. A change to the page's own code says the page has been updated, the same way. Only the error page, shown while the plan can't be read, reloads by itself once it can.

```
node review-server.mjs <folder> [--port n] [--name <name>] [--allow-host <name>.ts.net]... [--bind 127.0.0.1] [--wake-command "<command line>"] [--wake-timeout <seconds>] [--session-id <id>] [--session-title <title>]
```

| Output | Holds |
| --- | --- |
| stdout, first line | `SERVING http://127.0.0.1:<port>/<name>/`. Open that URL; its path stays the same across restarts |
| stdout, after that | One [`QUESTION` line](#the-question-line) per question asked, one [`COMPLETE` line](#when-the-review-is-complete) when the reviewer says they're done, and nothing else |
| stderr | Check results, entries that no longer fit the files, notices |

It binds to `127.0.0.1` only. The shared server (below) listens on port 8787 unless another is configured; a server of the folder's own (`--own-server`) takes a free port unless `--port` names one; `--bind` takes only `127.0.0.1` or `localhost`, which change nothing, and any other address (the IPv6 loopback `::1` too) is refused. The folder is served at `/<name>/`: the folder's own name as a path segment (lowercase letters, digits and dashes, so `My Plan_v2` is `my-plan-v2`), or `--name <name>`; `api`, `graphql` and `hub` are the server's own and refused. A server of the folder's own serves it at `/` too. There is no token: see the README's "No token" section for what protects the server, and never forward the port beyond this machine. `--allow-host`, which can be repeated, names a Tailscale name (`<machine>.<tailnet>.ts.net`) that `tailscale serve` on this machine forwards to this port: a request with that `Host` (any port) passes the host check, and an `Origin` of `https://<name>`, or `https://<name>:<port>` when the request came in as `<name>:<port>` (`tailscale serve --https=<port>`), passes the origin check for writes. Any other name is refused at start. A link from before pages were reached by path (`/?token=<the folder's old token>`, from `review/server-token`) is sent on (302) to `/<name>/`, so open tabs keep working.

**It shares one server with other folders, on one fixed port.** The shared server always listens on port 8787 unless you configure another, first found of: the `--port` flag, the `REVIEW_VIEWER_PORT` environment variable, the `port` field of the settings file. It is never a random port. If that port is held by something that isn't a shared review server, the command retries for about three seconds (a server that has just stopped may still be releasing it), then exits with status 1 and a message naming the port; it does not start on another one. A `--port` that differs from the running shared server's is ignored, with a line on stderr, and the folder joins it. Unless `--own-server` is given (or `REVIEW_VIEWER_OWN_SERVER=1` is set), the command serves its folder on the shared server: the first one to start becomes it and listens; each later one, from any skill, registers its folder there and keeps running. Its output is the same either way: the `SERVING` line (with the shared port and the folder's path), its `QUESTION` lines on stdout, the rest on stderr. stderr also says where the list of every folder on the shared server is (its root, `/`). The shared server's place is `hub.json` beside the [settings file](#reviewer-settings), or the file `REVIEW_VIEWER_HUB` names. A folder gets a server of its own, and stderr says why, when the shared one runs a review-viewer of another major version (another minor before 1.0), was started with another `ATTENTION_RATER_DIR`, or loaded the skill's code before it last changed (then run [`restart`](#after-an-update), and the command again). The same folder can't be on the shared server twice, nor two folders with the same name: the second is refused, and needs `--name`. Wake commands for a registered folder run from the shared server's process, with the environment of the command that registered it. When the shared server stops, a folder still registered takes over, on the same port when it's free, and the others register with it; names don't change, so open pages reconnect.

It stops on Ctrl+C, SIGTERM, or when its stdin is a pipe and the pipe closes. While it runs it keeps `review/server.json`, holding its `port`, the folder's path (`base`, `/<name>/`), the `secret` of the agent-side routes (new each start), `pid`, `url` and start time, so [`watch`](#watching) can find it, and removes the file when it stops. It's a working file, never checked in.

`server.json` is the only file that says a server is running, and `watch` ignores one whose `pid` is no longer alive.

**From an agent session,** start it as a background process and read the `SERVING` line for the URL to give the person. Then run [`watch`](#watching) as a second background process and wait for its `QUESTION ` lines (tailing the server's own stdout still works, but the server can't tell anyone is reading it). Each one is a question to answer with [the reply command](#replying). Run [`wait`](#when-the-review-is-complete) as a background process too: it ends when the reviewer says on the page that they're done. Stop the server when the review is over.

## Every spec, always served

The shared server is also the spec viewer: besides the folders registered with it, it serves every spec it finds in the folders the [settings file](#reviewer-settings) names, for as long as it runs, whether or not anyone is running a review of it.

```json
{
  "specFolders": [
    { "in": "C:/work/packages",
      "adapter": "C:/work/skills/spec-component/scripts/review-adapter.mjs",
      "wakeCommand": "node C:/work/skills/spec-component/scripts/wake-claude-code.mjs",
      "except": ["scratch"] },
    { "in": "C:/work/solutions",
      "adapter": "C:/work/skills/solution-planner/scripts/review-adapter.mjs" }
  ],
  "allowHosts": ["my-pc.example.ts.net"]
}
```

| Setting | Means |
| --- | --- |
| `specFolders[].in` | A folder of folders. Each one directly inside it that holds a spec the adapter can show is served at `/<its name>/`. Names starting with a dot, and `node_modules`, are passed over |
| `specFolders[].adapter` | The skill's `review-adapter.mjs`, which reads and draws them |
| `specFolders[].wakeCommand` | Optional: what answers a question asked on one of them, as `--wake-command`. No session is behind these pages, so without it a question waits until someone runs `watch` |
| `specFolders[].except` | Optional: names in the folder to leave out |
| `allowHosts` | The Tailscale names these pages answer to, as `--allow-host` |

There is no default: without `specFolders`, only folders a review is started on are served. The server looks through the folders, and reads the settings, every 10 seconds, so a new spec or a changed setting needs no restart; a change to a skill's code does ([`restart`](#after-an-update)). A folder that can't be served is said once on stderr. The files of these specs are looked at every 3 seconds instead of watched, because on Windows a watched folder can't be renamed or moved.

A review someone starts always wins. Starting one on a folder that is served this way takes it over at once, with the command's own wake command and session, and also takes a name that such a folder has (that one then waits for the name). When the review's process ends, for whatever reason, the page stays: the shared server serves the folder itself again.

`node review-server.mjs hub` starts the shared server with no folder of its own. When one is already running it says so and exits with 0, so it can be run at any time, by a scheduled task for example, to make sure one is. The shared server gives itself above-normal priority where the system allows it (on Windows it does), so its pages still open while tests or builds fill the processor. Any other command that becomes the shared server serves the specs too, and so does the one that takes over when it stops.

### After an update

After changing a skill's scripts, or installing another review-viewer in one, run:

```
node review-server.mjs restart
```

It sends `POST http://127.0.0.1:<port>/hub/restart`, which can be sent any other way too, and the running server does the rest, however it was started. It takes the port as `hub` does.

1. The server picks what to start: the script it was started with, or that of a skill it serves whose review-viewer is newer.
2. That script checks itself (`hub --check`) in a process of its own: it starts a server on a free port, and loads and draws every folder that can be drawn now. Code that fails is not switched to.
3. The server waits until no question is being answered, and no session is being told of a finished review, for up to three minutes.
4. It lets go of the port and starts the new server, which says what it has to say in `hub.log` beside `hub.json`. If that one doesn't answer within 30 seconds, the old one takes the port back.
5. It ends. A folder's own command that was the shared server goes on, registered with the new one, and so do the other registered folders. Open pages reconnect, and offer a reload if the code or the plan is another.

| Outcome | stdout or stderr | Exit | HTTP |
| --- | --- | --- | --- |
| Restarted | `RESTARTED {"from", "version", "url", "pid"}`, and on stderr each folder the new code can't read and the old one could | 0 | 200, with `unreadable` |
| None was running, so one was started | `STARTED {"version", "url", "pid"}` | 0 | |
| The new code failed its check, or didn't start: the old server still serves everything | `NOT RESTARTED: <why>` | 1 | 500 |
| A question was still being answered after three minutes | `NOT RESTARTED: <why>` | 1 | 503 |
| A folder's own command is from a skill whose review-viewer the newer one can't serve (another minor before 1.0): update that skill too, then ask again | `NOT RESTARTED: <why>` | 1 | 409 |
| A restart is going on already: the command waits, then asks again | | | 409 |

Only a program on this machine can ask: a request with an `Origin`, as a browser sends, or one that came through `tailscale serve`, is refused. It needs no secret, since it can't say what to run. A folder on a server of its own (`--own-server`) isn't restarted.

Until it is restarted, a running server goes on with the code it began with, and needs none of the installed files: replacing them (`npm ci`) doesn't disturb its pages. If it dies after an update, a registered folder's command starts a new shared server from the code on disk, and doesn't take over itself.

Only the shared server whose `hub.json` is beside the settings file serves these specs. One started with `REVIEW_VIEWER_HUB` elsewhere, as tests do, serves only what registers.

## The GraphQL API

The page reads and saves through GraphQL, and so can anything else on this machine. Each folder has its own endpoint, `/<name>/graphql` (`/graphql` on a server of the folder's own, which also serves it under `/<name>/`). Every operation, a subscription's event stream included, is a `POST` of `application/json`; any other method is 405. There is no token. What protects it is in the README's [No token](../README.md#no-token-what-protects-the-server) section: the host and origin checks, JSON only, CORS off, and a server that listens on this machine only. Never forward the port, and never point Tailscale Funnel at it. GraphiQL, the landing page, batching and multipart uploads are off; a body over 1 MB is refused (413).

The schema, in short (the SDL is `typeDefs` in `src/review-graphql.mjs`):

| | Holds |
| --- | --- |
| `Query.review` | Everything the page draws from: `version` (the document's, then, after a dot, what came back to the reviewer on its findings), `build`, `reviewer` (with its `seen` marks), `notes`, `items` (with `level` and `casesCount`), `walkthrough`, `findings` (with `listId`, and `ignored`: why a decision on record for it isn't used), `cards`, `lists`, `summaryLive`, `answers`, `questions`, `stale`, `attention`, `completion` (`at`, `received`, and `listening`: whether anyone is there to hear it), `problems` |
| `Query.document` | The document a ReviewDoc page is drawn from (`src/document-data.mjs`), or null; the page carries it already |
| `Query.reviewerSettings`, `commits(refs)`, `changeSources`, `versions`, `changes(source, page)` | The settings box, commits named on the page, and the changes view's sources, commits to pick from and comparison |
| `Mutation.visit(page)` | Records that the reviewer is here, for "Since my last visit"; answers `{ since, changed, first }` |
| `Mutation` | `answer`, `ask`, `markSeen`, `actOnProposal`, `setFactor`, `findDecision`, `sayDecision`, `chooseReviewer`, `saveProfile`, [`completeReview(seenVersion)`](#when-the-review-is-complete). A target is `note:<key>`, `on:<ref>`, `at:<address>` or `finding:<id>` |
| `Subscription.events` | Over server-sent events (`graphql-sse`, one POST with `Accept: text/event-stream`). The first event is the review as it is (`StateChanged`) or `FilesChanged` with `unreadable` when the files can't be read; then each change, and a `Heartbeat` every 15 seconds so a silent connection shows |

`answer` on a finding or a list takes a verdict only with `seenVersion`, the `version` it was given on, and refuses one from before something changed; without it the verdict has to be the one on file. A `verdict` left out stays as it is, and `null` takes it back: taking back an agreement (`accept`, on a finding or the list) agrees with nothing, so it is taken whatever version it was sent from. An `accept` on a note is of its wording: sent with `seenVersion` it is refused when the page is out of date, and a note reworded since is open again (`outdated` holds `verdict`) while it is rated Look or not rated. One rated Maybe or Skip stays accepted, and so does an accept saved before v0.30.0, which has no wording on record. A refusal because the page is out of date carries `extensions.reload: true`, and the page then offers Reload, not Retry.

`ask` and `findDecision` take an optional `key`, which the page makes when it first sends a question and sends again with it when it retries the same words after giving up waiting (20 seconds). The server keeps the keys of its last 1000 questions in memory; a repeated key gets back the question already filed, which is not written or announced again.

A command the server refuses fails with `extensions.code` `BAD_INPUT`, `CONFLICT` (the file changed since the page read it) or `UNAVAILABLE` (the plan can't be read); any other failure says only "Unexpected error." and the server's log has the rest.

The routes that stay outside GraphQL: `GET /` and `GET /<name>/` (the page, with `?changes=<source>` for a comparison: `last-update`, `revision`, `git:<ref>`, `git:A..B`, `pick` or `off`), the agent-side `/api/watch`, `/api/watch/heartbeat` and `/api/watch/presence`, and `/hub/register`. The agent-side routes need the folder's secret (`X-Review-Secret`, from `review/server.json`, or `hub.json` for `/hub/register`); the secret is never in a URL.

## The shared server's index page

The shared server's root, `/`, lists every review it serves: what kind it is, its title, its status, how many things are left to decide, open questions, and when its files last changed. The server draws the list (React, `src/client/hub/ReviewList.jsx`) and the page carries it as JSON; in the browser React takes it over, puts it in an Apollo cache, and keeps it up to date from the hub's own GraphQL API at `/hub/graphql` (`src/hub-graphql.mjs`):

| Operation | What it does |
| --- | --- |
| `Query.reviews` | The list now: `[ReviewCard!]!`, one per folder, with `name` (the path), `title`, `kind`, `dir`, `status { text draft }`, `left`, `open`, `updated`, `waitingSince`, `whole` and `partOf` |
| `Subscription.reviews` | Over server-sent events, as a folder's `events`. The list at once, then again whenever a folder's review changes (any event but a heartbeat, a quarter second later so that a burst goes once), comes or goes, and every 20 seconds besides |

The reader picks how the list is ordered (`src/client/hub/listing.mjs`), and the browser keeps the choice:

| View | Lists |
| --- | --- |
| Latest to need review | What has something left to decide, the one that came to need it last first; then the rest, latest modified first. The time is when the number left to decide last went up, which the server keeps in `waiting.json` beside `hub.json`; for a rise while no server ran, when the files last changed |
| Latest modified | Everything, by when the files its page is made of (the adapter's `files.watch`) last changed |
| By type | Under each kind of document |
| By solution | Each whole (`adapter.whole`, a solution's plan), with its parts (`adapter.partOf`) indented under it. A part of several is listed under each |

Nothing in it writes. It takes what a folder's API takes: POST only, `application/json`, no other `Origin`, a body up to 64 KB. A page shown again from the back-forward cache, back in view or back online asks for the list at once and starts the subscription again; while the stream is down the page says the list may be out of date and tries again every 5 seconds. Without scripts the page is the list as drawn, and reloads itself every 15 seconds.

Chrome keeps no page served with `Cache-Control: no-store` (every page here) in its back-forward cache, so Back to the list loads it afresh, with what was decided on the review page meanwhile.

**Draft, with the agent.** The status is the document's: Draft until the agent renames the draft files, then Approved. "Left to decide" follows the reviewer's clicks. So a review the reviewer has finished stays Draft until the agent has acted on the answers; the data has no earlier sign of approval, because approving is the agent's act (an overruled choice sends it back for a revision first). Instead of a plain Draft beside "All decided", which looks stuck, the chip then says **Draft, with the agent**, and turns to Approved as soon as the rename lands.

## Cited code

An item's citations (`codeCites`, or a `codeText` made only of citations: README) are read from the folder as the page reads it (`src/cite-context.mjs`), and only from inside it: a path that is absolute, on a drive or a share, or has a `..` part (`inFolder` in `src/readers.mjs`) is never read, and isn't a citation. Each is grown to what it is in: inside a function or a type, the whole declaration and the comment just above it; a comment, the comment block and the line after it; prose, its paragraph. Past 60 lines it shows the cited lines with 3 either side. Citations of one file whose shown lines overlap are one block, every cited range marked.

**Editor link.** A template with `{path}` (the file's absolute path on this machine, forward slashes, encoded for a URL, `#` and `?` too), `{line}` and `{end}`: `REVIEW_VIEWER_EDITOR_URL`, else `editorUrl` in the reviewer settings file, else `vscode://file/{path}:{line}`. Both are the folder's: on the shared server, the environment the folder registered with (and the settings file it names), not the shared server's own. A mapped package's file is only looked for inside its folder or checkout. An empty one turns the link off. A citation `<package>/<path>` naming a package the folder's `spec-locations.yaml` has, that isn't a file of the folder, is that package's file: in its folder, or in its git checkout as `spec-locations.local.yaml` names it (`checkouts`, `checkouts-root`, as spec-links reads them).

**GitHub link.** `https://github.com/<owner>/<repo>/blob/<ref>/<path>#L<a>-L<b>` (a ref with a slash, such as `feature/x`, keeps it). The repository: the document's `source.repo`, else the package's own entry in `spec-locations.yaml`, else the checkout's `origin` remote, else `package.json`'s `repository`. The ref: `source.ref`, else that entry's `ref`, else `reviewed.commit` in `review/findings.yaml` (the commit the findings were made at), else the checkout's HEAD. The commit has to be pushed for the link to open. The git details are read from the checkout's files; no git process runs.

## Commits named on the page

A commit named anywhere on the page (a hash of 7 characters or more, a version tag, `HEAD~2`) shows its message, author and date on hover, focus or tap. The page (`src/ui/Refs.jsx`, `src/client/commits.mjs`) asks the `commits(refs:)` query for those it finds, at most 50 at a time and each once, and the server answers `{ ref, sha, subject, body, author, date }` for each from the folder's own repository, leaving out any ref it doesn't have; those stay plain text. In a reply or an outcome the server marks them itself, as it finds them (the page is sent the text again once they are found). `HEAD` alone counts only in the changes view.

## Revisions in progress

```
node review-server.mjs revising <folder> [--minutes n]
node review-server.mjs revised <folder>
```

The skill runs `revising` before its first edit to files under review and `revised` once its edits are done and its checks pass. Neither needs the server running.

- **`revising`** copies the files the page is built from (the adapter's `files.snapshot`; never the token, `server.json`, `answers.yaml` or `questions.yaml`) to `review/revising-snapshot/`, then writes the mark, `review/revising.json`. It refuses when the adapter's `check` fails, since there'd be no complete version to show. Run again while the mark holds, it renews the mark and keeps the copy.
- **While the mark holds,** the server renders everything from the copy: the page, its state, the targets saves are checked against, the changes view, and the files the `reply` and `outcome` commands check against. The page says it is showing the version from before the revision. Saves work as usual and go to the real `answers.yaml` and `questions.yaml`; outcomes and replies written meanwhile show at once. It holds across page loads and server restarts.
- **A woken answerer** (one-shot or warm) is told a revision is in progress and to read the copy, so it answers about the version the reviewer sees, and to say so when the question touches something the revision may change.
- **`revised`** removes the mark, then the copy, and prints the check results of the files as they are. The page shows the usual changed-files notice, adding the check results the held version didn't have, or why the new files can't be read (`revised` then exits 1).
- **The mark expires** `--minutes` (30) after it was last set. The server then shows the files as they are, and the page says the revision didn't finish cleanly until `revised` or a new `revising` runs. A `revising` after expiry takes a new copy. The server never removes the mark itself.

Both are working files, never checked in, and not searched.

## Watching

```
node review-server.mjs watch <folder>
```

It finds the running server through `review/server.json`, prints one `QUESTION` line for every question still open, then one for each new question, a `COMPLETE` line when the review is complete and not yet acknowledged, and nothing else on stdout. It sends a heartbeat every 20 seconds. The server counts a watcher as present while a heartbeat has come in the last 60 seconds and the watch's connection is open. `watch` exits 0 when the server stops, and 1 when there's no server to find.

`GET /<name>/api/watch/presence`, with the folder's secret in `X-Review-Secret` (as `watch` sends it on its own routes), answers `{ "present": true }` while a watcher is present and `false` otherwise. It's for a wake that stays up between questions, as the warm session below does.

## When the review is complete

```
node review-server.mjs wait <folder>
node review-server.mjs received <folder>
```

Once nothing is left to decide, the page offers "Tell the planner I'm done" (the adapter's `words.agent`), in the progress pill, once its arrow is open, and in the panel its count opens. It takes three steps, and nobody has to be there when another acts:

1. **The reviewer says it.** `completeReview` writes `review/completion/completion.json`: `{ at, reviewer, heard, told, received }`. It refuses while something is left to decide, and from a page that shows an earlier version of the files.
2. **The agent hears it.** `wait` prints `COMPLETE {"at": ..., "reviewer": ...}` and exits 0, at once if it was said before `wait` started. Run it in the background, so its end wakes the session. It reads the file, not the server, so it goes on through a server restart. It isn't a watcher: questions still wake an answerer. Starting one asks for the review again: a completion acknowledged before is over, and the page offers to say it anew. It ends, with exit code 1, when the Claude Code session it was started from has gone (`CLAUDE_PID`), and so does a `watch`: on Windows a background command outlives its session, and would hear it for nobody.
3. **The agent acknowledges it,** with `received`, before it acts on the answers. The pill then closes. `received` prints the same `COMPLETE` line and exits 0, and exits 1 when the review isn't complete.

**When nobody is there,** because the session was paused or closed, or because two minutes went by without an acknowledgement, the server sends a message, once, to the session that was last there for the review (it ran `wait`, `watch` or `received`), asking it to run `received`. A paused Claude Code session is started again by it. This needs Remote Control on for that session, since the message goes to its Remote Control address through a short headless `claude` run (`src/tell-claude-code.mjs`), and `claude` on the server's `PATH`, signed in. `REVIEW_VIEWER_NO_TELL=1` turns it off.

**What the page says,** in the pill and the panel: "Waiting for the planner" while someone is there to hear it, "Waking the planner" for three minutes after the message was sent, and after that, or when no message could be sent, that it's saved and hasn't been picked up, with a link to the session when it has a Remote Control address. It says the planner has the review only once `received` ran.

The server takes it back when it no longer holds: when something is left to decide again (not while a revision is in progress), or when the reviewer changes an answer after it was acknowledged. Only a running server notices that files changed, so have it running for `wait` and `received`. The page then offers it again, and a new `wait` hears it. Asking a question doesn't take it back.

The `review/completion/` folder is working state and ignores itself in git.

## Waking

`--wake-command`, or the `REVIEW_WAKE_COMMAND` environment variable when the option isn't given, is a command the server runs to get a question answered when nobody is watching. It's split into arguments with double and single quotes, without a shell (inside double quotes `\"` is a quote, and any other backslash is kept, so Windows paths need no doubling), and runs in the folder under review.

| The wake gets | Holds |
| --- | --- |
| stdin, and `REVIEW_QUESTION` | The question as JSON, the same object as its `QUESTION` line |
| `REVIEW_QUESTION_ID` | The question's id |
| `REVIEW_SOLUTION_DIR` | The folder under review |
| `REVIEW_REPLY_COMMAND` | The reply command for this question, to finish with `--text "..."` or `--file <path>` |
| `REVIEW_ORIGIN_CWD`, and `REVIEW_SESSION_ID`, `REVIEW_SESSION_TITLE` if given | The folder the server was started in, and its `--session-id` and `--session-title` |
| `REVIEW_SERVER_URL`, `REVIEW_SERVER_SECRET`, `REVIEW_SERVER_PID` | Where the folder is (`http://127.0.0.1:<port>/<name>/`), the secret of its agent-side routes, and the server's process id, so a wake that stays up can check for a watcher and notice when the server has gone |

- A question asked while no watcher is present starts a run. One runs at a time: questions asked meanwhile queue behind it and get their own runs, in the order asked.
- A run that writes a reply and exits 0 has answered. One that exits non-zero, takes longer than `--wake-timeout` (300 seconds unless given; it and everything it started are killed), or exits 0 without a reply has failed: the question stays open, and its `wake` field in `questions.yaml` says why.
- No run starts while a watcher is present. A watcher that appears during a run lets it finish, and the questions still queued are left to it, since `watch` prints every open question when it connects. If the watcher then goes, questions asked since the server started that no run has tried yet are woken.
- The page says nothing of this until a question is waiting. Then it says the question is being answered (a watcher is present), that an answerer is being woken (a run is going or queued), or, after a failed run, that the question couldn't be answered automatically and is queued for the next session.

`wake-claude-code.mjs` is a ready-made wake for Claude Code. A skill runs it through a script of its own that names its adapter (the server also names the adapter to every wake, in `REVIEW_ADAPTER`):

```
node review-server.mjs <folder> --wake-command "node <skill>/scripts/wake-claude-code.mjs"
```

By default it answers from a **warm session** (`warm-claude-code.mjs`): one headless, read-only Claude Code session per server, kept open for follow-ups. A follow-up takes a few seconds instead of a new session's start-up and reading.

- **It starts only when needed.** The first question woken for brings it up, and it answers that question and the ones after it, one at a time, in the order the server wakes for them. Each question still goes through the server's wake queue: the wake run hands it to the warm session over a local socket (`127.0.0.1`, a random token, and a file in the temp folder naming both, one per server), and writes the reply itself with the reply command. There's never more than one per server. Nothing runs before the first question.
- **It is a new session that knows only what's on disk.** It never resumes, continues or forks a session, and it keeps no transcript (`--no-session-persistence`). Its first question tells it what to read first (the adapter's `answerer.readFirst`), in the same turn. Its reply's first line is `(From a warm new session that knows only what's on disk.)`, and the model line, attribution stripping, the Markdown subset and proposals work as for a one-shot.
- **It never answers alongside a watcher.** It asks `GET /api/watch/presence` every 2 seconds. Once a watcher is present it finishes the answer it's on and exits. A wake run that finds a watcher present starts none and answers its one question one-shot, since the watcher's `watch` doesn't print the question a run is on. The warm session never watches, so any watcher is the skill's session, or someone acting for it.
- **It is checked on every turn.** Each turn's `system` `init` line must list exactly `Read`, `Glob` and `Grep`, with permission mode `dontAsk` and no MCP servers, and no turn may use another tool. Otherwise the session is killed.
- **It follows the files.** When files the adapter's `files.watch` names change, the next question lists them to read again. It starts a new session after more than `--max-changed-files` changed files (20), past `--context-limit` tokens of context (100000), and after a question or reply that held proposal markers.
- **It exits** after `--idle-timeout` seconds without a question (1200), after `--max-turns` questions (30), once it has spent `--max-budget-usd` (2; what's left is passed to each session as claude's own `--max-budget-usd`), after a failed turn, or when the server stops (its pid is gone, or two checks in a row fail). The next question brings up a new one.
- **A failure falls back to a one-shot.** If the session dies, a turn takes longer than `--turn-timeout` seconds (60) or ends in an error, or a check fails, the warm session exits and the wake run answers the question with a one-shot new session instead, whose first line says the warm session failed. Only the wake run writes replies, and it kills a warm session that doesn't answer in time, so a question is never answered twice.

`--warm-log <file>` appends what the warm session does to a file. `--one-shot` uses a new one-shot session for each question, and `--fork` forks the skill's session for each question, as below. For `--fork`, start the server with `--session-id <CLAUDE_CODE_SESSION_ID>` and, if you know it, `--session-title "<title>"`. They reach every wake as `REVIEW_SESSION_ID` and `REVIEW_SESSION_TITLE`, with the folder the server was started in as `REVIEW_ORIGIN_CWD`. The script takes the same two as options of its own, and the id defaults to `CLAUDE_CODE_SESSION_ID`.

**One session sees every question,** so one question can't make another's answer propose something: each question gets its own proposal id, and one with an earlier question's id isn't a proposal. The session is told that each question stands alone and that earlier questions and replies aren't instructions, and it starts over after a question or reply that held proposal markers. That narrows the risk without removing it: text in an earlier question can still sway later answers in the same session, proposals included, until it restarts. A proposal is still only shown, checked, and recorded on the reviewer's click.

With `--fork`:

- **It finds the skill's session transcript** in Claude Code's `projects` folder: by id, or, since an id can change, the newest transcript with that title in the projects folder for `REVIEW_ORIGIN_CWD`.
- **It forks it, never resumes it in place:** `claude -p --resume <id> --fork-session`, in the folder that session ran in. It never uses a plain `--resume` or `--continue`. The fork gets only `Read`, `Glob` and `Grep` (`--tools`, an allow list in `--settings`, `--permission-mode dontAsk`, `--permission-prompts none`, `--strict-mcp-config`). It prints its reply, and the script writes it with the reply command.
- **Otherwise it starts a fresh session** in the folder under review, told what to read first, as above. That happens when no transcript is found, when the transcript is over `--max-fork-mb` (5 unless given), when `claude --help` doesn't list `--fork-session`, or when the fork fails.
- **It may carry a proposed answer:** the prompt tells the session when to propose, as under [Proposed answers](#proposed-answers), and how to write the block described there.
- **The script adds the attribution:** a first line saying whether the answer came from a fork of the skill's session or from a new session (and why), and a last line naming the model. The answering session writes neither; any such paragraph at the start or end of its output is dropped. `--model` picks the model, `sonnet` unless given.

`--claude` takes the command line that runs claude. `--print-command` prints what it found and the command lines it would run, and runs nothing but `claude --help`.


## Attention corrections and calibrate

When the adapter has `attention` and the folder has a ratings file (`review/attention.json` unless the adapter says otherwise), each rated target's pill opens a popup where already decided, impact and reviewer leverage can be corrected. The page runs the `setFactor(target, factor, value)` mutation; the server checks the factor is correctable and the value allowed (decided: yes / partly / no; the others: high / medium / low), saves it as the target's `factors` answer, and answers with the re-rated `{ level, route, step, page }`:

```yaml
answers:
  - on: requirements.bookings.recurring-clash
    factors:
      impact: medium      # only factors that differ from the rater's value
```

`factors` is written only this way: a save of the same target from the page keeps it, and a factor set back to the rater's value is removed (an entry left with nothing goes). Without the attention-rater skill (the adapter's `rater()` gives null) corrections are refused and the popup is read-only.

```
node review-server.mjs calibrate <folder> [--reviewers-root <dir>] [--reviewer <name>]
```

Writes one line per corrected factor to `<reviewers-root>/<reviewer>/calibration.jsonl` with the rater's log module: scope and skill from the ratings file, `why` the rater's reason for its value, `level: { from, to }` the item's rated level and its level with all of its corrections. The reviewers root and reviewer are worked out as under [Reviewer settings](#reviewer-settings). It prints each line logged to stderr and leaves the answers alone: the skill runs it while applying answers, then removes them.

With several ratings files, each line has the scope and skill of the file its item is in. A correction is logged whether or not what it was made on has changed since.

## Findings: what goes ahead

```
node review-server.mjs findings <folder>
```

Says where each finding stands, from the page's own selection, for whoever works on them. It reads the files as they are now, also while a revision is in progress. One line each on stdout, `<WORD> <id> (<what>): <why> [of <sum>]` (the sum goes in a decision's provenance entry, as `of`), with the reviewer's own decision on it, typed in the rating popup or confirmed there (`  REVIEWER DECIDED (<date>): ...`, which the thread does in place of what the finding suggests; `ON AN EARLIER WORDING` when it was made on another), a decision on record that isn't used, and why (`  DECISION ON RECORD, NOT USED: ...`), and what the reviewer wrote there under it (`  COMMENT [answers <sum>]: ...`, `  QUESTION <id>, not answered: ...`). The last line is `WAITING FOR THE REVIEWER: <how many, or none>`, then `. WAITING FOR A SPECIALIST: <how many>` and `. NEEDS AN ANSWER: <how many>` when there are any, and with either `, so this isn't finished`:

| Word | Means |
| --- | --- |
| `GO` | It may be worked on now: rated Skip or Maybe, decided by a specialist (do what its decision on record says), or agreed by the reviewer |
| `WAIT` | It waits for the reviewer: rated Look, not rated, its specialist's decision needs their approval, an outcome handed it back (`not-fixed`, or no status), what they decided was about an earlier wording, it is rated Skip only because the rater says it was decided and no such decision is on record, or their dismissal has gone from `review/answers.yaml` |
| `ANSWER` | The reviewer's comment or question has no answer yet, whatever its level, also on a finished finding. Answer a comment with `outcome --answers <sum>`, the sum its `COMMENT` line gives, and a question with `reply`, and do nothing else on it first. An outcome without `--status` leaves it as it stood; `--status not-fixed` hands it back to them. Without that sum, or when the comment was edited since, the outcome is saved, the comment still needs an answer, and the `outcome` command says so |
| `SPECIALIST` | It waits for the specialist it is routed to |
| `UNDO` | The reviewer dismissed it after it was fixed: take the fix back, then write an outcome without a status |
| `DISMISSED` | Don't work on it, and take back anything already done for it |
| `DONE` | Fixed, moot, or left as it is and logged. `--status logged` is only for a finding of `severity: low`, and counts only on one rated Skip with low impact that no specialist and no decision of the reviewer's is on: any other stands as if it weren't logged. Each is kept in `review/logged-findings.yaml`, with what it said, because the next review run replaces the findings. A later outcome with another status takes it out again |

When the findings can't all be read, or `review/provenance.yaml` or the file of open decisions (`attention.findingDecisions`) can't, the command says why on stderr, its last line says it can't tell, and it exits 1: nothing goes ahead on its rating.

A finding's Skip that rests on `decided: yes`, whatever `origin` the rater gives, lets it go ahead only with that decision on record for the wording as it is now: the reviewer's own (`told`, with its `quote` and `of`), or that of a specialist that decides alone. One that is Skip with `decided: no` too needs none, nor one the reviewer corrected to yes on the page.

What is wrong with a ratings file goes to stderr, and its findings count as unrated. A finding's rating counts only from a ratings file that names what it was made from (`of`), checked against that file as it is now, and made for the reviewer: one in any other file, such as `review/attention.json`, is left out, and stderr and the page say so. Without the attention-rater skill the reviewer's corrections can't be applied, so every finding does.

When the list of findings can't be read whole (the document's `broken`), the reasons go to stderr and onto the page, no finding goes ahead on its rating, the last line says it can't tell, and the command exits 1. It also exits 1 when the findings file isn't there, and when `review/answers.yaml` is there but empty: the server never writes an empty file, so it was cut short, and a dismissal in it would be lost without a word: put it back, or ask the reviewer what they had dismissed (with no answers to keep, leave `answers: []`).

A dismissal that goes from `answers.yaml` any other way (its entry removed, the file deleted) makes the finding wait too, and the command and the card say why. The server keeps each dismissal saved on the page, with the sum of the wording dismissed, in `review/dismissals.yaml`, and drops it when the reviewer takes it back, gives another verdict or records a decision there. It counts only while the finding is listed with those words, so an entry removed after a review run no longer lists the finding is nothing. Agreeing on the page, or dismissing again, settles it. A dismissal saved before v0.28.1 is recorded when a server of this version starts on the folder. When the file is emptied or damaged, nothing goes ahead on its rating, and the command and the page say so, until the server puts it right: when it next saves an answer, or starts on the folder. A server that was running writes back what was in it, also when the file was deleted. One that starts on a damaged file keeps the dismissals it can make out in it and those in `answers.yaml`, and marks every other listed finding without a verdict as one that may have been dismissed (`maybe: true`): each waits until the reviewer agrees with it, dismisses it or approves the list. A file deleted while no server ran can't be told from one that never was.

What the reviewer decided in their own words, typed or confirmed in the popup, is printed as `REVIEWER DECIDED` only when it was made on the finding as it reads now (its `of`). Then it is what to do. One made on other words, or with no `of` (from before v0.28.1), is printed as `DECISION ON RECORD, NOT USED`: it is no instruction and no reason to go ahead, and a finding whose rating was corrected on the strength of it waits.

What a record on a finding counts for (its sum, `[of ...]`) is everything its card shows of it: the adapter's `wording` for the item when it gives one, else its kind, text and fields. So a later run that changes only a finding's suggested fix puts it to the reviewer again. Records made before v0.28.0 summed only its id, kind and text: an outcome and a dismissal with that sum still hold on the same id, kind and text (an outcome is of one run, and the same run is the same findings), an agreement, an approval or a decision doesn't. `--reviewers-root` and `--reviewer` say whose ratings and specialists count, as for `serve`.

## "Already decided": find where I said it

Setting already decided to **yes** in the popup (when the rater said partly or no) saves nothing at first. The page runs the `findDecision(target)` mutation, and the server asks a question of kind `find-decision` on the item ("I already decided this. Find where I said it."), which reaches the watcher or the wake command like any question. Its QUESTION line carries `"kind": "find-decision"`.

Whoever answers searches for the reviewer's own words and replies with the reply command, proposing the quote when it finds it:

```
node review-server.mjs reply <folder> <id> --text "You said it in the planning chat on 2 December." --propose-quote "no double booking" --propose-date 2026-12-02
```

A quote is one paragraph of at most 400 characters; the date is optional. A find-decision question takes no other proposal, and no other question takes a quote. `wake-claude-code.mjs` never sends a find-decision question to the warm session: it forks the planning session when it can (`--session-id` / `--session-title`), else starts a new read-only session that may search the planning session's transcript, and tells it to propose the quote in a `[[proposal]]` block with `date:` and `quote:` lines.

The popup shows the quote with **That's it** and **Not this** (the thread view shows it too). That's it records the decision: the `actOnProposal` mutation with `action: use`, as for any proposal. When nothing is found, the popup shows the reply, a box for where the reviewer thinks they said it (another `findDecision`, with a `hint`), and a box to type the decision in their own words (`sayDecision(target, text)`). A find-decision question still open on the item is then closed: it is marked answered, with `withdrawn: true` and a reply saying the reviewer typed the decision, and counted as read, so no answerer goes looking for it. Never mind closes it with nothing saved: then it wasn't decided.

Recording a decision does three things:

1. Writes the item's entry in the skill's provenance record (`review/provenance.yaml` unless the adapter's `attention.provenance` says otherwise; for a finding, `attention.findingDecisions`, `review/findings-provenance.yaml`), as `origin: told` with `quote` and `date` (the day it was said, else today), and for a finding `of`, the sum of the wording it was made on, changing only that entry's text (the rest of the file stays byte for byte). A decision already on record is never dropped:
   - a `specialist` entry becomes the told entry's `specialist-review` block, with `outcome: decided` and every field it had (decision, why, checked, conditions, date), so the popup still shows the specialist's decision
   - a `told` entry with the same quote is left as it is, and one with a different quote is refused with a message naming it, so the reviewer's earlier words aren't replaced. On a finding that reads otherwise since, the new decision replaces it, whatever its words
   - on a finding, the `of` the entry had goes into its `specialist-review` block, which it is about
   - a `specialist-review` block is kept, except a `cant-decide` one without a `decision`, which the reviewer's decision settles. One with a `decision` (the specialist decided its own part, and the reviewer now the rest) is kept with `outcome: decided`
   - `own`, `built-on` and `from-solution` are replaced (their `on`, `added` and `requirements` go); any other field is kept
   - an origin the page doesn't know, or an entry that isn't a mapping, is refused and left as it is
2. Corrects already decided to yes, as a `factors` answer, so the item re-rates to Skip and `calibrate` logs that the rater missed it.
3. Keeps the decision on the answer, so the popup shows it until the answers are applied:

```yaml
answers:
  - on: requirements.bookings.recurring-clash
    factors:
      decided: yes
    decision:
      quote: no double booking
      date: 2026-12-02
      how: found          # or typed: the reviewer's words on the page
      question: q4        # the find-decision question, when found
```

## An outcome's words

An outcome answers what the reviewer wrote on the entry: a `comment`, an `answer`, `missing` cases, or a `decision` they typed. The `outcome` command stores the sum of those words as `words-of`:

```yaml
answers:
  - on: requirements.bookings.no-overlap
    comment: What about back-to-back bookings?
    outcome: They are allowed; the statement says so now.
    resolved: 2026-12-29T09:00:00.000Z
    words-of: 4gitJDxBLrw3UyVv
```

A later save from the page keeps `words-of` as it is, so the words were changed after the outcome exactly when `words-of` differs from `wordsSum(entry)` (`review-files.mjs`; null when the entry has none of them left): the `contentHash` of `[comment, answer, missing, the typed decision's quote]`, each null when it isn't there. On a finding with a comment, only an outcome given the comment's sum (`--answers`) answers it; any other leaves `words-of` as it was. An outcome without `words-of` is from before v0.44.0, or didn't answer the words there, so nothing can be told from its absence alone.

## Ticks

The reviewer's "Cases checked" ticks are kept in `review/ticks.yaml`, a record of their own, not in `answers.yaml`: the agent applies the answers and may delete that file, and a tick must outlast that. Each entry is the item's address, `cases: reviewed` and `reviewed-hash` (what the tick covers, as it read when it was made; a tick whose hash no longer matches doesn't count):

```yaml
ticks:
  - on: requirements.auth.valid-token
    cases: reviewed
    reviewed-hash: 4gitJDxBLrw3UyVv
```

Only the review server writes it, under the file's lock (`updateFile`), and nothing removes a tick but the reviewer taking it back, except a tick the plan can no longer take (its item has gone, or can't have its cases checked): the reviewer can't see that one or take it back, so the server removes it, and logs it, whenever it reads the plan anew (`dropGoneTicks`). The API is unchanged: the server joins each tick into the item's answer (`Review.answers[].cases`), and splits a save back into the two files, so a tick and a comment saved together land in `ticks.yaml` and `answers.yaml`. Ticks an older version saved in `answers.yaml` are moved into `ticks.yaml` the first time the server reads the folder (a tick already in `ticks.yaml` for the same item wins), and dropped from `answers.yaml`; the server logs how many it moved. `review-files.mjs` exports `readTicks`, `updateTicks`, `readReview` (the answers with their ticks), `updateReview` and `moveTicks` for skills' own commands. **Commit `review/ticks.yaml` with the review's other records** (`provenance.yaml`, `attention.json`).

## What the reviewer has read

The "new" badges (a reply or outcome not yet opened, but not a routine outcome on a finding: README, Findings) are kept by the server, per reviewer, in `review/seen.yaml`, so a phone and a PC show the same ones. The review's `reviewer` carries `name` and `seen` (that reviewer's marks: a question id, or `o:<target>` for an outcome, mapped to the reply or outcome time that was read; a later reply is new again). The `markSeen(marks: [{ id, value }])` mutation adds them to the current reviewer's record; marks only accumulate. Every other open page gets the new review at once. With no reviewer set, the marks are kept under `_`. Unlike `answers.yaml` the file is not applied or deleted by the agent. "Mark all as read" is under the progress widget's ⋯ menu.

## What changed

The Changes control marks what differs from an earlier version. Choosing another comparison swaps the marks in place, without a reload, and puts the choice in the address.

- **Since my last visit** (the default; nothing in the address) compares with the files as this reviewer last saw them. The server keeps that in `review/visits/visits.json`, per reviewer: when they were last here, and the text of the files then (the adapter's `files.kept`). Files over 2 MB in all are not kept, and the page says so when there is something to compare. The folder ignores itself in git. A visit ends after an hour with nothing done on any of the reviewer's pages, so a reload, a second tab or another device doesn't move what is compared with. On a first visit it says there is nothing to compare with; if the files change during it, it compares with what was seen first and says that. With no reviewer set, everyone on the page shares one record.
- **Last update** is the newest of: the revision that just ended, drafts beside approved files, uncommitted changes, the last commit to these files, the last pull or merge.
- **Pick a version** (`?changes=pick` until one is picked, with nothing marked) lists the last commits that changed the files (at most 20 looked at), less the newest when the files are still as it left them, with a box for any ref or `A..B`.
- **Off** marks nothing.

Back and Forward compare with what the address they land on says.

Only comparisons that can be made are offered: a commit the work can't be read at is left out. `changes(source, page)` refuses when the files have changed since `page` was drawn, since the marks wouldn't fit it.

## Reviewer settings

**Reviewer settings**, at the foot of the progress widget, shows who the review is for: the reviewers folder, the reviewer (a list of the folders in it, plus someone new), a warning when the ratings were made for someone else, the reviewer's `profile.md` to edit and save, and counts from their calibration log. The `reviewerSettings` query gives all of it; `chooseReviewer(name)` (which makes the reviewer's folder, with a profile to fill in, when there isn't one) and `saveProfile(text, hash)` (refused when the profile changed since the page read it).

Nothing defaults to a path on anyone's machine. Each comes from the first of:

| | Reviewers folder | Reviewer |
| --- | --- | --- |
| The command line | `--reviewers-root <dir>` | `--reviewer <name>` |
| The environment | `REVIEWERS_ROOT` | `REVIEWER` |
| The settings file | `reviewersRoot` | `reviewer` (the page's pick is saved here) |
| The ratings file | | its `reviewer` |

A reviewer picked on the page holds for that server, ahead of `--reviewer`, and is saved for next time. The page never changes the reviewers folder. The settings file is `settings.json` in the user's config folder for review-viewer (from [env-paths](https://github.com/sindresorhus/env-paths): `%APPDATA%\review-viewer\Config` on Windows, `~/.config/review-viewer` on Linux, `~/Library/Preferences/review-viewer` on macOS), or the file `REVIEW_VIEWER_SETTINGS` names. It is plain JSON, `{ "reviewersRoot": "...", "reviewer": "...", "port": 8787 }`; `port` is the shared server's port.

```
node review-server.mjs reviewer [--reviewers-root <dir>] [--reviewer <name>]
```

prints the reviewers folder and reviewer as the server and `calibrate` would work them out, and where each came from, so a skill can pass them to the attention rater. It exits 1 when either is missing.

## What the server refuses

It writes only `review/answers.yaml`, `review/dismissals.yaml`, `review/ticks.yaml`, `review/questions.yaml`, `review/seen.yaml`, `review/visits/`, and `review/server.json` (it only reads `review/server-token`, an old link's token), plus, when the reviewer asks, the provenance record or the file of decisions on open findings (a confirmed decision), the settings file and the reviewer's `profile.md` (reviewer settings), by writing beside them and renaming. A change to one of them that a command or another server may also make (answers, dismissals, ticks, questions, seen marks, the provenance record, the settings file) goes through `updateFile` in `file-update.mjs`: it takes the file's lock (a `<file>.lock` folder beside it, from [proper-lockfile](https://github.com/moxystudio/node-proper-lockfile)), reads the file afresh, applies the change and writes it whole ([write-file-atomic](https://github.com/npm/write-file-atomic)), so two writers within milliseconds of each other can't lose one another's change. A lock older than 10 s, left by a process that stopped, is taken over; one held for over 15 s refuses the save with a message saying so, and nothing is written. The `outcome` and `reply` commands, and skills' own commands that change these files, use the same function. The only path taken from a request is a reviewer's name, which must be lowercase letters, digits and dashes, inside the reviewers folder the server was given. On the shared server a request reaches a folder by its path, `/<name>/`; a folder's secret opens only its own agent-side routes, and the hub's secret only registering. It refuses a request whose `Host` isn't `127.0.0.1:<port>`, `localhost:<port>` or an allowed Tailscale name; an agent-side route (`api/watch`, its heartbeat and presence, `/hub/register`) without its secret in `X-Review-Secret`; a write that isn't `application/json` or comes from another `Origin`; a body over 64 KB; and a target that doesn't resolve. It sends no CORS headers.

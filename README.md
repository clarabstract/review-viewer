# review-viewer

> **Status:** unreviewed. Written by an AI coding agent (see [AI-DECLARATION.md](AI-DECLARATION.md)); its author has not read the code. It was split out of [solution-planner](https://github.com/clarabstract/solution-planner)'s review page and is, for now, used by that skill alone.

A local review server for a folder of files someone needs to review: it serves the folder's review page, keeps the reviewer's answers and questions in `review/answers.yaml` and `review/questions.yaml`, pushes replies and outcomes to the open page, holds the last complete version while the files are being revised, and wakes an agent to answer a question when nobody is watching.

It knows nothing about what it reviews. A skill hands it an **adapter** that reads, draws and compares the folder, and says what on the page can be answered and how.

## Use

Needs Node `^22.18.0 || ^24.0.0 || >=26.0.0`. The page talks to the server only through GraphQL, at `/<name>/graphql` for each folder; the schema and its subscription are described in [docs/server.md](docs/server.md#the-graphql-api).

A skill depends on the package at a tag and runs it through a small script of its own:

```js
// review-server.mjs in the skill
import { runCli } from 'review-viewer/review-server.mjs';
import adapter from './review-adapter.mjs';

runCli(process.argv, { adapter }).then((code) => { if (code !== null) process.exitCode = code; });
```

```
node review-server.mjs <folder> [--port n] [--name <name>] [--allow-host <name>.ts.net]... [--wake-command "<command line>"] [--own-server]
node review-server.mjs watch <folder>
node review-server.mjs reply <folder> <id> (--text "..." | --file <path>)
node review-server.mjs outcome <folder> (--note <key> | --on <reference> | --at <address> | --finding <id>) (--text "..." | --file <path>) [--status fixed|moot|not-fixed]
node review-server.mjs revising <folder> [--minutes n]
node review-server.mjs revised <folder>
node review-server.mjs calibrate <folder> [--reviewers-root <dir>] [--reviewer <name>]
node review-server.mjs findings <folder>
node review-server.mjs reviewer [--reviewers-root <dir>] [--reviewer <name>]
```

An outcome on a finding takes `--status`: `fixed` or `moot` finish it (nothing left to decide), `not-fixed` leaves it to the reviewer, and so does an outcome with no status. The page never reads the outcome's text to decide this.

`runCli` takes extra subcommands as `commands: { name: { usage, valueFlags, boolFlags, run({ rest, flags, usage }) } }`. The functions behind the commands (`startServer`, `reply`, `outcome`, `calibrate`, `markRevising`, `markRevised`) are exported too and take `{ adapter }`.

**One server for many folders.** The shared server listens on port 8787 unless the `--port` flag, `REVIEW_VIEWER_PORT` or the `port` field of the settings file (checked in that order) says another; it never picks a random port, and exits with an error naming the port when something else holds it. The first `review-server.mjs <folder>` to start becomes the shared server; each later one, from any skill, registers its folder with it and keeps running for as long as the folder should be served. Each folder is served at `/<name>/`, its folder's name made into a path segment (lowercase letters, digits and dashes; `--name` gives another), and keeps its own `review/server.json`, questions and wake command, so the page, `watch` and `reply` work as they do on a server of the folder's own; the shared server's root, `/`, lists every folder with a link. Two folders with the same name are refused (the second one's command fails and says to use `--name`). Where it is is kept in `hub.json` beside the reviewer settings (`REVIEW_VIEWER_HUB` names another file). A folder gets a server of its own instead when the shared one runs another review-viewer version (another major, or another minor before 1.0), was started with another `ATTENTION_RATER_DIR`, or loaded the skill's code before it changed; `--own-server` (or `REVIEW_VIEWER_OWN_SERVER=1`) asks for one outright, on a free port unless `--port` names one. When the shared server stops, a registered folder takes over on the same port, and open pages reconnect. A browser holds only about six plain-http connections to one address, and each open review page keeps one, so past five pages open at once on `127.0.0.1` the rest wait; `tailscale serve` (HTTPS, `--allow-host`) doesn't have that limit. A test suite that starts servers from the command line runs with `node --import review-viewer/isolate-hub.mjs --test`, so its servers never join a real shared server or take its port (it sets `REVIEW_VIEWER_PORT` to a free port).

### No token: what protects the server

The page and its GraphQL API take no token, so the URL is readable (`http://127.0.0.1:<port>/<name>/`) and can be shared between your own devices. Anything that can reach the port can read and change the review, so the server is built to be reachable only from this machine and through Tailscale:

- It listens on `127.0.0.1` only, and refuses to start with any other address (`--bind`), or with an `--allow-host` that isn't a Tailscale name (`*.ts.net`), saying why.
- Host allow-list: a request whose `Host` isn't `127.0.0.1:<port>`, `localhost:<port>` or an allowed Tailscale name is refused (421), so a web page can't reach it through DNS rebinding.
- Writes are POST only, as `application/json`, so a browser on another site has to send a preflight first; CORS is off, so the preflight fails. GraphQL takes mutations only over POST.
- Origin allow-list on writes: a POST with an `Origin` other than this server's own (or `https://<allowed name>`, with the port the request came in on when it has one) is refused.
- GET routes change nothing.
- The agent-side routes (`/hub/register`, `/<name>/api/watch`, its heartbeat and presence) need a secret that only the server's files hold (`hub.json`, `review/server.json`) and the wake command's environment (`REVIEW_SERVER_SECRET`).

**Never expose the port beyond this machine.** Don't forward it with `netsh interface portproxy`, a router, SSH or any other forwarder, and don't point Tailscale Funnel at it: Funnel makes a `*.ts.net` name public. The server can't see such a forwarder from its socket, so nothing would stop the rest of the network, or the internet, from changing the review. To open it from your phone, use `tailscale serve` on this machine (which reaches only your tailnet) and start the server with `--allow-host <machine>.<tailnet>.ts.net`. That name then has full access to the review, as nothing checks who is asking: every device on the tailnet can read and change it, and so can anything else served on the same name and port (another app added with `tailscale serve --set-path`, say), which counts as the same origin.

How the server behaves (its output, revisions, watching, waking, what it refuses) is in [docs/server.md](docs/server.md). `wake-claude-code.mjs` is a ready-made wake for Claude Code; a skill runs it the same way, through a script that calls its `main(args, { adapter })`.

## The adapter

A default-export object. The solution planner's ([`scripts/review-adapter.mjs`](https://github.com/clarabstract/solution-planner/blob/main/scripts/review-adapter.mjs)) is the worked example.

| Field | What it is |
| --- | --- |
| `name` | The skill's name |
| `url` | `import.meta.url` of the adapter module, so a process the server starts (an answerer) can load it too |
| `cli` | Path of the skill's own `review-server.mjs`, which reply and outcome commands are run with |
| `folderLabel` | What usage text calls the folder (`folder` unless given) |
| `check(dir)` | Why `dir` can't be reviewed at all, or null |
| `files` | `{ watch, state(rel), snapshot(reader), kept?(reader), drafts(reader) }`: globs of the files whose change offers a reload; which files a past state (a git commit) is read from; the files a render reads now, copied while a revision is in progress; drafts beside approved files, by name. `kept`: `{ rel: text }`, what is kept of those files to compare a later visit with (the files a page and its comparison read, and only the part they read); without it, everything in `snapshot` |
| `load(dir, reader?)` | `{ model, lines }`: the folder read (from `reader` when given, see `readers.mjs`) and its check results |
| `isLoadError(e)` | Whether an error is the folder's own problem, shown by its message alone |
| `render(model, { bodyEnd, bundle })` | The page's HTML, which has to be drawn by `renderDoc` from a ReviewDoc (below): both options go on to it. A page with no document in it is refused with an error. `docAdapter` fills this in |
| `title(model)` | The page's name |
| `targets(model)` | `{ notes, items, walkthrough, findings?, resolve(ref) }`: everything on the page that can be answered (below) |
| `linkOf(model)` | Optional: `(name, { code }) => { dom, label, code? } \| null`, what `{name}` (and `` `name` ``, asked with `code` true) in a reply or an outcome links to: an element id on the page and the link's words, in code unless `code` is false. A name that is nothing stays as it was typed. Without it, what they link to in the document (`item.refs`, below) |
| `compare(dir, source, reader)`, `changesTags(cfg)` | The "what changed" view for a comparison source, and what goes in the page for it |
| `clientFiles`, `codeFiles` | Extra files read for every page (a name and a file; the browser bundle is read the same way) and modules read once by its renderer, so both count toward the page's build id |
| `answerer` | `{ readFirst(dir), readable(dir), held(copy), unfinished }`: what a woken session reads first, the folders it may read, and what it is told while a revision is in progress or didn't finish |
| `attention` | Optional `{ file?, provenance?, targetOf?(ref), rater?() }`: attention ratings (below). `file` is the ratings file in the folder (`review/attention.json` unless given), or a list of them, read as one: a path, or `{ file, of }` for ratings that count only while the file `of` reads as it did when they were made (the ratings file's `of`, the SHA-256 of that text with `\n` line ends); `provenance` the skill's provenance record, where a decision the reviewer confirms is written (`review/provenance.yaml` unless given); `targetOf(ref)` turns a rated item's reference into its target id (`'on:' + ref` unless given), or a list of ids for an item drawn in more than one place, which all show the same rating and keep their corrections on the first; `rater()` resolves to the attention-rater skill's `{ rate, log }` (its `rule.mjs` `rate` and its `calibration-log.mjs` module), or null |
| `words` | Optional `{ agent, work }`: what the page calls the agent that answers and the thing under review (`planner` and `plan` unless given) |

A **target** has `accepts` (some of `verdict`, `answer`, `comment`, `cases`, `missing`), `what` (how messages name it, such as "a requirement"), `info` (what a question about it carries), and, where it has them, `wording` (what a proposal on it was made against) and `reviewed` (what a "cases reviewed" tick records). Notes are found by key, findings by id, walkthrough parts by address, and items through `resolve`.

A **finding** is a reviewer's claim that something is wrong (spec-reviewer's, in [its findings format](https://github.com/clarabstract/spec-reviewer/blob/main/docs/findings-format.md)), addressed as `finding: <id>`. It is agreed unless dismissed: its Dismiss button records `verdict: overrule`, and **Approve list** on the section that lists the findings (a walkthrough part whose `accepts` has `verdict`) records `verdict: accept` there, agreeing with every finding in it not dismissed.

With a rating, a finding can go ahead without the reviewer (`aheadBy` in `src/select-review.mjs`): one rated Skip, or one a specialist decided, as long as they haven't corrected or dismissed it, its specialist's decision isn't waiting for their approval, and no outcome handed it back (`not-fixed`). It isn't open and isn't left to decide; a list where every finding goes ahead waits for nobody. It can still be opened, commented on and dismissed, also once it is fixed. An unrated finding waits. `review-viewer findings` (the `findings` command, [docs/server.md](docs/server.md#findings-what-goes-ahead)) prints the same for whoever works on them. An outcome on a finding that went ahead or is finished isn't marked new, unless the reviewer commented, asked or dismissed there.

### Attention ratings

With `adapter.attention`, the server reads the attention-rater skill's ratings file (its `references/ratings-format.md`) and sends each rated target on the page in its state (`attention.items`, by target id). The page then shows a level pill (Look / Maybe / Skip) in the target's head (`data-target-head`) and sets its `data-attention` (review, maybe and skip draw as `high`, `normal` and `low`); unrated targets get no pill. The pill opens a popup with the four factors, each value and the rater's one-line reason, the origin and quote of "already decided", the route as a badge, and where the item stands with its specialist: not reviewed yet, decided and waiting for the reviewer's approval, couldn't decide, or done. That is read from the provenance record (its `specialist` origin and `specialist-review` block) each time, so it doesn't wait for the next rating.

Already decided, impact and reviewer leverage can be corrected in the popup (agent uncertainty never). A correction is saved as a `factors` answer on the target (`factors: { impact: medium }`, net values only: a factor set back to the rater's value goes) and the item is re-rated at once with the adapter's `rate`. Without a rater (`rater()` resolves to null) the popup is read-only. `review-viewer calibrate` (the `calibrate` command) turns the saved corrections into lines in the reviewer's calibration log, through the rater's own log module; the skill removes the answers afterwards.

Setting already decided to yes asks the skill's answerer where the reviewer said it, and records a `told` entry in the provenance record once the reviewer confirms the quote or types the decision. **Reviewer settings** on the page picks who the review is for and edits their profile. Both are in [docs/server.md](docs/server.md).

The viewer holds no copy of the rule and never imports the rater from a fixed place. `src/attention.mjs` has `loadRater(dirs)`, which imports `scripts/rule.mjs` and `scripts/calibration-log.mjs` from the first folder in `dirs` that has them, so a skill writes:

```js
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRater } from 'review-viewer/attention.mjs';
const skills = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export default { /* ... */ attention: { rater: () => loadRater([process.env.ATTENTION_RATER_DIR, path.join(skills, 'attention-rater')]) } };
```

`readRatings(dir, reader?, file?, of?)` reads the file (null when there is none), and refuses one that wasn't made from `of` as it is now. A `docAdapter` page draws its rated items' `data-attention` from the ratings, with `item.level` as the fallback.

### The page's data: ReviewDoc

`src/review-doc.mjs` draws every page, from data (`renderDoc(doc, { bodyEnd, bundle })`). An adapter made with `docAdapter({ ...base, doc(model) })` gets `render`, `title` and `targets` from the document `doc(model)` returns, and a "what changed" view (`src/doc-diff.mjs`, drawn by the browser bundle, `src/ui/Changes.jsx`): each side of a comparison source is read with the adapter's own `load` and `files`, the two documents are matched item by item (kind and id) and section by section (key), and the page tags added and changed items, opens what changed under each tag, and lists removed items at the top. An adapter can still bring its own `compare` and `changesTags`. A comparison (what `compare` returns, drawn by `src/ui/Changes.jsx`) is `{ items, gone, sections, blocks?, maps?, counts, source?, notice?, effect?, ... }`. Rows in `items`, `sections` and `blocks` are `{ key, dom, title, change: 'added' | 'changed' | 'removed', fields }`: `dom` is the element id the tag goes on (an item's tag in its head, a section's in its heading, a block's leading the block, which also gets a coloured edge), and the strip lists each row linked to it (a `removed` row is listed unlinked; a block row without `title` reads "A block"). A row in `gone` is `{ key, title, code?, kind?, was? }`: `was`, `{ kindSlug?, tags?, body?, fields? }`, is what the item was, shown in a preview of it; without it the preview says that the comparison doesn't have it. A row may also carry `kind` (a word said before it in the strip, such as "requirement"), `summary` (a one-line reason after it) and, for an item whose cases changed, `cases`: `[{ change, label, oldLabel?, description?, steps?, tables?: [{ label, rows }] }]`, where `label` is the case's heading as the page draws it, `description` a word diff and `steps` and `rows` line diffs (`[['=' | '+' | '-', text or [cell]], ...]`): the item then opens on its cases, the unchanged ones folded behind "N unchanged cases", and its change box shows each changed case row by row. `counts.text`, when given, is said in the footnote in place of the added, changed and removed numbers. A field is `{ label, words?, note?, sub? }`: `words` is a word diff (`[['=' | '+' | '-', text], ...]`), `note` text for a change with no words, and `sub` nested entries `[{ t, words?, sub? }]` listed under it to any depth (a field may have only `sub`). `blocks` is optional and only for blocks that have an element id (`dom`, or an address). `maps` is optional, `{ [dom]: html }`: in the element with that id, the given markup (drawn and escaped by the adapter, e.g. a diagram redrawn with the boxes that were taken out) is drawn in place of its diagram. `notice` is a sentence appended to the strip's footnote (for example that the old side was empty). A document is `{ title, kicker?, summary?, counts?, sections: [{ key, title, count?, text?, blocks }] }`; a block is `{ block: 'items', items, fold? }`, `{ block: 'diagram', diagram }` (a `states` or `map` diagram laid out by `map-layout.mjs`), `{ block: 'prose', text }` or `{ block: 'code', text }`. An item is `{ id, kind, title, code?, tags?, where?, body?, fields?, codeText?, target }`: a target `{ note }` takes a verdict (Accept / Overrule) and a comment, `{ finding }` Dismiss and a comment, `{ on }` a comment. Text is restricted prose: `code` in backticks and `{id}` linking to an item on the page. Each section takes a comment; a section with `accepts: ['verdict', 'comment']` also gets Approve list, for the findings in it. spec-component's adapter (in [spec-component](https://github.com/clarabstract/spec-component), `scripts/review-adapter.mjs`) is the worked example. Code on the page wraps line by line under its own indentation (`codeLines` in `src/highlight.mjs`). Below 61em the contents sidebar becomes a menu: a bar pinned at the top with a menu button and the section being read, opening the contents as a panel (drawn by the browser bundle, `src/ui/Menu.jsx`; `src/menu.mjs` has the bar and its styles).

For a page that keeps element ids and addresses of its own, and draws levels and cases itself, a document can also say:

- `doc.summaryLive`: `{ targets: [note key], one, many }`, a line under the summary the browser bundle keeps up to date: it counts the listed notes that are not rated Skip and not yet decided, says `one` (or `many`) with `{n}` replaced by the count, and is hidden when none are left.
- `doc.summaryTarget`: the summary's address; it then takes a comment (`at:<summaryTarget>`, found by the selector `.top > .summary`).
- `section.dom`: the section's element id (else `section-<key>`). `section.target`: its address (else its key); `null` when the section takes no answers.
- `block.dom`, `block.target` (and `block.title`, `block.accepts`): a block with either is drawn in an element of its own with that id (else `<section id>-b<n>`); with a target it takes a comment as `at:<target>`, named by its title.
- `item.dom`: the item's element id (else `<kind>-<id>`).
- `item.refs`: other names the item answers to (the members of a type, say). In prose, `{name}` links to the item with that id or ref, and so does inline `code` that is exactly such a name (in text drawn from the document, and in replies and outcomes; never in a code block, and never when it is already a link). An id wins over a ref, and the first item over a later one; code naming nothing on the page stays plain code.
- `item.about`: a reference; the item gets `data-about="on:<about>"` (the item whose rating its level mark shows).
- `item.levelMark`: a label for a level the page set itself (`data-level-mark`), such as `Review`.
- `item.cases`: `{ count?, summary?, unreviewed?, open?, text?, body? }`. The item gets `data-cases="<count>"` (`count`, else the cases in `body`) and a fold of its own (`data-cases-fold`, folded unless `open`) whose summary is `summary` (prose) or "N cases", followed, when `unreviewed`, by a marker the review UI keeps up to date (`data-case-state`); `text` is prose at the top of the fold. `body` is the cases themselves, as parsed Gherkin, drawn under it (`src/doc/Gherkin.jsx`): `{ tags?, background?, items, error? }`, where `background` is a list of steps `{ keyword, text, table?: [[cell]], docString? }`, an item is a case `{ kind: 'case', keyword, name?, tags?, description?, steps, examples?: [{ name?, tags?, description?, header: [name], rows: [[value]] }] }` or a rule `{ kind: 'rule', name?, tags?, description?, background?, items }`; cases are numbered through the whole body ("Example 3"), descriptions are plain text, and `error` (the cases could not be read) is said instead.
- An occurrence: an entry `{ ref: <item id>, compact? }` in an items block draws the item written out elsewhere again, with the same target markers and no id, its title linking to the item's own entry; `compact` draws its head, its cases fold and, for an item with a brief, its brief fold (with the lines to check beneath) only. A copy's cases fold and a compact copy's brief fold hold just a link to the entry until the first time they are open in a browser (at once, if drawn open); then the same components draw that part of the item in them, without its ids and with the same controls. Occurrences are not items: `itemsOf`, `docTargets` and the contents sidebar leave them out.

Items with more structure:

- `item.tags[].why`: `{ title, text }`, what the tag means (`text` is prose). The tag is then a button, and hovering, focusing or pressing it shows this.
- `item.tags[].tone`: `warn`, `accent` or `strong` (a dark outline).
- `item.edge`: `build`, `modify`, `reuse` or `external`, drawn as the item's left edge (solid, double, thin or dashed).
- `item.kind`: also the kind a link to the item shows, as an icon and in words (`kindOf` in `src/doc/kinds.mjs`; the icons, one for each kind the two skills have, are `ICONS` in `src/doc/icons.jsx`). A kind with no icon there gets a plain one, and its name is said with spaces for hyphens. A `component` is said by the `icon` of its first tag that has one ("service component"), and a `note` by its tag's text.
- `item.peek`: `{ tags?, text?, fields?, lines? }`, what a preview of the item shows under its head instead of the whole item: `tags` join the head, then `text` (prose, bold), `body` (prose), `fields` and `lines` (prose, a paragraph each).
- A field's `compare` and an item's `codeCompare`: the text a comparison reads in place of the field's value or of `codeText`, for what shows something a past state doesn't hold (a finding's cited lines of code, say: compare the citation alone).
- A field with `col`: a run of such fields is drawn side by side, each under its label in small capitals; a `fields` block with `cols` draws all its fields that way.
- `item.why`: prose in a ruled line, under the body (with a brief, under the head): why the item needs a look.
- `item.brief`: `{ text, counts?, flag? }`. The item's body (prose, fields, its blocks, code) folds under a line of `text` (prose), `counts` (plain, under it) and `flag` (plain, emphasised, such as how many lines to check); the fold (`details.doc-body`) is open when the item is high, and the detail control opens every one for All and closes the rest again for the other views. The lines to check in its fields are listed again beneath the fold, each with its field's label, and hidden while it is open.
- A field value can be a link, `{ href, text? }` (only an http or https address becomes a link; anything else is drawn as code), and a list value's lines can be marked: `{ text, mark: 'check' | 'routine', why?, label? }`. A line to check is labelled (`label`, else "Check") and bold, its why under it; a routine line is dimmed, says its label to a screen reader, and its why is only in its title. `field.empty`: text for an empty list.
- `item.blocks`: blocks drawn inside the item, at the end of its body (`lead: true`: right after the head, before the body). Items in them are items of their own (`itemsOf` lists them after the item, with `parent`; they are rated and targeted like any other; the sidebar leaves them out). Inside a copy everything is drawn as a copy, without ids.
- An items block with `group: 'level'` draws its items in three groups, as a page with attention levels wants them: the high ones, and any with a line to check, on show; the normal ones in a fold (`details[data-fold="normal"]`, open; "N more <noun>" after high ones, and a quiet fold whose summary only shows in the Must look view when nothing else is beside them); the low ones in a closed fold "N <noun> rated Skip" (`data-fold="low"`). `noun` is `[one, many]` or a plural (default `items`). The detail control closes the normal folds for Must look and opens the low ones for All; items in the groups don't fold away on their own (no "show"). All opens every fold that holds items or what is said about them (item bodies, the level groups, the notes on an item, "N more", a folded section); folds of detail inside an item (its cases, "add a missing case", a diagram's Key, a declaration) stay as drawn in every view.
- An items block with a `title` is one group of its section's items: the title (a heading, `h3`) and `text` (prose, what the group is for) over them. The group goes when all its items are left out (Hide approved, Changed only). A tag with `group: true` says what the heading does, so an item's own entry there leaves it out; copies and previews keep it. With `group: 'level'`, a finding nobody has rated is on show after the high ones, and the fold of the low ones says how many go ahead without the reviewer.
- A tag with a `dot` (`high`, `medium`, `low`) is a fact, such as a severity: plain text led by a dot, with no border.
- Any block: `heading` puts a heading (`h4`) over it; `label` puts a small heading over it; `folded` puts it in a closed fold with that summary (such as "2 notes").

Diagrams:

- A map cell with a `shape` (`build`, `modify`, `reuse`, `external`) is a box for an item on the page: `{ id, shape, ref?, kind?, title?, level?, peek?, notes?: { count, href? } }`, named by its id, linking to the element of the item `ref` (else `id`) names, drawn at that item's level (`level` overrides, until the item has a rating on the page, which wins: high is outlined heavily with a "!" flag, low has an eye-off mark), its title (`title`) on hover, `kind` and the shape under its name, and a note badge when `notes.count` (linking to `notes.href`, previewing `<block id>-notes-<cell id>`). Cells without a shape are plain boxes, as before. `diagram.highlight`: the ids in focus, everything else dimmed. `diagram.peek`: boxes preview their items (a cell's own `peek`, an element id, wins). `diagram.layout`: a layout already made with `layoutGrid` (`map-layout.mjs`), used instead of laying out `layers` and `conns` here (the cells still say what the boxes are). `diagram.label`: the SVG's accessible name.
- `diagram.legend`: labels for the encodings, `{ arrows, both, frames, build, modify, reuse, external, outside, states, high, low, notes, dim, key? }`. The key lists, in that order, each encoding the diagram uses that has a label, in a fold whose summary is `key` (default "Key"): open in the markup, and closed by the browser bundle below 700px. Without it, a map has no key and a states diagram keeps its own.
- `{ kind: 'flow', steps: [{ from, to, label }], peek?, label? }`: a sequence diagram, each end `{ ref }` (an item, linked to its element and previewed with `peek`, or its own `peek`) or `{ name }`.
- The page carries a diagram as plain data, a map laid out (`mapDiagram(layout, ctx)` in `src/diagrams.mjs` makes it from `layoutGrid`'s result) and a flow as its steps, and draws it with `ComponentMap` and `SequenceFlow` (`src/doc/Diagrams.jsx`). An adapter that compares for itself gives the maps to draw again as `maps: { [element id of the block]: mapDiagram(...) }`.

More blocks, and the page's chrome:

- `{ block: 'fields', fields: [{ label, value }] }`: a list of labelled values; a value is prose, a list of values, or a mapping (drawn as a list of `name: value`); a field whose value is `undefined` is left out.
- `{ block: 'list', title?, count?, callout?, rows: [{ tag?, tone?, text, why?, lines? }] }`: rows of an optional tag (`tone` as on item tags), prose, a why after it, and `lines`, rows of their own under it. `callout` draws the list as a tinted box with its title and count on top (what to look at first); otherwise the title is a heading.
- `{ block: 'steps', steps: [{ title, text?, line? }] }`: numbered steps, each a title, prose, and a line of prose under it (such as `{a} {b}`, the items the step touches).
- `block.caption`: prose under any block.
- `doc.status`: `{ text, draft? }`, a label after the title (dashed when `draft`). `doc.titleCode`: the title drawn as code.
- `doc.lines`: `[{ label?, text? }]`, lines under the title (the label in bold, the text prose).
- `doc.topBlocks`: blocks drawn in the header, under the summary (a block there gets an element of its own only with `dom`).
- `doc.countsLink`: `{ text, dom }`, a link after the counts line.
- `doc.numbered`: the sections outside a group are numbered (in their headings and the sidebar).
- `section.group`: a name; the sidebar lists runs of sections with a group under its name, after the sections without one.
- `doc.groupHeads`: `{ [group]: element id }`; a group named there gets a heading (`h2` with that id) before its first section, and its sections are parts under it (`h3`, with `section.count` beside the title).
- `doc.pageTitle`: the window's title, else `doc.title`.
- `doc.collapse: false`: items outside the level groups keep their bodies in every view (no "show"); levels then only act through the groups.
- Wide, each section's heading stays at the top of the window while it is read, and a jump lands below it.

The ReviewDoc page is one React tree, `src/doc/App.jsx`. `renderDoc` first turns the ReviewDoc into the document the page is drawn from (`documentOf`, `src/document-data.mjs`): plain data, with every item once, by its element id, and highlighted code, diagrams and parsed prose made ready. The server draws it with `renderToString` and puts the same document in the page as JSON (`<script type="application/json" id="review-document">`); the bundle takes the HTML over with `hydrateRoot`. On a served page the document goes into the Apollo cache first, as the answer to the `document` query, which the server also answers; a static copy has the JSON alone. An item, a copy of it and a preview of it are the same components (`Item`, `ItemCard`), which draw its pill, comment bubble, verdict and cases controls, outcome and state themselves from the review (`src/ui/ReviewShared.jsx`, through context). What the page shows is state in that tree, never read back from its markup: which folds differ from the detail view, by a stable name (`src/doc/Folds.jsx`, `folds.mjs`), the filters (`src/doc/App.jsx`; the detail view and Hide approved are remembered in `localStorage` for the next page opened, and what Hide approved leaves out is worked out in `src/doc/hidden.mjs`), the comparison (`src/ui/Changes.jsx`; the address has the choice), and what is typed and not saved (`src/client/drafts.mjs`, `src/ui/drafts.jsx`): one draft under each target and box, each an Apollo reactive variable, so a key draws only the boxes that show it. The tab's `sessionStorage` has a copy, written after each change and read once, at load; text whose box has gone from the page is offered in the progress panel (`src/ui/DraftsLeft.jsx`). The Markdown of a reply or an outcome is parsed and cleaned on the server (`src/markdown.mjs`), which sends it as a tree (`replyTree`, `outcomeTree`; hast) that the page draws as elements (`src/ui/Markdown.jsx`): HTML in it and images are shown as they were typed, and only http(s) and `#` links are links. Every link to something on the page is an `ItemLink` (`src/doc/ItemLink.jsx`): it shows the icon of the kind of thing it goes to, and previews it in the page's one popover (`src/client/Previews.jsx`). The address is React Router's; jumps, Back and Forward are in `src/client/ReaderPlace.jsx`. A part that has to be found, to scroll to it, open what it is folded in or focus it, gives its element under a name (`src/doc/spots.mjs`). The version a page is compared with is the hash of the document, not of the HTML; when it changes the page says so and waits for a reload.

JSX is built with esbuild into `src/build/` (`doc-page.mjs` for the server; `client.js`, the one browser bundle (entry `src/client/main.jsx`), inlined once into every page: a page gets it from `renderDoc`, and the server puts the current file's text in for each request, so a rebuilt bundle is served at once, and in its own error page; `ui.mjs` for tests); the built files are committed, because skills install this package from GitHub without building. The bundle's parts: `src/live/` is generic (the link to a review server: connection state, event stream, state fetches, out-of-date notice, and the top bars; the class names and property names come in as options; every API path is resolved under the page's own path, `/<name>/`), `src/ui/` is the review page's own UI built on it (banner, controls, attention pills, progress widget, settings, wording in `words.mjs`, styles in `css.mjs`). After changing anything in `src/doc/`, `src/client/`, `src/live/` or `src/ui/`, run `npm run build`; a test fails when the built files are out of date.


A skill whose items can break their callers adds `classify(oldReader, newReader, dir)`, returning `[{ ref, verdict: 'major' | 'check' | 'minor', why }]` with `ref` an item's id. The "what changed" view then tags each changed or removed item that breaks callers (`breaking`) or might (`check for callers`), says why in the item's change box, and gives the version effect at the top. A checker that throws is reported there, and the comparison still shows.
## The page

The controls on the page are drawn with the ReviewDoc. The elements carry these attributes, for style sheets, tests, the changes view and jumps; nothing about the review is read back from them:

| Marker | On |
| --- | --- |
| `data-target="note:<key>"`, `"finding:<id>"`, `"on:<reference>"` or `"at:<address>"` | Every place that can be answered |
| `data-accepts="verdict comment …"` | The same element: what it takes |
| `data-attention="high"` (or `normal`, `low`) | The same element, when it has a level; for a rated target the page sets it from the rating |
| `data-target-head` (`""`, `"flex"` or `"row"`) | The element the actions are in: the target itself or a direct child |
| `data-level-mark` | A label saying a level the page set itself, not the rater. Hidden where the rating pill is shown, else a button for the popup |
| `data-about` (`on:<reference>`) | On a target with a level mark: the item whose rating the mark's popup shows |
| `data-cases="<n>"`, `data-case-state`, `data-cases-fold` | A target that takes `cases`: how many, where its state is written, and the fold that holds them. A target shown outside its own entry gets its "Cases checked" box inside the fold |
| `data-left-count` | An empty element that gets how much is left to decide |
| `data-state-of="<target>"`, `data-state-row` | In a list whose rows name items: the empty element that gets an item's state icon, and the row around it |
| `data-open-count` | That list's count: how many of its items are still open |
| `data-live-left` | The element for the line that counts the targets of `summaryLive` (below), hidden when none is open |
| `data-card="#<element id>"` | An item with no `data-target`, so Hide finished items can leave it out |
| `data-preview`, `data-copy` | A preview popup and a copy of the page's content (such as a diagram viewer), which get no controls of their own |

Where an item stands and what is left to decide come from `selectReview` (`src/select-review.mjs`), on the page, in the phone menu and in the shared server's list of reviews. What it needs of the document comes from the document itself (`partsOf`), which the server adds to the adapter's targets, so an adapter has nothing to do: each item's level and cases, the list that settles each finding, the items that hold others, the lists that count their open items, and what the `data-live-left` line counts.

The rules: a note is decided by a verdict, an answer or an outcome, and one rated Skip and undecided is neither open nor counted. An item rated Look with cases waits for its tick, and a tick made before the cases changed counts as none. A finding is settled by its own verdict, by an outcome whose status is `fixed` or `moot`, or by Approve list (`accept`) on its own list. Hide finished items, in the progress panel, keeps what is open and what holds something open, until the page is loaded again. Hide approved, on a list of findings, leaves out only settled findings, says how many, and is remembered.

## Tests

`npm test` runs the package's own tests against a stub adapter (`test/stub-adapter.mjs`, a folder of notes drawn as a ReviewDoc, where a `key?:` note is an open question and a note saying TODO is a check result): serving and its security checks, readable URLs and old token links, answers, questions, replies, proposals and outcomes, revisions, reload and state events, waking an answerer (with stand-in `claude` commands, `fake-claude.mjs` and `fake-claude-stream.mjs`, and the warm answerer), the watch command, the shared server, attention and "already decided", the connection state and thread markup, ReviewDoc, drawn by the server and taken over in jsdom. The solution planner's suite (`npm test` in its `scripts/`) still runs the same server on a real plan, as an integration test.

`npm run test:browser` runs a small suite in a real browser (`test-browser/`, with `@playwright/test`): the Chrome installed on the machine (channel `chrome`; nothing is downloaded), at desktop and phone sizes. It runs React's development build, and fails on any console error or warning. On free ports it serves one page of each kind as the two adapters draw their example folders (`test-browser/docs`: a plan; a library, service, script and skill contract), in light and dark, and checks that every control saves, that what is typed survives other saves and a lost connection, hash links and Back, previews (of links in the list of changes too) and copies, and that no element id repeats; and, on smaller pages, the Must look / Normal / All filter, a rating correction taking effect, the counts of what is left to decide in the header and in Look at these first, and the comment bubble; and what the page keeps as its own state (`state.spec.mjs`): folds through reloads and Back, drafts shared between copies and weighed against a newer save, and text typed while a save is on its way; drafts (`drafts.spec.mjs`): typing on while any box saves, and a browser that can't keep them; and Hide approved (`hide-approved.spec.mjs`). It is kept out of `npm test`, which runs in jsdom.

## License

MIT

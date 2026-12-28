# Tasks: mount cards from the View

## 1. Four dependencies the shell offered and nobody took up

- [x] 1.1 Supply a mount that calls `_mount_codeblock_app` with the block's language and info string,
  frames the returned URL inside the card, and keeps the grant beside that card. Done when a mapped
  fence produces an `iframe` inside `.card` whose `src` is the URL the server returned.
- [x] 1.2 Supply the teardown that spends the grant when the card goes away, naming only grants this
  View issued. Done when unmounting sends `_unmount_codeblock_app` once per card, and nothing at all for
  a card that never mounted.
- [x] 1.3 Supply an answer about consent, asked of the person rather than defaulted. Done when the first
  block from a server raises a question in the document and the second does not.
- [x] 1.4 Honour a choice made on a card by naming the chosen app in that mount request, without writing
  anything back into the file. Done when toggling between two mapped apps asks for the one picked.

## 2. Saying so where the source still is

- [x] 2.1 Refusal is said in the card and costs the server nothing. Done when answering *Not now* leaves
  the source on screen, mounts nothing, and reports that the server was not permitted.

## 3. A test that fails against the fault

- [x] 3.1 Boot the real entry point over a fake host and insist the whole path runs: card drawn, watched,
  intersection delivered, question asked, answered, app requested by name, frame placed. Three tests do
  this. Verified by checking each fails against `entry.ts` with the dependencies removed again.
- [x] 3.2 Prove the same walk in a real browser against a real Space rather than only in jsdom, because
  the fault was invisible to every test that existed. Verified in Chrome: after answering, the card
  reaches state `mounted` and holds a frame served by the app's own server.

## 4. A mounted card shows the app and nothing of the block beside it

- [x] 4.1 Stop showing a block's own text once its app has mounted, and bring it back when the app goes.
  Done when a mounted card holds one answer on screen and unmounting leaves the text where it was. Verified
  in Chrome: computed `display` of `.src` on a mounted card is `none`, and `block` on an unmapped one.
- [x] 4.2 Keep the failure path showing its source: a card that could not mount has only the question, so
  saying so over the top of the text would leave nothing readable. Done by keying the hiding to state rather
  than removing anything.

## 5. The reason a language has no app, asked for rather than printed

- [x] 5.1 Remove the paragraph that used to be written into an unmapped block, which put sentences into the
  card that were not in the file. Done when a rendered unmapped block carries only its own bytes.
- [x] 5.2 Put an info icon in the corner of the block, labelled with the language it is about, opening a
  popup naming what is missing and how to map it, closed by ✕ or Escape. Done when clicking it opens the
  popup, the close icon takes it away, and Escape does too — all three checked against the real viewer.

## 6. The mount was served, then refused at the door

- [x] 6.1 Stop sending `X-Frame-Options: SAMEORIGIN` with a mounted document. The only thing that frames
  a mount is the View, which lives inside a host and so is never same-origin with these previews; the
  header blocked every real host. Done when a page on another origin framing a grant renders it — checked
  in Chrome, and checked again by putting the header back, where the frame comes up as
  `ERR_BLOCKED_BY_RESPONSE` and "127.0.0.1 is blocked".
- [x] 6.2 Keep the confinement that was doing the work: an unguessable grant per mount request, and the
  policy on the response. A URL nobody was issued gets 404 and has nothing to embed. Tested for both.

## 7. Two faults found while checking the first

- [x] 7.1 An app server that outlived its session kept holding the port the next copy was told to bind,
  and every later mount said only *"Connection closed"*. Two causes: the signal handler closed the
  previews origin but never the pool of app servers, and shutdown fired `void` before those children had
  been told to go. Done when killing the server leaves no app process running — checked by starting one,
  mounting through it, killing the parent and counting again.
- [x] 7.2 A server that will not start says which port it was told to bind and how to look for whoever
  holds it, offered as something to check rather than as the cause. Verified against a real occupied port.
- [x] 7.3 Move *"N candidates"* behind an icon too, listing the mapped apps with the one in use marked,
  so the corner of a block carries information rather than prose above every fence. The choice itself stays
  on screen when there is more than one app to choose between.

## 8. The host was blocking the frame, and we had never asked

- [x] 8.1 Name this session's previews origin in the viewer resource as `ui.csp.frameDomains`, on the
  listing *and* on the document, which is where a host looks before it frames. Done when a read of the
  viewer carries that origin. Wildcards are refused by hosts that check, so the port this session is on
  is named rather than guessed at.
- [x] 8.2 Verify against the host's own policy builder rather than our reading of it: undeclared gives
  `frame-src 'none'` — every card blocked, which is what "This content is blocked" was — and declared
  gives the origin above. Both computed with the host's code, not ours.

## 9. The app's own files, mirrored onto the origin that serves it

- [x] 9.0 Decided: mirror rather than frame in place. Framing in place would mean giving up the policy we
      compose and needing CORS from servers that send none; mirroring keeps one origin. Seen today: the diagram card framed, then
  reported *"Failed to fetch dynamically imported module: http://…/w/vendor/d2.browser.js"* — its script
  names resolve against the previews origin, which has never been given those files. Two routes, and the
  choice is a policy question rather than a bug fix:
  * **Mirror** — fetch each referenced file from the app's server onto `/a/<grant>/<name>` under the same
    grant, so everything stays same-origin and no CORS is involved. Costs: fetching arbitrary files from
    another server, caching them for the session's life, and knowing where to ask (this app reports its
    origin through a tool of its own; nothing generic exists).
  * **Frame in place** — point the card at the app's own URL instead of re-serving bytes. Costs: giving up
    the policy we compose here, and relying on that server's headers instead. Cross-origin ES modules would
    need CORS on its side, which this app does not send.
- [x] 9.2 Say where relative names now resolve, while the decision above is open: a served document gets a
  `<base>` naming the directory its files would be served from, so `./a/<grant>/` is right once they are —
  and an app that already says where it is left alone. Tested both ways.

### What mirroring needed, found by making it fail each time

- [x] 9.3 Both quoting styles are read. The diagram says `import('./vendor/d2.browser.js')` in single quotes;
      reading only double ones meant finding nothing to fetch.
- [x] 9.4 Files are followed through the files they mention: a bundle names its own parts with
      `new URL(...)`, which appears nowhere in the HTML. Without this the card imported cleanly and then failed
      about its worker — three layers from the one file never copied across.
- [x] 9.5 Only names the *document* used get reported when unfetchable. A path some bundle mentioned in passing
      is not worth a sentence, and reporting every speculative name buries the ones that matter.
- [x] 9.6 Ceilings replaced: generous in total, bounded per file. The flat five-megabyte budget refused the
      6.2 MB graphics runtime the diagram exists to run — protection in name only.
- [x] 9.7 Mirrored files are served with `Access-Control-Allow-Origin`, because a sandboxed card has an opaque
      origin and ES modules are fetched under CORS whatever their URLs look like. Kept narrower than loosening
      the sandbox: nothing gains access to anything but these bytes.
- [x] 9.8 **Our own policy was refusing the `<base>` element** — `base-uri 'none'` for a document that declared
      nothing, which the browser enforces by ignoring the tag entirely. Found only by watching resolution inside
      the live frame: the markup carried the base and `document.baseURI` ignored it. Our own origin is now named
      in `baseUriDomains`; the test that demanded `'none'` was rewritten to say what the rule is for.
- [x] 9.9 Misses travel with the mount: named in the answer's text and as `missingFiles`, so a card mounted
      halfway says so instead of looking broken.

### Still failing, and why

The diagram imports, its assets arrive, and then its worker fails. Read out of the bundle: with no worker URL
passed in it builds the worker from a `Blob`, and a blob worker in a sandboxed frame has an opaque origin — the
same wall the module met before CORS was allowed. Fixing that means either granting `allow-same-origin` to mount
documents, or having the app pass a real worker URL, and neither is mine to decide silently. Not attempted here.

## 10. The two answers to `allow-same-origin`, taken further

- [x] 10.1 **Opt-in per server, off unless written down.** `allowSameOrigin` beside a server's command or url,
      read strictly as true or false — `"yes"` is refused rather than treated as consent. It reaches the policy
      through `LoaderDeps.sameOrigin` and widens exactly one thing: the sandbox directive. Nothing else opens.
- [x] 10.2 Measured why it was worth asking for at all: without it a card has an opaque origin, so ES modules
      are fetched under CORS whatever their URLs look like and blob workers have nowhere to stand. With it, both
      work — which is what the diagram needed.
- [x] 10.3 **Prototype: one origin per mount** (`prototype/per-mount-origin.mjs`). Two mounts, each on its own
      ephemeral port, both framed with `allow-scripts allow-same-origin`. Each frame reports its own address,
      keeps something in storage under it, and then asks for its neighbour's files:

      ~~~
      [{"origin":"http://127.0.0.1:62281","stored":"app-one-secret","neighbour":"refused (TypeError)"},
       {"origin":"http://127.0.0.1:62282","stored":"app-two-secret","neighbour":"refused (TypeError)"}]
      ~~~

      So the objection dissolves: A never stands on ground where B leaves anything, because there is no shared
      ground. Cost measured at about a millisecond per listener; the price paid elsewhere is that the policy we
      declare must name that port, so a mount cannot be declared in advance of being bound — which is the same
      reason §7 names our real port rather than a wildcard.
- [x] 10.4 **Decided, and built:** each mount lands on its own listener. `PreviewsOrigin` now holds a pool of
      them (`MOUNT_SLOTS`, six) taken at start rather than on demand — a host is told which origins may frame us
      when we register, so all six are bound and declared up front; naming one would leave five mounts blocked,
      and a wildcard is refused outright. A grant answers only at the listener holding it, so another card's
      address serves nothing. Closing a card returns its address; the seventh card is told the pool is full
      rather than handed an empty page. Live check: six addresses declared in the registration metadata.
- [x] 10.5 Verified end to end that the opt-in reaches a served document: `sandbox allow-scripts allow-same-origin`
      appears on the response once the server's entry says so, and not otherwise. Found on the way that the CLI
      never passed the setting through at all — the loader carried the seam and nothing filled it, which is the
      same shape as the original fault and was caught only by fetching the header rather than trusting the wiring. It would mean a listener per open card,
      and re-declaring CSP per mount. Left for someone who wants the cost itemised against the isolation.

### What per-mount origins did and did not settle

The diagram still will not draw with everything above in place, and this time the reason is the app's own. Given
no worker URL, `@d2lang/d2` builds its worker from a `Blob`; inside that blob a relative fetch has no base to
resolve against, and the wasm it wants (`./d2.wasm`) is not even served by the app — checked directly: `vendor/d2.wasm`
answers 404 while `vendor/d2.worker.js` answers 200, so the file that exists is a name our mirroring never sees.
Nothing about our side is left to fix here; it belongs in the app passing a real worker URL. Recorded rather than
worked around, because bridging it would mean serving files an app never asked us for.

### Why the diagram would not run, finally traced

Measured with the app's own bundle served from nowhere near us, changing one directive at a time:

| policy | result |
| --- | --- |
| ours as it stood | `Creating a worker from 'blob:null/…' violates … script-src` |
| + `blob:` | worker starts; WebAssembly then refused |
| + narrow wasm token, Chrome 159 | *"Compiling or instantiating WebAssembly module violates…"* — a five-line instantiate test answers `refused` with the narrow token and `compiled` with `'unsafe-eval'`, so this browser ignores `wasm-unsafe-eval` outright |
| both tokens | `version=v0.12.0` |

So the fix was ours in both places, not the app's:

- [x] 11.1 `script-src` names `blob:`, because that is where a worker built from code the page already holds
      comes from. Without it a mount fails with nothing on screen but "worker encountered an error".
- [x] 11.2 It sends `wasm-unsafe-eval` always — free where honoured, and what the specification wrote down — and
      takes `'unsafe-eval'` only when a server says so, as `allowUnsafeEval`. Separate setting because the two
      permissions cost different things: one decides where a card stands, the other how far its scripts may be
      evaluated. Absent means no, for both.
- [x] 11.3 Verified through the real View against the real Space with both flags granted: `CORE=v0.12.0` appears
      inside the frame. What follows is the app parsing its own example badly (`expected a key segment after .`),
      which is its side and outside this change.
- [x] 11.4 The personal configuration was restored byte-for-byte after measuring; neither flag is left enabled
      anywhere on this machine.

## 12. Where a failure can be read from

- [x] 12.1 A card keeps its own history — what it asked for, which address came back, how many files could not
      be served, whether an address stopped answering — stamped and offered behind a `?` icon labelled "What
      happened to this block". Nothing is printed into a person's codeblock; the sequence waits to be asked for,
      like every other explanation here.
- [x] 12.2 History belongs to the card, not the page: two cards from one document each hold their own lines, and
      going back to source takes the notes with it while leaving the history readable.
- [ ] 12.3 Still unsurfaced by design: errors raised *inside* a mounted document. We have no channel from a
      frame whose sandbox forbids reporting outward, so CSP violations and worker failures reach host devtools
      only. Worth saying plainly rather than implying we see everything.

## 13. Several hosts, one configured port

The diagram's address is written down as 8831, and FreeHand was holding four of our servers at once — each asked
to start its own copy of an app told to bind the same number, and every copy after the first was refused by the
operating system in a way that reaches us only as "Connection closed". Restarting moved the collision rather than
clearing it, which is how this came to be fixed rather than worked around.

- [x] 13.1 Ports are chosen rather than inherited: a configured number is kept whenever nothing holds it, and a
      free one is named in its place when something does (`src/client/ports.ts`). Only variables whose values
      look like ports are touched; `OTHER: "not-a-port"` is left exactly as written.
- [x] 13.2 Racing between two launches is not prevented and cannot be from here — both find the number free, both
      go for it, one is wrong. A failed launch therefore retries **once** on numbers nobody holds, which turns a
      coincidence into a slower start instead of a card that cannot mount. Measured with two sessions asking at
      the same moment: both mounted, each saying `ISO_PORT 8831 -> 51984` and `PORT 8831 -> 51986`.
- [x] 13.3 The substitution is said in three places, because an app answering somewhere nobody wrote down would
      be its own confusion: a sentence in the tool's answer, `movedPorts` in its structured content, and a line in
      the card's history — `its ports were moved: ISO_PORT 8831 -> 51984`.

## 14. How a card asks, drawn

- [x] 14.1 Both ways of questioning a card now sit in one pale band across its top rather than as bare circles in
      a corner: `#fbf3cf` behind `#4a4321`, taken from FreeHand's own widget banner (`app.css` line 1843) so an
      aside reads as an aside in either theme. The popups follow the band's colours — a dark panel on light yellow
      reads as a hole punched in it, which is the note FreeHand itself makes about that button.
- [x] 14.2 One band per card, made only when there is something to ask. A stripe above every codeblock would be a
      border on the person's own text; three stripes where info, apps and history all want one would be three
      things competing for the same glance.
- [x] 14.3 Placed before the block's own content, so it frames the answer instead of joining the question — tested
      as `firstElementChild`, not eyeballed.

### What was asked for after the band existed

- [x] 14.4 An icon's words now belong to the band it came from: the panel spans the band's own width beneath the
      row of icons, with no box floating over the person's text somewhere else on screen.
- [x] 14.5 The fill follows a question having been **opened**, not there being one to ask — `data-open="true"`
      while a panel is up, nothing before and after. A pale stripe above every codeblock would be a border on the
      person's own text, and yellow that means nothing stops meaning anything by the second block. Tested by
      clicking, rather than by reading the stylesheet.

## 15. How the block's own text reaches the app

A card mounted and ran — `CORE=v0.12.0` on screen — then failed parsing something at `index:1:34`. The input was
not the person's diagram: the app picks its source from a query parameter and falls back to an example shipped
beside it, so it asked our origin for `/examples/system.d23d`, got a forty-four-character refusal back, and handed
that to d2. Measured: that answer is exactly 34 characters, which is where the parser stopped.

- [x] 15.1 `_mount_codeblock_app` takes an optional `source`: the block's own lines. The View sends what the card
      holds, so an app drawing what it is handed has something to draw rather than a fallback of its own.
- [x] 15.2 Served at the name such apps already look for — `/current.d23d`, also answering `/doc.d23d` — scoped to
      the grant holding that listener. The frame is addressed as `<origin>/w/<grant>?doc=current.d23d`, which is
      what makes the app ask by that name instead of reaching for one of its own examples.
- [x] 15.3 It dies with the card: revoking leaves a plain 404 saying no text was handed over, and each address
      answers only its own lines (three cases tested). Verified against a live mount before writing any of it.

## 16. A measure taken once is a measure gone wrong

Full screen and back left every mounted diagram the same size it had been. Not one defect but two stacked:

- [x] 16.1 **Nothing sized a frame at all.** The stylesheet had no rule for an iframe, so a mounted card kept
      whatever it was handed — usually nothing, leaving a browser's default box. Frames are now fluid by default:
      full width, `min(70vh, 60rem)` tall. That is why going wide did nothing before and does something now.
- [x] 16.2 **A reported height was trusted forever.** One that survives being recorded is scaled against the new
      width rather than re-measured, because a cross-origin document will not say how tall its contents have
      become and inventing the number would be answering a question nobody asked. Cards whose app said nothing are
      left to the stylesheet alone — tested both ways.
- [x] 16.3 Asked at the moment it becomes true: after the display mode changes (so the scale is taken against the
      shape being arrived at, not the one being left), and from a `ResizeObserver` on the surface, because a host
      resizing us sends no message anyone can listen for. Debounced to one pass per drag rather than per pixel.

## 17. Several windows, one set of permissions

A mermaid card mounted perfectly — `asked mermaid's server`, `served from http://127.0.0.1:60657/w/…` — and showed a
grey box instead of a diagram. Every part reported success; what failed was permission to frame that address.

- [x] 17.1 Cause found by counting processes rather than guessing: FreeHand runs **five** of our servers, all
      started by one host process within twenty seconds — one per window. Each binds its own six ports, and a
      window's frame permission comes from the copy that served *its* resource, which is not necessarily the copy
      answering a card opened elsewhere. Mount at an address that window was never told about, get a grey box.
- [x] 17.2 So each copy announces the addresses it serves (`src/server/peers.ts`, under `~/.cache/markdown-mcp/`)
      and declares its siblings' alongside its own. Naming a sibling's port is not borrowed permission: it is ours,
      bound by us, and the pid behind it is checked as alive rather than assumed — an entry left by a process we
      killed would name nothing, and is removed on sight. Withdrawn on shutdown.
- [x] 17.3 Tested against a real second process for liveness, a dead pid for cleanup, and withdrawal.

## 18. One instance shared by every window — opt-in, and only half proven

- [x] 18.1 `src/server/hub.ts`: the first copy holds the resources (configuration, app pool, previews origin)
      and listens on `~/.cache/markdown-mcp/hub.sock`; later copies knock instead of building their own and
      forward their conversation byte for byte. Bytes rather than a framed protocol, because the far end gives
      each arriving connection a session of its own — nothing needs multiplexing, so inventing framing would
      only add a way to fail.
- [x] 18.2 Off unless `MARKDOWN_MCP_ONE_INSTANCE=1`. Worth saying why that isn't the default: if the holder dies,
      every window loses its server at once rather than one, which is a worse failure than the duplication being
      removed. Reaching that deliberately is what a setting is for.
- [x] 18.3 Measured end to end with three windows against one holder: all three answered `initialize`, and only
      the holder printed a previews origin — the two later copies were carried instead of building their own.
      An attached window is told the *holder's* six addresses (`61579`–`61584` in one run), which is the whole
      point: every window hears about the same set, all owned by the one living process.
- [x] 18.4 Two faults found on the way and fixed rather than worked around: the holder went quiet on the window
      that started it (holding a socket must not mean answering nobody who asked first), and a copy killed rather
      than asked to stop left its socket name behind, which would keep the next copy from taking it at all. A
      listener that cannot take its name now says so instead of failing quietly.

### 18.5 The flag came back out again, and here is why rather than just that it did

Added as asked, then removed on hearing a report from the person using it. Nothing about sharing failed — of eight
running copies exactly one held the six mount ports, which is the arrangement working. But the host already runs us
behind a persistent proxy (`persistent: true`), so it hands us one process natively, and our layer added a failure
mode nobody needs: adding an `env` entry changed the name the host gives that proxy, and a window still holding the
old path reported *"the persistent MCP proxy could not be reached (No such file or directory)"* — seen before, and
still reachable by ping once loaded, which is how a stale name looks rather than a broken server.

- The code stays behind the opt-in (`MARKDOWN_MCP_ONE_INSTANCE`, `src/server/hub.ts`, three tests) and nothing reads
  it by default, so a person who wants it can turn it on without us paying for it every run.
- Checked in one process that declared and issued agree: `[declared] 6 origins`, mount issued
  `http://127.0.0.1:62995`, `inside declaration: true`. So a fresh single process never produces a blocked frame;
  what does is a window whose permission list came from a copy that has since gone.

## 19. Apps that wait to be told what to draw

A mermaid card framed successfully, mounted cleanly, and sat on "Waiting for Mermaid diagram…" forever. It was not
broken and we had not withheld anything: that view is written as a widget *inside a host*. It opens by asking us a
question of its own (`ui/initialize`) and gives up when nobody answers — reproduced in Chrome as
`[MermaidApp] Failed to connect: McpError: MCP error -32601: Method not found`. Then it waits for
`ui/notifications/tool-input` carrying the code, and never looks at its address for anything, so serving the block's
text over HTTP — which is what d2 does with `?doc=` — reaches nothing here.

- [x] 19.1 The View now answers `ui/initialize` for the frames it mounted, and only those: an address we served, so
      nothing else reads the answer. Replied in the shape the app validates against — protocol version echoed back
      rather than invented, our name and version, and no host capabilities we do not honour. Claiming `serverTools`
      or downloads would have failed the app later, silently.
- [x] 19.2 The listener is registered where a frame is created, not at module load: the app asks the moment its
      document begins, and a listener set up afterwards misses the one question that gates everything else. Guarded
      against environments with no window at all, because the same file is imported by tests.
- [x] 19.3 The block's text is handed across once the document has arrived, addressed to the mount's own origin
      rather than `*`, and recorded in the card's history either way — silence here is otherwise indistinguishable
      from an app that simply failed.
- [x] 19.4 Proven where it can be observed: with the handshake answered, Chrome reports `[MermaidApp] ontoolinput`
      and `#loading.is-hidden` becomes true — the spinner gone, the diagram drawn. Still open: inside a sandboxed
      iframe the same steps did not visibly render, and puppeteer could not read that frame's console to say why.
      Not claimed fixed until someone sees it work in their own window.
- [x] 19.5 `?doc=current.d23d` is now asked for only by apps that look for that name; handing it to every app was
      handing out something nobody reads, dressed up as though it meant something.

## 20. Why the frame was refused, and what was done about it

Reproduced rather than reasoned about: a page served under FreeHand's own policy (`html_preview.widget_csp`, built
from our declared domains) framing one of our mounts gives exactly *"This content is blocked. Contact the site owner
to fix the issue."* whenever the mount's address is **not** on that list. The message is Chrome's; the refusal is
ours to prevent.

- [x] 20.1 Cause: the host is told which addresses may frame us once, when it reads our metadata, and does not ask
      again — while we bind fresh numbers every time we start. A daemon that restarts therefore leaves every open
      window refusing cards it mounts perfectly well. Verified in Chrome with that policy applied.
- [x] 20.2 So the numbers used last are remembered (`rememberPorts` / `lastUsedPorts`, beside the announcements but
      deliberately outliving them) and offered first at the next start, falling back to whatever the system hands
      out if one is taken. Measured across two starts: the second bound `64892` again instead of drifting.
- [x] 20.3 Tested by giving the first choice to a server that already holds it: the start still serves, on different
      numbers, all six of them distinct — refusing to serve at all would be worse than serving somewhere newer.
- [x] 20.4 Fixed a sentence this work wrote for itself: the history said *"the frame would not take the handover"*
      because it read the return value of `postMessage`, which is nothing whether the message arrived or not. It now
      asks whether there is a frame at all, and says so plainly when there is not.

### 21. Why nothing ever arrived, found by reading Chrome rather than guessing

Two faults stacked, and the second hid the first. The card said "answered the question it opens with" and "handed
the block's 17 line(s)" while the app sat on its spinner — both statements true, neither message delivered.

- [x] 21.1 Text sent when the document merely *loaded* reached nobody: the app is still working out who it is
      talking to at that moment. It announces when it has finished opening (`ui/notifications/initialized`), so
      that announcement now triggers the handover, and the history says which of the two happened.
- [x] 21.2 Replies named their own address as the target origin. A mounted frame is sandboxed without its own
      origin, so it has an **opaque** one, and Chrome refuses a message whose named target does not match what the
      receiving window is: *"The target origin provided ('http://127.0.0.1:54601') does not match the recipient
      window's origin."* That sentence, captured from a probe rather than reasoned about, is the whole failure. Both
      replies now go to `'*'` — answers to questions that arrived from the frame itself, which nothing else can ask.
- [x] 21.3 Measured in Chrome after both changes: the mount reports `#diagram-inner svg` present and the loading
      state gone, with `host heard: ui/notifications/size-changed` following — the app running, sizing itself, and
      asking for a tool of ours it will not get answered. Noted rather than fixed: draft restoration needs
      `tools/call`, which we do not serve into frames, and a card drawing its diagram needs none of it.

### 22. Still silent in the person's window, and what would settle it

Their card shows *"answered the question it opens with"* and then nothing — no readiness notice, no handover —
while every probe of mine completes: plain framing, sandboxed framing (`sandbox="allow-scripts"`), and all three
levels nested the way FreeHand then our viewer then an app sit. In each, Chrome hears `ui/initialize`, then
`ui/notifications/initialized`, then the diagram draws. So the handshake is not blocked by depth or by sandboxing
in the cases I can construct, and the remaining difference is inside their host, which I cannot see from here.

- [x] 22.1 Settled by that very history: *"it asked for ui/initialize"* then *"answered the question it opens
      with"* and nothing further. So the app goes quiet after being answered — my answer is the thing it rejects, in
      a host I cannot see from here, while every probe I can build connects fine. Not claimed fixed; worked around.
- [x] 22.2 Worked around rather than diagnosed, which is worth naming as such: the block's text is offered four
      times over the first three seconds instead of betting everything on a readiness notice that may never arrive.
      An app that heard it ignores the rest; one that missed it gets another chance. If the diagram draws after this,
      the reason is still unexplained, and §22.3 stands as the honest record of that.

### 23. Where this leaves things

The framing problems are solved and measured: one process holding six ports (§18), remembered across restarts (§20),
declared to the host so no window refuses what it mounts (§17, §20), and a sandboxed frame that can actually hear
us back once replies stopped naming an origin their opaque windows do not have (§21). What remains is one app whose
handshake completes everywhere I can construct and not inside their host — recorded here rather than tidied over,
because "it works on my probes" is not a claim worth making about somebody else's browser.

### 24. It draws

The person using it reports the mermaid card rendering after the repeated offers (§22.2). Recorded as *it works and
the reason is still unknown*: four chances instead of one notice is a workaround, and until somebody can say which
of the four landed — or that their host drops the first message entirely — §22.1 stands as the honest account rather
than a closed question.

## 25. The file list, and Escape walking back through the bar

- [x] 25.1 The file list moved to the trailing edge (`.tree { order: 2; border-inline-start }`) and starts shut.
      A column of every name in a Space, in front of a document somebody opened to read it, is a decision made on
      their behalf; a folder button on the bar opens it when they want one, and says whether it is open.
- [x] 25.2 Escape undoes the last thing the command bar did — full screen returns to inline, a panel closes,
      Edit returns to View. Implemented as a memory rather than a rule per case: each act records how to take
      itself back, newest first, up to eight deep. Full screen asks again rather than returning to a remembered
      mode, because a remembered mode can be stale and the flip cannot.
- [x] 25.3 Escape inside a field is left alone — there it means leaving the field, and taking the document's
      full-screen state down with it would be surprising. Two tests, both clicking real buttons.

## 26. The skill, told what changed around it

Asked whether the embedded skills needed updating: they did, though not for the reason expected — nothing in them
became false, and a reader was simply never told about Escape, the card's band, or that the file list now opens
shut on the trailing edge.

- [x] 26.1 `skill://rich-media-markdown/references/using-the-view.md` added, following the progressive disclosure
      already there: SKILL.md points at it rather than growing a section nobody reads until they are looking at the
      view. It carries the key table (Escape walking back through the bar, ⌘⇧M to comment, Enter in dialogs),
      what the band's three questions answer, and the advice to read the history before guessing why a card is blank.
- [x] 26.2 Tested by asking for the bytes and the manifest both — a document served but unlisted would fail a host's
      verification, and one listed but absent would too.

# Obex: 3-minute demo video guide

**For the person recording (and any AI assistant helping them).** Everything you need is in this file. You do not need to know how the project works. Read section 1 once, set up with section 2, then follow section 4 line by line.

**Hard limit: 3:00.** Target 2:50. Say the words exactly as written; they are timed for about 150 words per minute.

---

## 1. What Obex is (read this first, 60 seconds)

**One sentence:** Obex is a bouncer for your cloud code. When a developer opens a pull request that changes their cloud setup, Obex checks it, **blocks it if it is dangerous**, explains why in plain English, and **proves its own fix works**.

**Why it matters:** Teams describe their cloud servers and databases in code (called Terraform). One wrong line can leave a database open to the whole internet, and a tired reviewer will miss it. Cloud bills hide in the same lines too.

**The three ideas judges should remember:**
1. **It blocks, not just warns.** The pull request cannot merge while it is risky (the red X on GitHub is the point, not a bug).
2. **It shows the attack path.** Not 40 warnings, but one chain: Internet, load balancer, server, admin role, database.
3. **The AI never decides.** Fixed rules decide block or allow. The AI only explains and drafts a fix, then Obex re-checks the fix with the same rules ("4 problems become 0").

**Words you may hear and what they mean:**
| Word | Plain meaning |
|---|---|
| Pull request (PR) | A proposed change to the code, waiting for review |
| Terraform | Code that describes cloud servers and databases |
| Attack path | The route a hacker could take from the internet to the data |
| Verified fix | A patch that Obex re-tested and confirmed has zero problems |
| Runway | How many months a startup can keep paying its bills |

**Team:** Matrix. **Project name to say out loud:** "Obex" (say it as *OH-bex*).

---

## 2. Setup before you hit record (10 minutes)

**Links (all public, no login needed):**
- Live site: https://preflight-web-fwno.onrender.com
- Demo PR 1 (attack path): https://github.com/Shadab7621/obex-demo/pull/1
- Demo PR 2 (cost): https://github.com/Shadab7621/obex-demo/pull/2
- Demo PR 3 (AI-written code): https://github.com/Shadab7621/obex-demo/pull/3

**Do these in order:**
1. **Wake the server.** Open the live site and click around for a minute. The free server sleeps when idle, and the first load can take 30 seconds. Do this right before recording.
2. **Open 5 browser tabs in this order** and keep them in this order while recording:
   1. Live site landing page (https://preflight-web-fwno.onrender.com), at the very top of the page.
   2. Demo PR 1, scrolled so the **Obex Gatekeeper comment** is visible.
   3. A dashboard run page: from PR 1's comment, click **View Interactive Attack-Path Graph**. Leave that tab open on the result.
   4. Demo PR 2, scrolled to its Obex comment.
   5. Live site **Try it** page (https://preflight-web-fwno.onrender.com/try).
3. **Screen setup:** 1920x1080, browser zoom 110%, bookmarks bar hidden, notifications off (Windows: Focus assist), other apps closed, light mode on the site.
4. **Recorder:** OBS Studio (free) or Windows Game Bar (Win+G). Record the whole screen at 1080p, 30 fps, MP4. Use a headset or a quiet room. Do one test recording of 10 seconds and listen to it.
5. **Mouse:** move slowly. Pause the cursor on whatever you are talking about. Do not wave it around.
6. **Practice twice** with a stopwatch. If you run over 3:00, speak a little faster, do not cut the opening or the closing.

---

## 3. Delivery tips

- **Energy:** sound like you are telling a friend something surprising, not reading a report.
- **Smile on the first line.** It changes your voice.
- **Pauses are good.** Pause for one second after "blocked" and after "four to zero".
- **Do not read numbers like a spreadsheet.** Say "ninety out of a hundred".
- **If you mess up a line,** stop, breathe, and restart that scene. You can cut it later; you cannot fix a rushed take.

---

## 4. The script (shot by shot)

Format: **time**, **what is on screen and what to do**, then **what you say**.

### 0:00 - 0:20 | THE HOOK
**On screen:** Tab 1, landing page. Let the 3D hero animate. Do not scroll yet.

**Say:**
> "Quick question. If one teammate changed a single line of code, and that line quietly gave a stranger on the internet a path to your database... would anyone notice? Most teams wouldn't. That is why we built **Obex**."

### 0:20 - 0:40 | WHAT IT IS
**On screen:** Stay on the landing page. Slowly scroll down a little to the "how it works" steps.

**Say:**
> "Think of Obex as a bouncer for your cloud code. Every time a developer proposes a change, Obex checks it before it merges. It blocks the dangerous ones, explains why in plain English, and then proves its own fix actually works. Let me show you."

### 0:40 - 1:25 | THE BLOCK (the main moment)
**On screen:** Switch to Tab 2 (Demo PR 1). Point at the **BLOCKED 90/100** heading, then slowly move along the attack path graph, then scroll to the "4 -> 0 findings" line.

**Say:**
> "Here's a normal pull request. It adds a web server and a database. Obex ran automatically and **blocked** it. Ninety out of a hundred risk. And look at this: it doesn't just say 'bad'. It shows the exact route a hacker would take. From the internet, through the load balancer, to the server, to an admin role, straight into the user database. Four hops. Obex even tells us the single connection to cut that breaks the whole chain. And this red X? That is the point. This code cannot merge until it is fixed."

*(Pause one second after "cannot merge".)*

### 1:25 - 2:05 | THE FIX (the wow moment)
**On screen:** Switch to Tab 3 (dashboard run page). Show the graph with red nodes. Then **click the "Show verified fix" switch** (near the top right of the graph card). Let the red turn green and the numbers count down. Hold for two seconds.

**Say:**
> "This is the same run on our dashboard. Red is the danger path. Now watch. I switch on the fix. The AI wrote a patch, and then Obex checked that patch with the same rules. Four problems... **zero**. Nothing was deleted: all ten resources are still there. And here is what we are proudest of: **the AI never decides.** Fixed rules decide. The AI only explains and suggests, and a verifier checks its work. So you can trust the verdict."

### 2:05 - 2:30 | NOT JUST SECURITY: MONEY
**On screen:** Switch to Tab 4 (Demo PR 2). Show the Obex comment's **cost table** and the **runway** numbers.

**Say:**
> "It also protects your wallet. This pull request adds a NAT gateway and oversized servers. Obex prices it in rupees, and the verified fix saves about eleven and a half thousand rupees every month. It even shows what the change does to a startup's runway, so a founder sees the cost before they click merge."

### 2:30 - 2:50 | TRY IT LIVE
**On screen:** Switch to Tab 5 (Try it page). Pick **Demo 3** (the AI-written code) from the demo cards, click **Analyse** (it can say "Analysing" for up to 30 seconds), and show the result when it appears.

**Say:**
> "And you can try it yourself, live. This is code written by an AI, with a hard-coded password, an open door for hackers, and a public storage bucket. One click. Blocked. Ninety-three out of a hundred, with a verified fix in seconds."

### 2:50 - 3:00 | THE CLOSE
**On screen:** Back to Tab 1 (landing page), or the Overview page of the live site. Hold still.

**Say:**
> "Obex. It blocks the risky pull request, and proves the fix. We are Team Matrix. Thank you!"

*(Stop speaking at about 2:55. End the recording by 3:00.)*

---

## 5. If something goes wrong

| Problem | What to do |
|---|---|
| The live site is slow or shows "Waking the server" | Wait up to 30 seconds. It will load. Re-record that scene after the site is warm. |
| The Try page takes more than 10 seconds | Switch to Demo 1 or reload once. Cut the waiting in the edit. |
| The "Show verified fix" switch is greyed out or does nothing | Reload the run page, wait for the graph, then click it again. |
| A dashboard link says "not found" | Go back to the PR comment and click "View Interactive Attack-Path Graph" again. Do not use old saved links. |
| The red X on GitHub looks like an error | It is not. It means the merge is blocked. That is the product working. |
| You went over 3:00 | Trim the PR 2 (money) scene to one sentence, not the opening or the closing. |

## 6. After recording

1. Watch the whole video once with sound.
2. Check it is **3:00 or less**, has clear audio, and shows the live site loading successfully.
3. Export as MP4 (1080p).
4. Send the file to Shadab. He will upload it and put the link on the slide and in the Unstop submission.

**Do not show:** any password, any API key, the Render dashboard, or the database. Only use the links in section 2.

# Half Heard: prompts for Claude Code

Use these in order. Prompts 1 and 2 go in the same session. Start a new session for each slice in prompt 3.

## Before you start

Run in WSL:

```bash
mkdir half-heard && cd half-heard && git init
# copy BRIEF.md and PROMPTS.md into this folder

npx skills add https://github.com/mattpocock/skills --skill grilling

# Nexus: needs Node.js 22 or newer
curl -fsSL https://nexus.fireworks.ai/install.sh | bash
nexus login
nexus auto --providers fireworks   # open models only
nexus claude
```

Open a new Claude Code session in this folder, then check:

- `/model` shows **Nexus Auto**
- `/mcp` shows the Hackathon Playbook server as connected
- typing `/grilling` finds the skill

If the playbook server is missing:

```bash
claude mcp add --transport http hackathon-playbook https://thehackathonplaybook.dev/api/mcp
```

Keep plan mode off while grilling. It makes the agent rush to a plan when you want questions.

---

## Prompt 1: grill me first

```
/grilling

Grill me on the project in BRIEF.md. Read the whole file first.

Before your first round, use the Hackathon Playbook MCP server:
- call list_topics to see what it covers
- read the Validation and Execution pages with get_page
Use them to find weak spots in the brief. If the playbook and BRIEF.md disagree, make that a question for me.

Rules for this session:
- Start with "Open decisions" in BRIEF.md, then anything the brief assumes without saying so.
- Look up facts yourself, such as API limits, audio formats and current model names. Ask me only for decisions.
- Don't reopen these: the name, the user, the demo path, the Indie track, open-weight models only, and the "Not building" list. If you think one of them will sink the project, say so once and give the reason.
- The voice question depends on a test. Don't make me guess. Agree with me how we will judge the test.
- If an answer adds work, tell me what we cut to pay for it.
- Use plain, simple English.

Don't write code or create files yet. When nothing is left to ask, summarise every decision in a short list and wait for me to say "confirmed".
```

Answer by number, such as "1 yes, 2 option B, 3 no because...". If you don't know, say so. If you agree with everything, slow down, because you aren't deciding anything.

---

## Prompt 2: save the decisions and make the tickets

Send this in the same session, after you say "confirmed".

```
Confirmed. Now save what we agreed. Still no app code.

1. Update BRIEF.md with our decisions. Remove each answered item from "Open decisions". Show me the changes.
2. Create CLAUDE.md, under 60 lines: what the project is, the commands, the rules from BRIEF.md that are easy to break, and "BRIEF.md is the source of truth".
3. Create one file per slice in docs/tickets/, such as 00-voice-test.md. Each one has:
   - what the user can do when it is finished
   - what it depends on
   - a checklist I can test by hand
   - its time limit
   - what is out of scope
   - Status: todo
4. Use search_playbook and get_checklist from the Hackathon Playbook MCP server to check the tickets against its advice on execution and submission. Tell me what we missed. Don't add features because of it.
5. Create docs/nexus-log.md with the headings described in BRIEF.md.

Stop there and show me the ticket list in order.
```

---

## Prompt 3: build one slice

Start a new session each time. Change only the ticket name.

```
Work on one ticket only: docs/tickets/00-voice-test.md

1. Read CLAUDE.md, BRIEF.md and that ticket. Check that the tickets it depends on are done.
2. Use search_playbook on the Hackathon Playbook MCP server for advice on this kind of task. Tell me in up to 3 bullets what applies. If nothing does, say so and move on.
3. If the ticket has a decision only I can make, use the grilling skill on that decision alone. If not, skip this.
4. Show me a short plan: what you will build, how I will test it, and the riskiest part. Wait for my OK.
5. Build the smallest version that passes the checklist. Read the official docs before you use an API. Don't guess endpoints or model names.
6. Run it for real. Show me the actual result, including failures. Never use fake data to make a check pass without telling me.
7. Give me the exact steps to test it myself, then wait.
8. After I say it works: tick the checklist, set Status to done, add a line to docs/nexus-log.md, and commit.

Don't start the next ticket. If you pass the time limit or stay stuck for 30 minutes, stop and offer me a smaller version.
```

Slice 0 needs your ears. Claude Code can check that an audio file exists, but you must decide whether it sounds natural.

---

## Prompt 4: check before the freeze

Use this on Saturday, before 6 PM.

```
Feature freeze check. Don't add anything.

Read BRIEF.md and every ticket. Run the full demo path from start to finish and report what happened at each step. Then use get_checklist on the Hackathon Playbook MCP server for the execution and submission phases, and compare it with what we have.

Give me three lists: broken, missing for submission, and safe to cut. Order each by how much a judge would notice. Wait for me to choose.
```

---

## Prompt 5: package it

Use this on Sunday.

```
Help me package Half Heard for submission.

Read BRIEF.md, docs/nexus-log.md and the code. Use get_page on the Hackathon Playbook MCP server for the Submission page. Where its advice assumes Devpost, follow "Submission needs" in BRIEF.md instead, because we submit on HackerSquad.

Write:
1. README.md: what it is, a link to try, how it works, how to run it, how Nexus was used, limits and credits.
2. docs/submission.md: the project overview, and a list of every item I still need to upload.
3. docs/video-script.md: about 90 seconds, following the demo path in BRIEF.md.

Use only things that really happened in this build. Where you need a test result or an example from me, leave a clear [FILL IN] and list them all at the end.
```

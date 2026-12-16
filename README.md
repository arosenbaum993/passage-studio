# Passage Studio

Build passage-based practice with technology-enhanced items and share it with students as a single link. Inspired by teacher.dev's PassageProof, extended with Georgia Milestones-style item types.

**Live:** https://arosenbaum993.github.io/passage-studio/

## Auto-built passage questions
Paste the correct passage and click Create. Mistakes are planted automatically (spelling, usage, grammar, syntax, punctuation & capitals) and each paragraph becomes a Milestones-style question: drop-downs in the text, underlined parts to select, or find-and-fix typing. Students see one document with the questions inside the passage. Teachers can change any paragraph's question type, edit mistakes and drop-down choices, or Rebuild.

## Item types
- **Drop-down** (inline choice): `{{correct|wrong|wrong}}`
- **Hot text**: `[[selectable]]`, `[[*correct]]`
- **Drag: put in order**
- **Drag: sort into groups** (with optional distractors)
- **Drag: match pairs** (with optional extra cards)
- **Find and fix** (PassageProof-style proofreading): `{{wrong=>right}}`

Each item can be tagged with a GSE standard, DOK, and point value.

## How it works
- **No backend.** Teacher sets save in the browser (localStorage), with Export/Import for backup.
- **Share** packs the whole set into the link (compressed into the URL hash).
- Students finish and get a **results code**. Paste the codes on the set's Results page for a score table, item analysis (lowest first), a standards rollup, and a CSV download.
- Codes are scored against the exact version each student took.
- Answers travel inside the link, so this is for practice, not secure testing.

## Files
- `index.html` + `js/teacher.js`: library, editor, share, answer key, results
- `activity.html` + `js/student.js`: student page
- `js/core.js`: data model, parsing, scoring, encoding
- `js/render.js`: item interactions shared by student page and editor preview

Plain HTML/CSS/JS modules, no build step. Built for McIntosh County Schools by Alicia Rosenbaum.

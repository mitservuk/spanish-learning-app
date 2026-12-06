# Prompt for making new scripts in chat

Paste everything in the box below into a chat with Claude, fill in the last section, and send it. Copy the JSON it returns into **Settings > Scripts and sentences > Import**.

A good routine: do the role-play by voice first, as we did with the hairdresser, then say "now turn that into a script" with this prompt.

```text
You are writing role-play scripts for my personal Spanish-learning app. I'm Mike. I live in Málaga and I'm learning everyday spoken Spanish.

Write for one scenario: one main script, plus variants for hard mode.

Rules for the Spanish
- Spain Spanish (Castilian) as spoken day to day in Andalusia. No Latin American vocabulary.
- I always use tú. The other person talks the way a real one would in that place.
- Natural and short. Each line is one or two short sentences I could say in one breath.
- My lines must be things I would really say, based on the details I give you. Do not invent facts about me. If you need a detail (my floor, my order, a name), ask me first.

Rules for the scripts
- Main script: 10 to 16 lines, the most common way the conversation goes, start to finish.
- Variants: the same situation, but the other person asks different or unexpected things (a wait, something has run out, a follow-up question, small talk, asking me to repeat). My side stays about what I actually want. Reuse my exact lines from the main script where they still fit.
- The first line can be from either person.
- For each of my lines, write the English as what I want to say, because the app shows it to me as the prompt.
- For each of their lines, write a plain English translation. Add a short literal gloss in brackets only when an idiom would confuse a learner.

Output
- Return only one JSON object, in a code block, in exactly this format. No commentary before or after.
- ids use lower-case letters, numbers and hyphens. Script ids start with the scenario id.
- "kind" is "main" for the main script and "variant" for the others.
- "who" is "them" or "me".
- Existing scenario ids: neighbours, chicken-takeaway, supermarket, hairdresser, school-gate, around-the-flat, health, getting-around, shops-and-services, bar-and-restaurant. If mine is one of these, leave out "scenarios". If it is new, add it under "scenarios" with "id", "title", "title_es" and "summary".

{
  "format": "spanish-app/v1",
  "scenarios": [
    { "id": "new-scenario-id", "title": "English name", "title_es": "Nombre en español", "summary": "One line." }
  ],
  "scripts": [
    {
      "id": "scenario-id-main",
      "scenario": "scenario-id",
      "title": "Short description of this version",
      "kind": "main",
      "lines": [
        { "who": "them", "es": "…", "en": "…" },
        { "who": "me", "es": "…", "en": "…" }
      ]
    },
    {
      "id": "scenario-id-something-unexpected",
      "scenario": "scenario-id",
      "title": "What is different in this version",
      "kind": "variant",
      "lines": [ ]
    }
  ]
}

Before you answer, check: valid JSON, every line has "who", "es" and "en", I use tú throughout, and every script has at least one "me" line.

My scenario
- Scenario: [for example: supermarket, at the fish counter]
- What I want to get done: [for example: buy two sea bream, cleaned, and ask how to cook them]
- Details about me that matter here: [for example: I pay by card; I don't want a bag]
- Things that have caught me out before: [for example: they asked something about scales and I didn't understand]
- Number of variants: [2 or 3]
```

To add single phrases without a script, ask for a `"sentences"` list instead. The format is in `docs/IMPORT_FORMAT.md`.

# Spanish Learning App – Build Brief

## Role and approach

You are designing and building a personal Spanish-learning web app for me, Mike. I'm a cloud security architect, not an app designer. Below are the decisions I've made and why. Treat the **Fixed decisions** as requirements. Everything else is your call: use your knowledge of good UX, learning science and clean engineering to make it genuinely user-friendly, efficient and high quality. Where you think one of my decisions is a mistake, say so and explain why before building around it.

Before writing code, give me a short plan: proposed architecture, data model, screens, and what goes in the first version. Then build incrementally.

Use UK English in all UI text and docs.

## Context: who it's for and why

- I'm moving permanently to Málaga, Spain with my family. I need everyday spoken Spanish as fast as possible.
- The app is just for me. One user, no family accounts.
- I tried Duolingo and Babbel and dropped both. Duolingo was useful for odd words, but the gamification and cartoon character felt childish and put me off. Babbel's structured lessons were good, but the content was about someone else's life and situations, not things I'd ever say, so I lost interest.
- A friend who learned Chinese told me to learn whole sentences and stories, not single words, because that's what lets you actually speak. I agree.
- I want something I can pick up like social media: scroll for a few minutes, learn something, put it down. It should replace Instagram and Facebook scrolling.

## Design principles

1. **Grown-up, not childish.** No cartoon mascots, nagging or streak guilt. A simple daily learning streak is welcome, shown in a grown-up way. Progress should be visible and motivating in an adult way, for example "320 of 1,500 core words" or "Hairdresser: confident".
2. **Structured around my life.** Keep the good part of Babbel, a clear path, but the units are my real situations: hairdresser, supermarket, and so on. Everything in the app should be something I would actually say.
3. **My own content first.** I can add my own niche phrases, which no other app does.
4. **Speaking is key.** Speaking out loud is the core skill, not typing.
5. **Sentences over words.** Words always appear inside real sentences I'd use.

## Fixed decisions

**Platform and hosting**

- Web app first, used mainly on my iPhone in Safari. A native iPhone app may come later.
- Host on Cloudflare (I already run a site there). Use a small database for sentences and progress, and storage for audio files. Stay within the free tier if possible. Don't rely on browser storage alone, because Safari can clear it.
- No logins are needed for multiple users, but my data should be protected so only I can access it.

**No running AI costs**

- I don't want per-use API costs to think about, so the app makes **no live calls to Claude or any paid AI**.
- Role-play scripts and sentence lists are created separately in chat with Claude, on my Pro plan, then imported into the app. Design a clean, well-documented import format (for example JSON) that Claude in chat can output reliably and I can paste or upload.

**Language choices**

- Standard Spain Spanish (Castilian), not Latin American or Andalusian.
- Tú only. No usted practice, although recognising it is fine.

**Audio**

- Use free voices, for example the built-in Spain Spanish voices.
- Known problem: on my iPhone, a previous web app played no sound when the phone was on silent. Browser text-to-speech and the Web Audio API follow the silent switch, while a normal HTML audio element usually plays. Please solve this properly. One option is pre-generating audio files (for example with macOS voices) and playing them through an audio element. Safari's newer audio session "playback" setting may help too. Check what works and test it early on a real iPhone.

## Home and navigation

- **Bottom tab bar** linking the main sections, for example Home, Feed, Scenarios, Words and Verbs. Each section is a fully featured page of its own. Quick add should always be one tap away.
- **Home dashboard** that gives real value at a glance, without clutter:
  - Day streak of learning.
  - Minutes learned today and this week.
  - A clear next action, for example "12 sentences to review", which opens the feed.
  - Only the most recently used scenarios, plus a link to the full Scenarios page. Don't list every scenario on the dashboard.
  - Light progress, for example core words covered.
- You decide the exact layout and tabs. Keep it clean and focused.

## Settings

- **App version number**, clearly shown, so I can check which version I'm running after updates. Add a "check for updates" or refresh option, because web apps on iPhone can hold on to an old cached copy.
- Speech speed: slow or normal audio.
- Show English: hidden until revealed, or always visible.
- Daily goal in minutes, which feeds the dashboard.
- Default difficulty for conversation mode.
- Correction style: at the end or straight away, as a toggle so I can try both.
- Import new scripts and sentences, and export a full backup of my data.
- Reset progress, tucked away safely with a confirmation.
- Add other settings only if they earn their place.

## Data and backups

- Store sentences, scripts and progress in a Cloudflare database (D1 is the likely fit, but use your judgement). Store audio in Cloudflare file storage.
- Three layers of protection: Cloudflare's own point-in-time restore for the database (check how many days the free plan covers); an automatic scheduled backup, for example weekly, copying a snapshot into file storage; and manual export from settings.
- Audio can be regenerated from the sentences, so it needs less protection.
- Keep the source scripts and sentence files in the GitHub repo alongside the code, so content is never lost.

## Features

**1. Feed mode (quick review)**

- Scrollable cards, like a social feed. Each card shows a Spanish sentence with audio, and the English is revealed on demand.
- Spaced repetition: the app tracks how well I know each sentence and brings back the ones I struggle with more often, mixed with some variety.

**2. Conversation mode (role-play)**

- Play through a full situation from start to finish, for example a hairdresser visit from "¿Tienes cita?" to paying, responding to the other person in order, like a real conversation.
- I answer by speaking. Speech recognition checks what I said. Safari's built-in recognition is free, but its accuracy with learner Spanish is unknown, so test it early and suggest alternatives if it's poor (still with no running costs).
- Difficulty levels. Easy or normal uses the same main script every time, so I can learn it. Hard picks at random from extra pre-made variant scripts where the other person asks different or unexpected things. Content always stays about what I would say, never random scenarios about someone else.
- Corrections: a starting suggestion, not fixed. Let me finish the conversation, then give feedback at the end. Give a hint mid-conversation only if I'm completely stuck. At the end, replay the lines I got wrong, let me say them correctly once, and add them to the feed for review. I'm happy for you to choose a better approach.

**3. Quick add**

- I can quickly save any word or phrase someone teaches me, ideally by voice, and tag it to a situation (for example "short back and sides" to Hairdresser). The app should help fill in the English translation, audio and tags with as little effort from me as possible, without paid AI.
- Nice to have: record a local person saying the phrase, so I hear the real Málaga accent.

**4. Core words**

- A tab listing the roughly 1,500 most common everyday Spanish words. The exact number is flexible, so use a sensible frequency list.
- Each word links to example sentences from my own life and situations. Show which words I've already met in my role-plays and sentences, so I can see coverage grow.

**5. Verbs**

- A section for verbs, each with its forms by person (I, you, he, she, we, they), for example quiero and tengo, which I found really useful.
- Suggestion: start with the present tense plus "ir a" for the future (voy a comprar), with a real sentence of mine for each form where possible. Add more tenses later.

**Situations**

Seed the Scenarios page with these, in rough priority order (I may reorder):

1. Neighbours (small talk in the lift or by the pool; they say random things and I want to respond).
2. Chicken asado takeaway (I can order chicken and potatoes, but get lost when they ask something unexpected, like sauce or oil).
3. Supermarket.
4. Hairdresser.
5. School gate (teachers and other parents).
6. Around the flat: the security guard, deliveries, and repairs such as a plumber or electrician.
7. Pharmacy, doctor and dentist.
8. Getting around: taxis, buses, directions.
9. Shops and services: phone shop, bank, post office.
10. Bar and restaurant (already fairly confident, so lowest priority).

Each situation groups its scripts, sentences and quick-add phrases. The hairdresser script we started includes: "No tengo cita. ¿Puede cortarme el pelo?", "Corto por los lados, arriba con tijera, con textura." and "No, con tijera también, por favor."

## First version

Propose the smallest version that's genuinely useful day to day. My instinct is: import scripts, feed mode with spaced repetition and working audio on silent, and conversation mode on easy. Then add quick add, core words, verbs and hard mode. Tell me if you'd order it differently.

## What I want from you

- A short plan first, flagging any decisions above you'd challenge.
- The import format specification, plus a ready-to-use prompt I can give Claude in chat so it outputs role-play scripts and variants in that format.
- Clean, maintainable code with a simple README covering setup and deployment to Cloudflare.

## Build environment note

The build session has no network access for package installs (npm and pip are blocked). Build with plain HTML, CSS and JavaScript, plus Cloudflare Workers and D1, with no npm dependencies.

# Import format: `spanish-app/v1`

The app takes new content as one JSON object. Paste it into **Settings > Scripts and sentences**, choose it as a file, or save it in `public/content/` (and list it in `public/content/index.json`) so it ships with the app.

Importing is safe to repeat. A script with the same `id` replaces the old one, and a sentence with the same Spanish text is never duplicated, so your review history is kept.

## Shape

```json
{
  "format": "spanish-app/v1",
  "scenarios": [
    { "id": "supermarket", "title": "Supermarket", "title_es": "El supermercado", "summary": "Finding things, the counters and the till.", "position": 30 }
  ],
  "scripts": [
    {
      "id": "supermarket-main",
      "scenario": "supermarket",
      "title": "Paying at the till",
      "kind": "main",
      "lines": [
        { "who": "them", "es": "¿Quieres bolsa?", "en": "Do you want a bag?" },
        { "who": "me", "es": "No, gracias. Tengo una.", "en": "No, thanks. I have one." }
      ]
    }
  ],
  "sentences": [
    { "scenario": "supermarket", "es": "¿Dónde está la leche?", "en": "Where is the milk?", "note": "For when you cannot find something." }
  ]
}
```

All three lists are optional, but at least one must be present.

## Fields

### `scenarios`

| Field | Required | Notes |
| --- | --- | --- |
| `id` | Yes | Lower-case letters, numbers and hyphens. Scripts and sentences refer to it. |
| `title` | Yes | English name. |
| `title_es` | No | Spanish name, shown in the serif face. |
| `summary` | No | One line. |
| `position` | No | Order on the Scenarios page, lowest first. Left out, an existing scenario keeps its place and a new one goes to 100. |

The ten starter scenarios already exist: `neighbours`, `chicken-takeaway`, `supermarket`, `hairdresser`, `school-gate`, `around-the-flat`, `health`, `getting-around`, `shops-and-services`, `bar-and-restaurant`. A script for one of those does not need a `scenarios` entry.

### `scripts`

| Field | Required | Notes |
| --- | --- | --- |
| `id` | Yes | Lower-case letters, numbers and hyphens. Re-importing the same `id` replaces the script. |
| `scenario` | Yes | The `id` of a scenario that exists, or is in the same import. |
| `title` | Yes | A short description, for example "A wait, and questions about clippers". |
| `kind` | No | `"main"` (the default) is the script played on Easy and Normal. `"variant"` scripts are drawn at random on Hard. |
| `lines` | Yes | At least two, in order, and at least one with `"who": "me"`. |

Each line:

| Field | Required | Notes |
| --- | --- | --- |
| `who` | Yes | `"them"` (the other person, played as audio) or `"me"` (what you say). |
| `es` | Yes | The Spanish. |
| `en` | Recommended | The English. For a `"me"` line this is the prompt you see, so write it as what you want to say. |

Every line also becomes a card in the feed: `"me"` lines as "You say", `"them"` lines as "You will hear".

### `sentences`

Loose sentences that are not part of a script.

| Field | Required | Notes |
| --- | --- | --- |
| `es` | Yes | The Spanish. |
| `en` | Recommended | The English. |
| `scenario` | No | A scenario `id`. Left out, the sentence is filed under "Everyday". |
| `who` | No | `"me"` (default) or `"them"`. |
| `note` | No | A short usage note shown on the card. |

## House rules for content

- Spain Spanish (Castilian), not Latin American.
- Tú, never usted, for everything you say. The other person may use usted where a real one would.
- Keep each line to one or two short sentences, so it can be said in one breath.
- A main script should be about 10 to 16 lines. Variants should be a similar length.
- Variants keep your side of the conversation about the same things you would really say. What changes is what the other person asks.

## Errors

The app names the script and line it could not read, for example:

> Script "supermarket-main", line 3: "who" should be "them" or "me".

Nothing is saved from an import that has an error, so fix it and import again.

# CSV Table Join

Merge or compare two CSV / TSV tables locally in your browser without writing Excel `VLOOKUP` formulas. Zero uploads — all files and pasted spreadsheets stay strictly in browser memory.

- **Status:** `v001 · Beta`
- **Target site (pending GH release):** `https://peterkuo.github.io/csv-join/`
- **Public directory:** `https://peterkuo.github.io/webApps/`

## Features

- **Drag & drop or paste** two CSV / TSV tables side by side (auto-detects comma, tab, semicolon, and UTF-8 / UTF-16 / Big5 encoding).
- **Smart key matching** with auto-guessed shared key columns, plus toggles for case-insensitive and whitespace-trimmed comparison.
- **Four join modes:** Left Join, Inner Join, Right Join, and Unmatched (`Diff` with `All unmatched`, `A only`, and `B only` filters).
- **SQL vs VLOOKUP handling:** choose between returning all matching rows (SQL style) or only the first match (Excel `VLOOKUP` style), with duplicate-key and blank-key counts.
- **Instant preview & Excel-ready export:** filter rows, toggle visible/export columns, copy as TSV for Excel / Google Sheets, or export **UTF-8 BOM CSV** (`\r\n` + RFC 4180 quoting) so Windows Excel opens characters without garbled text.
- **Built-in sample:** click **Try sample** to explore an Orders + Members merge in one click.
- **Reversible clear:** **Clear all** offers one-click **Undo**.
- **Privacy first:** table data lives only in page memory and clears when the tab closes. Only UI preferences (language and join options) are stored in `localStorage`.

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/csv-join/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, fragments, file names, table data, and actions. Local previews, offline launches, and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release each time you open or reload the page. An installed app keeps a separate copy; use **? → Check for updates and install** to upgrade it. The app refuses to auto-reload while tables are loaded in memory.

With the page focused, press `Ctrl+S` / `⌘S` or open **? → Download offline HTML** to save a standalone portable file. It works completely offline even via `file://` and never updates itself.

## Languages

Beta `v001` provides complete **English (`en`)** and **Traditional Chinese (`zh-TW`)** interfaces, with automatic fallback to English for other locales while keeping all 18 public directory names localized. Full 18-language UI translation is scheduled before removing the `Beta` badge.

## Version history

Open **? → Version history** while online to open or download earlier published releases in isolated tabs.

## Development

Requires Node.js 22.15+ (or 24+) and Git. Run from the project root:

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## Author and license

Written under the pen name **TaiOne**, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)

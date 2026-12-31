# PGN Tools

[![GitHub Workflow Status](https://github.com/mliebelt/pgn-tools/actions/workflows/nodejs.yml/badge.svg)](https://github.com/mliebelt/pgn-tools/actions)
[![GitHub package.json version](https://img.shields.io/github/package-json/v/mliebelt/pgn-tools?color=33aa33&label=Version&logo=npm)](https://www.npmjs.com/package/@mliebelt/pgn-tools)
[![npm](https://img.shields.io/npm/dm/@mliebelt/pgn-tools?label=Downloads&logo=npm)](https://www.npmjs.com/package/@mliebelt/pgn-tools)
[![GitHub](https://img.shields.io/github/license/mliebelt/pgn-tools?label=License)](https://github.com/mliebelt/pgn-tools/blob/main/LICENSE)
[![Libraries.io dependency status for GitHub repo](https://img.shields.io/librariesio/github/mliebelt/pgn-tools)](https://libraries.io/npm/@mliebelt%2Fpgn-tools)

Collection of useful functions / commands that combine different functions from pgn-parser, pgn-reader, pgn-writer.

## Goals

I have developed over years many different tools in the context of PGN, but combining them is not always easy. I don't want to have additional dependencies, so I want to have a collection of small functions that can be used in different projects.

So the pgn-tools will do the following:

* Provide Javascript/Typescript functions that can be used in any project.
* Provide a command line tool that can be used in any shell.
* Provide useful subcommands with different options per subcommand.
* Have an understandable API with good naming. Each part of functionality should go into different files, where each file includes sufficient information what to expect here.

To allow that, we have to define for which parts we use which words.

* `parse`: Read the game from a string/file, and return the parse tree as computed by `pgn-parser`. No additional validation/checking/... is done here. This will be much faster than the other option. All exported functions of `pgn-parser` are exported without a change.
* `read`: Parse the game as usual, but validate the moves by the `pgn-reader`. You will get at the end a validated game, with additional information computed during that validation. It will of course more costly than only parsing. All input is read from files synchronously, because all tool functionality should be used in scripts (locally), and not in the browser.

## Current Implementation

The current implementation is very early, but I want to provide some overview of what was already achieved, and what will be next.

* `readFile`: Sufficiently well implemented, should be usable directly by other commands then.
* `sort(games, options?)`: Returns a sorted copy of the games, by date ascending by default. Use `sortTags` (for example `["Event", "Round"]`) instead of the default key, `sortByEcoCode: true` to compare the ECO tag first, and `orderAscending: false` for descending order. A missing tag sorts after a present one in both directions. Unknown values count as missing: empty values, `?` (also `????.??.??` and `??:??:??`), `-` in `Round`, `WhiteTitle`, `BlackTitle`, `WhiteNA` and `BlackNA`, and unrated Elo values (`-` or zero in `WhiteElo` and `BlackElo`). Zero in other numeric tags and `-` in other tags (for example `TimeControl`) remain values. Partial dates in `Date`, `EventDate` and `UTCDate` are sorted by their known part, after the more exact dates in both directions: `2023.??.??` comes after all dates known to be in 2023, and before (descending: after) those of 2024. Games with equal keys keep their input order.
* `strip`: Removes variations, comments, NAGs and tags (options `novariants`, `nocomments`, `nonags`, `noannotations`, `notags`, `keepTags`, `all`), in the main line and in all variations. Returns changed copies. For example, `strip(games, { keepTags: ["White", "Black"] })` keeps the players and `Result`. The list `["7r"]` keeps the Seven Tag Roster and `[]` keeps only `Result`. The options `keepTags` and `notags` are mutually exclusive.
* `write`: Writes games as PGN. Mapped games (see `readFiles` with `mapInput`) are written one file per original file, all games of a file into the same file. Options: `dir` (output directory, default: directory of the original file), `prefix` and `suffix` (added to the file name: `<prefix><name><suffix>.pgn`), `toFile: false` (return the PGN strings instead of writing), `nags` (how to write NAGs, values as for `--nags` below). Without `dir`, `prefix` and `suffix`, the original files are overwritten.

## Command Line

The command line tool is `pgn-tools <command> [options] [files...]` (Node.js 22.12 or newer). Every command reads the given files, or stdin if no files are given, and writes to stdout, so commands can be chained with pipes. Help: `-h`, `--help` or `-?` (quote it in zsh: `'-?'`), for the tool and for each command.

| Command | What it does | Options |
|---|---|---|
| `parse` | Writes the games as JSON (parse tree of pgn-parser), one array with all games. | `-p, --pretty`: indent the JSON. `-m, --map`: object from file name to games. |
| `format` | Writes the games again as normalised PGN. | `-d, --dir <dir>`, `--prefix <prefix>`, `--suffix <suffix>`: write files (`<dir>/<prefix><name><suffix>.pgn`) instead of stdout. `-i, --in-place`: overwrite the original files. `--nags <style>`: how to write NAGs, see below. |
| `strip` | Removes parts of the games and writes them as PGN. Without options: `--all`. | `--novariants`, `--nocomments` (also `[%...]` commands and the game comment), `--nonags`, `--notags` (remove all tags but `Result`), `--tags <a,b>` (remove the named tags), `--keep-tags <a,b>` (keep the named tags), `--all` (remove variations, comments and NAGs). Output options and `--nags` as for `format`. Using `--nags` is a usage error if all NAGs are removed. |

Use at most one of `--notags`, `--tags` and `--keep-tags`. All three keep `Result` for the game termination marker. With `--keep-tags`, give one or more comma-separated names. Names are case-sensitive. The shorthand `7r` stands for the Seven Tag Roster (`Event`, `Site`, `Date`, `Round`, `White`, `Black`, `Result`) and can be combined with other names. Missing tags are not added. Add `--all` to strip annotations and variations as well.

Games that do not start from the normal starting position need the tags `SetUp` and `FEN` to be replayed. They are not part of the Seven Tag Roster, so name them as well: `--keep-tags 7r,SetUp,FEN`. `--notags` always removes them, use `--keep-tags SetUp,FEN` instead.

Values of `--nags` (the option `nags` of `pgn-writer`). NAGs without a symbol in the chosen style are written as `$<number>`:

| Value | How NAGs are written |
|---|---|
| `lichess` (default) | The symbols used by Lichess and pgn-viewer: `e4!`, `Nf3 ⩲`. |
| `core` | Only the six of the PGN specification as symbols: `!`, `?`, `!!`, `??`, `!?`, `?!`. |
| `all` | All symbols that `pgn-parser` reads. |
| `standard` | Always `$<number>`: `e4 $1` (export format of the PGN specification). |

Examples:

```
pgn-tools parse --pretty game1.pgn
pgn-tools format games/*.pgn --dir normalised
pgn-tools format --nags standard game1.pgn
cat game1.pgn | pgn-tools format | pgn-tools parse
pgn-tools strip --nocomments --nonags --suffix -clean games/*.pgn
pgn-tools strip --keep-tags White,Black game1.pgn
pgn-tools strip --keep-tags 7r,WhiteElo,BlackElo --all game1.pgn
```

Exit codes: `0` ok, `1` invalid games (parse errors are reported on stderr with file, line and column; the other files are still processed), `2` usage or read error.

## Development

To call the command line tool locally:

1. `npm install` to have everything available.
2. `npm run build`: the binary `bin/pgn-tools.js` starts the bundle `lib/cli.mjs`.
3. Call it in the root of the repository: `node bin/pgn-tools.js parse game1.pgn`, or run `npm link` once and use `pgn-tools parse game1.pgn`.

The tests (`npm test`) call the CLI mostly in process (`run()` in `src/cli.ts`). The tests of the binary itself need the build, and are skipped without it.

import {MappedParseTrees, ParseResult, WriteOptions} from "./types";
import {ParseTree} from "@mliebelt/pgn-parser";
import { writeGame, type PgnWriterConfiguration } from "@mliebelt/pgn-writer"
import { mkdirSync, writeFileSync } from 'fs'
import { basename, dirname, extname, join } from 'path'

/**
 * Writes games as PGN, either to files or to strings.
 * @param games - the games to write. To write to files, the games have to be mapped to files (see `readFiles` with `mapInput`).
 * @param options - options for writing the games.
 *   - `toFile` - if true (default), writes one file per mapped file. All games of a file are written to the same file.
 *   - `dir` - directory to write the files to. Default is the directory of the original file.
 *   - `prefix` - prefix for the file name, e.g. `new-` writes `game.pgn` to `new-game.pgn`.
 *   - `suffix` - suffix for the file name (before the extension), e.g. `-new` writes `game.pgn` to `game-new.pgn`.
 *   - `nags` - how NAGs are written (option of pgn-writer): `lichess` (default), `core`, `all` or `standard` (always `$<number>`).
 *   Without `dir`, `prefix` and `suffix`, the original files are overwritten.
 * @returns if `toFile` is true: the paths of the written files.
 *   If `toFile` is false: the PGN as string, per game (for a list of games) or per file (for mapped games).
 */
export function write(games: ParseTree[], options: WriteOptions & {toFile: false}): string[]
export function write(games: MappedParseTrees, options: WriteOptions & {toFile: false}): Map<string, string>
export function write(games: ParseResult, options?: WriteOptions): string[]
export function write(games: ParseResult, options: WriteOptions = {}): string[] | Map<string, string> {
    const toFile = options.toFile ?? true
    if (Array.isArray(games)) {
        if (toFile) {
            console.error("You have to map games to files if you want to write them to a file. Aborting.")
            return []
        }
        return games.map(game => writeGame(game, writerConfiguration(options)))
    }

    const result = new Map<string, string>()
    for (const [file, fileGames] of games) {
        result.set(file, writeGames(fileGames, options))
    }
    if (!toFile) {
        return result
    }

    const written: string[] = []
    for (const [file, content] of result) {
        const target = targetFile(file, options)
        mkdirSync(dirname(target), { recursive: true })
        writeFileSync(target, content)
        written.push(target)
    }
    return written
}

/**
 * Writes all games of one file, separated by an empty line, ending with a newline.
 */
function writeGames(games: ParseTree[], options: WriteOptions): string {
    return games.map(game => writeGame(game, writerConfiguration(options))).join("\n\n") + "\n"
}

/** The options that are passed on to pgn-writer. */
function writerConfiguration(options: WriteOptions): PgnWriterConfiguration {
    return options.nags ? { nags: options.nags } : {}
}

/**
 * Computes the file name to write to: `<dir>/<prefix><name><suffix><ext>`.
 * Without extension in the original file name, `.pgn` is used.
 */
function targetFile(file: string, options: WriteOptions): string {
    const ext = extname(file) || ".pgn"
    const name = basename(file, extname(file))
    const dir = options.dir ?? dirname(file)
    return join(dir, `${options.prefix ?? ""}${name}${options.suffix ?? ""}${ext}`)
}

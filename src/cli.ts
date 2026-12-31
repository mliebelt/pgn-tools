import { Command, CommanderError, Option } from 'commander'
import { parseGames, ParseTree } from '@mliebelt/pgn-parser'
import type { ConfigurationNagsValues } from '@mliebelt/pgn-writer'
import { readFileSync } from 'fs'
import { readFiles } from './pgn-tools'
import { write } from './write'
import { strip } from './strip'
import { MappedParseTrees, StripOptions } from './types'

/**
 * Command line interface of pgn-tools: `pgn-tools <command> [options] [files...]`.
 *
 * Every command reads the given files, or stdin if no files are given, and writes to stdout by default,
 * so commands can be chained with pipes.
 *
 * Exit codes: 0 ok, 1 invalid games (parse errors), 2 usage or read error.
 */

export const EXIT_OK = 0
export const EXIT_INVALID = 1
export const EXIT_USAGE = 2

/** Everything the CLI needs from the outside, so it can be replaced in tests. */
export type CliIO = {
    stdout: (text: string) => void
    stderr: (text: string) => void
    readStdin: () => string
}

const defaultIO: CliIO = {
    stdout: text => process.stdout.write(text),
    stderr: text => process.stderr.write(text),
    readStdin: () => readFileSync(0, 'utf8'),
}

/** An input: name of the file (or `-` for stdin) and its content. */
type Input = { name: string, content: string }

/** Games of one input, or undefined if the input could not be parsed. */
type ParsedInput = { name: string, games?: ParseTree[] }

class UsageError extends Error {}

/**
 * Values of the option `--nags`. pgn-writer only exports the type, so the values are listed here.
 * The `Record` ensures that the build fails if the list and the type of pgn-writer differ.
 */
const NAGS_VALUES = Object.keys({
    lichess: true, core: true, all: true, standard: true,
} satisfies Record<ConfigurationNagsValues, true>)

type OutputOptions = { dir?: string, prefix?: string, suffix?: string, inPlace?: boolean, nags?: ConfigurationNagsValues }

type StripCliOptions = { novariants?: boolean, nocomments?: boolean, nonags?: boolean, notags?: boolean, tags?: string, keepTags?: string, all?: boolean }

function tagNames(names?: string) {
    return names?.split(',').map(t => t.trim()).filter(t => t)
}

/**
 * Runs the CLI with the given arguments (without `node` and the script name).
 * @returns the exit code
 */
export async function run(argv: string[], io: CliIO = defaultIO): Promise<number> {
    let exitCode = EXIT_OK
    const setExit = (code: number) => { exitCode = Math.max(exitCode, code) }

    const program = new Command('pgn-tools')
        .description('Tools to work with PGN files. Reads the given files, or stdin if none are given, and writes to stdout.')
        .helpOption('-h, --help', 'display help (also -?)')
        .showHelpAfterError('(use -h for help)')
        .exitOverride()
        .configureOutput({ writeOut: io.stdout, writeErr: io.stderr })
    program.addHelpCommand(false)
    program.addHelpText('after', `
Examples:
  pgn-tools parse --pretty game.pgn
  pgn-tools format games/*.pgn --dir out
  pgn-tools strip --novariants --nocomments game.pgn
  pgn-tools format --nags standard game.pgn
  cat game.pgn | pgn-tools strip --notags | pgn-tools parse

Exit codes: 0 ok, 1 invalid games, 2 usage or read error.
Use "pgn-tools <command> -h" for the options of a command.`)

    program.command('parse')
        .description('Parse PGN and write the games as JSON (parse tree of pgn-parser).')
        .argument('[files...]', 'PGN files to read (default: stdin)')
        .option('-p, --pretty', 'format the JSON with indentation')
        .option('-m, --map', 'write an object from file name to games, instead of one array with all games')
        .action((files: string[], opts: { pretty?: boolean, map?: boolean }) => {
            const parsed = parseInputs(readInputs(files, io), io, setExit)
            const valid = parsed.filter(p => p.games)
            const result = opts.map
                ? Object.fromEntries(valid.map(p => [p.name, p.games]))
                : valid.flatMap(p => p.games)
            io.stdout(JSON.stringify(result, null, opts.pretty ? 2 : undefined) + '\n')
        })

    /** Options of all commands that write PGN: stdout by default, files only if asked for. */
    const addOutputOptions = (command: Command) => command
        .option('-d, --dir <dir>', 'write the files to this directory instead of stdout')
        .option('--prefix <prefix>', 'write the files with this prefix instead of stdout: <prefix><name>.pgn')
        .option('--suffix <suffix>', 'write the files with this suffix instead of stdout: <name><suffix>.pgn')
        .option('-i, --in-place', 'overwrite the original files instead of writing to stdout')
        .addOption(new Option('--nags <style>', 'how to write NAGs: symbols of Lichess (lichess, the default), only ! ? !! ?? !? ?! (core), all known symbols (all), or always $<number> (standard)').choices(NAGS_VALUES))

    /** Reads and parses the files (or stdin), transforms the games, and writes them as PGN. */
    const writePgn = (files: string[], opts: OutputOptions, transform: (games: MappedParseTrees) => MappedParseTrees) => {
        const toFile = !!(opts.dir || opts.prefix || opts.suffix || opts.inPlace)
        if (toFile && files.length === 0) {
            throw new UsageError('Writing to files needs input files, stdin can only be written to stdout.')
        }
        const parsed = parseInputs(readInputs(files, io), io, setExit)
        const games = transform(new Map(parsed.filter(p => p.games?.length).map(p => [p.name, p.games!])))
        if (toFile) {
            write(games, { dir: opts.dir, prefix: opts.prefix, suffix: opts.suffix, nags: opts.nags })
        } else {
            io.stdout([...write(games, { toFile: false, nags: opts.nags }).values()].join('\n'))
        }
    }

    addOutputOptions(program.command('format')
        .description('Parse PGN and write it again in a normalised format.')
        .argument('[files...]', 'PGN files to read (default: stdin)'))
        .action((files: string[], opts: OutputOptions) => writePgn(files, opts, games => games))

    addOutputOptions(program.command('strip')
        .description('Remove variations, comments, NAGs or tags, and write the games as PGN. Without options: --all.')
        .argument('[files...]', 'PGN files to read (default: stdin)')
        .option('--novariants', 'remove all variations')
        .option('--nocomments', 'remove all comments (including [%...] commands and the game comment)')
        .option('--nonags', 'remove all NAGs ($1, !, ...)')
        .option('--notags', 'remove all tags but Result')
        .option('--tags <names>', 'remove the named tags except Result, e.g. --tags WhiteElo,BlackElo')
        .addOption(new Option('--keep-tags <names>', 'keep only these comma-separated tags and Result, e.g. Event,White or 7r for the Seven Tag Roster')
            .conflicts(['notags', 'tags']))
        .option('--all', 'remove variations, comments and NAGs (tags are kept unless filtered separately)'))
        .action((files: string[], opts: OutputOptions & StripCliOptions) => {
            if (opts.notags && opts.tags) {
                throw new UsageError('Use either --notags or --tags, not both.')
            }
            const notags = opts.tags ? tagNames(opts.tags) : opts.notags
            const keepTags = tagNames(opts.keepTags)
            if (keepTags && (keepTags.length === 0 || keepTags.some(name => name.startsWith('-')))) {
                throw new UsageError('--keep-tags needs at least one tag name.')
            }
            const options: StripOptions = {
                novariants: opts.novariants, nocomments: opts.nocomments, nonags: opts.nonags, notags, keepTags, all: opts.all
            }
            const nothingGiven = Object.values(options).every(v => v === undefined)
            if (opts.nags && (opts.nonags || opts.all || nothingGiven)) {
                throw new UsageError('--nags has no effect, because all NAGs are removed (by --nonags, --all, or strip without options).')
            }
            writePgn(files, opts, games => strip(games, nothingGiven ? { all: true } : options) as MappedParseTrees)
        })

    for (const command of program.commands) {
        command.helpOption('-h, --help', 'display help (also -?)')
    }

    try {
        await program.parseAsync(argv.map(arg => arg === '-?' ? '--help' : arg), { from: 'user' })
    } catch (e) {
        if (e instanceof CommanderError) {
            // help and version end with exit code 0, everything else is a usage error
            return e.exitCode === 0 ? EXIT_OK : EXIT_USAGE
        }
        io.stderr(`pgn-tools: ${(e as Error).message}\n`)
        return EXIT_USAGE
    }
    return exitCode
}

/** Reads the files, or stdin if there are none. A file that cannot be read is a usage error. */
function readInputs(files: string[], io: CliIO): Input[] {
    if (files.length === 0) {
        return [{ name: '-', content: io.readStdin().trim() }]
    }
    const contents = readFiles(files, { mapInput: true }) as Map<string, string>
    return [...contents].map(([name, content]) => ({ name, content }))
}

/** Parses all inputs. Parse errors are reported on stderr, and set the exit code to EXIT_INVALID. */
function parseInputs(inputs: Input[], io: CliIO, setExit: (code: number) => void): ParsedInput[] {
    return inputs.map(input => {
        try {
            return { name: input.name, games: parseGames(input.content) }
        } catch (e: any) {
            const start = e.location?.start
            const where = start ? `${start.line}:${start.column}: ` : ''
            io.stderr(`${input.name}:${where}${e.message}\n`)
            setExit(EXIT_INVALID)
            return { name: input.name }
        }
    })
}

/** Entry point for the binary. */
export async function main(): Promise<void> {
    // the reader closed the pipe (e.g. `pgn-tools parse game.pgn | head`): stop quietly, like other Unix tools
    process.stdout.on('error', (e: NodeJS.ErrnoException) => {
        if (e.code === 'EPIPE') process.exit(EXIT_OK)
        throw e
    })
    process.exitCode = await run(process.argv.slice(2))
}

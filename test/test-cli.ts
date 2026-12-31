import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { spawnSync } from 'child_process';
import { run, CliIO, EXIT_INVALID, EXIT_OK, EXIT_USAGE } from '../src/cli';

type Result = { code: number, out: string, err: string }

/** Runs the CLI in process, with stdin given as string, and returns exit code, stdout and stderr. */
async function cli(args: string[], stdin = ''): Promise<Result> {
    let out = '', err = ''
    const io: CliIO = {
        stdout: text => { out += text },
        stderr: text => { err += text },
        readStdin: () => stdin,
    }
    const code = await run(args, io)
    return { code, out, err }
}

type Context = { dir: string }

const helpSuite = suite('When asking the CLI for help');

for (const flag of ['-h', '--help', '-?']) {
    helpSuite(`should show the commands for ${flag}`, async () => {
        const { code, out } = await cli([flag]);
        assert.is(code, EXIT_OK);
        assert.match(out, 'Usage: pgn-tools');
        assert.match(out, /parse \[options\] \[files\.\.\.\]/);
        assert.match(out, /format \[options\] \[files\.\.\.\]/);
        assert.match(out, /strip \[options\] \[files\.\.\.\]/);
    });

    helpSuite(`should show the options of a command for ${flag}`, async () => {
        const { code, out } = await cli(['format', flag]);
        assert.is(code, EXIT_OK);
        assert.match(out, 'Usage: pgn-tools format');
        assert.match(out, '--in-place');
    });
}

helpSuite('should report an unknown command as usage error', async () => {
    const { code, err } = await cli(['bogus']);
    assert.is(code, EXIT_USAGE);
    assert.match(err, "unknown command 'bogus'");
});

helpSuite('should report an unknown option as usage error', async () => {
    const { code, err } = await cli(['parse', '--bogus']);
    assert.is(code, EXIT_USAGE);
    assert.match(err, "unknown option '--bogus'");
});

const parseSuite = suite<Context>('When parsing with the CLI', { dir: '' });

parseSuite.before.each(context => {
    context.dir = mkdtempSync(join(tmpdir(), 'pgn-tools-cli-'));
});

parseSuite.after.each(context => {
    rmSync(context.dir, { recursive: true, force: true });
});

parseSuite('should write all games of stdin as JSON array', async () => {
    const { code, out, err } = await cli(['parse'], '1. e4 *\n\n1. d4 1-0');
    assert.is(code, EXIT_OK);
    assert.is(err, '');
    const games = JSON.parse(out);
    assert.is(games.length, 2);
    assert.is(games[1].moves[0].notation.notation, 'd4');
    assert.not.match(out.trim(), '\n', 'not pretty printed');
});

parseSuite('should pretty print with --pretty', async () => {
    const { out } = await cli(['parse', '--pretty'], '1. e4 *');
    assert.match(out, '[\n  {\n');
});

parseSuite('should join the games of all files, or map them with --map', async ({ dir }) => {
    const a = join(dir, 'a.pgn'), b = join(dir, 'b.pgn');
    writeFileSync(a, '1. e4 *');
    writeFileSync(b, '1. d4 *\n\n1. c4 *');
    assert.is(JSON.parse((await cli(['parse', a, b])).out).length, 3);
    const mapped = JSON.parse((await cli(['parse', '--map', a, b])).out);
    assert.equal(Object.keys(mapped), [a, b]);
    assert.is(mapped[b].length, 2);
});

parseSuite('should report parse errors with position, continue, and exit with 1', async ({ dir }) => {
    const bad = join(dir, 'bad.pgn'), good = join(dir, 'good.pgn');
    writeFileSync(bad, '1. e4 ]]');
    writeFileSync(good, '1. e4 *');
    const { code, out, err } = await cli(['parse', bad, good]);
    assert.is(code, EXIT_INVALID);
    assert.match(err, `${bad}:1:7: Expected`);
    assert.is(JSON.parse(out).length, 1, 'good file is still written');
});

parseSuite('should report a missing file as usage error', async ({ dir }) => {
    const { code, out, err } = await cli(['parse', join(dir, 'missing.pgn')]);
    assert.is(code, EXIT_USAGE);
    assert.match(err, 'ENOENT');
    assert.is(out, '');
});

const formatSuite = suite<Context>('When formatting with the CLI', { dir: '' });

formatSuite.before.each(context => {
    context.dir = mkdtempSync(join(tmpdir(), 'pgn-tools-cli-'));
});

formatSuite.after.each(context => {
    rmSync(context.dir, { recursive: true, force: true });
});

formatSuite('should write normalised PGN of stdin to stdout', async () => {
    const { code, out } = await cli(['format'], '[White "A"]\n1. e4 e5 2. Nf3 (2. f4) *\n1. d4 1-0');
    assert.is(code, EXIT_OK);
    assert.is(out, '[White "A"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 ( 2. f4 ) *\n\n[Result "1-0"]\n\n1. d4 1-0\n');
});

formatSuite('should give the same result when formatting its own output', async () => {
    const first = (await cli(['format'], '1. e4 {Comment} e5 (1... c5) 2. Nf3 *')).out;
    assert.is((await cli(['format'], first)).out, first);
});

formatSuite('should write nothing for empty input', async () => {
    const { code, out } = await cli(['format'], '');
    assert.is(code, EXIT_OK);
    assert.is(out, '');
});

formatSuite('should not change the files without file options', async ({ dir }) => {
    const file = join(dir, 'game.pgn');
    writeFileSync(file, '1.e4 e5 *');
    const { out } = await cli(['format', file]);
    assert.match(out, '1. e4 e5 *');
    assert.is(readFileSync(file, 'utf8'), '1.e4 e5 *');
    assert.equal(readdirSync(dir), ['game.pgn']);
});

formatSuite('should write files to --dir with --prefix and --suffix', async ({ dir }) => {
    const file = join(dir, 'game.pgn'), outDir = join(dir, 'out');
    writeFileSync(file, '1.e4 e5 *');
    const { code, out } = await cli(['format', '--dir', outDir, '--prefix', 'p-', '--suffix', '-s', file]);
    assert.is(code, EXIT_OK);
    assert.is(out, '');
    assert.is(readFileSync(join(outDir, 'p-game-s.pgn'), 'utf8'), '[Result "*"]\n\n1. e4 e5 *\n');
    assert.is(readFileSync(file, 'utf8'), '1.e4 e5 *');
});

formatSuite('should overwrite the files with --in-place', async ({ dir }) => {
    const file = join(dir, 'game.pgn');
    writeFileSync(file, '1.e4 e5 *');
    assert.is((await cli(['format', '--in-place', file])).code, EXIT_OK);
    assert.is(readFileSync(file, 'utf8'), '[Result "*"]\n\n1. e4 e5 *\n');
});

formatSuite('should not overwrite a file that cannot be parsed', async ({ dir }) => {
    const file = join(dir, 'bad.pgn');
    writeFileSync(file, '1. e4 ]]');
    assert.is((await cli(['format', '-i', file])).code, EXIT_INVALID);
    assert.is(readFileSync(file, 'utf8'), '1. e4 ]]');
});

formatSuite('should refuse to write stdin to files', async ({ dir }) => {
    const { code, err } = await cli(['format', '--dir', dir], '1. e4 *');
    assert.is(code, EXIT_USAGE);
    assert.match(err, 'needs input files');
    assert.equal(readdirSync(dir), []);
});

const stripSuite = suite<Context>('When stripping with the CLI', { dir: '' });

stripSuite.before.each(context => {
    context.dir = mkdtempSync(join(tmpdir(), 'pgn-tools-cli-'));
});

stripSuite.after.each(context => {
    rmSync(context.dir, { recursive: true, force: true });
});

const STRIP_PGN = '[Event "E"]\n[WhiteElo "2000"]\n\n{GC} 1. e4! {c1} e5 (1... c5 {c3}) 2. Nf3 $14 1-0';

stripSuite('should strip everything but the main line without options', async () => {
    const { code, out } = await cli(['strip'], STRIP_PGN);
    assert.is(code, EXIT_OK);
    assert.is(out, '[Event "E"]\n[Result "1-0"]\n[WhiteElo "2000"]\n\n1. e4 e5 2. Nf3 1-0\n');
});

stripSuite('should strip only what is given', async () => {
    assert.match((await cli(['strip', '--novariants'], STRIP_PGN)).out, '{GC} 1. e4! {c1} e5 2. Nf3 ⩲ 1-0');
    assert.match((await cli(['strip', '--nocomments'], STRIP_PGN)).out, '\n1. e4! e5 ( 1... c5 ) 2. Nf3 ⩲ 1-0');
    assert.match((await cli(['strip', '--nonags'], STRIP_PGN)).out, '{GC} 1. e4 {c1} e5 ( 1... c5 {c3} ) 2. Nf3 1-0');
    assert.match((await cli(['strip', '--nocomments', '--nonags'], STRIP_PGN)).out, '\n1. e4 e5 ( 1... c5 ) 2. Nf3 1-0');
});

stripSuite('should strip tags with --notags or --tags', async () => {
    assert.ok((await cli(['strip', '--notags'], STRIP_PGN)).out.startsWith('[Result "1-0"]\n\n{GC}'));
    assert.ok((await cli(['strip', '--tags', 'WhiteElo, Unknown'], STRIP_PGN)).out.startsWith('[Event "E"]\n[Result "1-0"]\n\n{GC}'));
});

stripSuite('should refuse --notags together with --tags', async () => {
    const { code, err, out } = await cli(['strip', '--notags', '--tags', 'Event'], STRIP_PGN);
    assert.is(code, EXIT_USAGE);
    assert.match(err, 'either --notags or --tags');
    assert.is(out, '');
});

stripSuite('should keep selected tags and the result without stripping annotations or variations', async () => {
    const { code, out } = await cli(['strip', '--keep-tags', 'Unknown, WhiteElo', '--nags', 'standard'], STRIP_PGN);
    assert.is(code, EXIT_OK);
    assert.is(out, '[Result "1-0"]\n[WhiteElo "2000"]\n\n{GC} 1. e4 $1 {c1} e5 ( 1... c5 {c3} ) 2. Nf3 $14 1-0\n');
});

stripSuite('should keep the available roster tags with --keep-tags 7r and --all', async ({ dir }) => {
    const file = join(dir, 'game.pgn');
    writeFileSync(file, STRIP_PGN);
    const { code, out } = await cli(['strip', '--all', '--keep-tags', '7r', file]);
    assert.is(code, EXIT_OK);
    assert.is(out, '[Event "E"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0\n');
    assert.is(readFileSync(file, 'utf8'), STRIP_PGN);
});

stripSuite('should reject --keep-tags with either tag removal option', async () => {
    for (const args of [['--notags'], ['--tags', 'WhiteElo']]) {
        const { code, err, out } = await cli(['strip', '--keep-tags', 'Event', ...args], STRIP_PGN);
        assert.is(code, EXIT_USAGE);
        assert.match(err, '--keep-tags');
        assert.match(err, args[0]);
        assert.is(out, '');
    }
});

stripSuite('should require a tag name after --keep-tags before writing a file', async ({ dir }) => {
    const file = join(dir, 'game.pgn');
    writeFileSync(file, STRIP_PGN);
    for (const value of [' , ', '--notags']) {
        const { code, err } = await cli(['strip', '-i', '--keep-tags', value, file]);
        assert.is(code, EXIT_USAGE);
        assert.match(err, 'at least one tag');
        assert.is(readFileSync(file, 'utf8'), STRIP_PGN);
    }
});

stripSuite('should write files with the output options', async ({ dir }) => {
    const file = join(dir, 'game.pgn');
    writeFileSync(file, STRIP_PGN);
    assert.is((await cli(['strip', '--suffix', '-main', file])).code, EXIT_OK);
    assert.is(readFileSync(join(dir, 'game-main.pgn'), 'utf8'), '[Event "E"]\n[Result "1-0"]\n[WhiteElo "2000"]\n\n1. e4 e5 2. Nf3 1-0\n');
    assert.is((await cli(['strip', '--notags', '-i', file])).code, EXIT_OK);
    assert.ok(readFileSync(file, 'utf8').startsWith('[Result "1-0"]\n\n{GC}'));
});

stripSuite('should chain with other commands', async () => {
    const stripped = (await cli(['strip', '--notags'], STRIP_PGN)).out;
    const games = JSON.parse((await cli(['parse'], stripped)).out);
    assert.equal(Object.keys(games[0].tags).filter(t => t !== 'messages'), ['Result']);
});

// The binary needs the build (`npm run build`), as done in CI before the tests.
const nagsSuite = suite('When using --nags with the CLI');
const NAGS_PGN = '1. e4 $1 e5 $14 2. Nf3 $141 (2. d4 $2) *'

for (const [nags, expected] of [
    ['lichess', '1. e4! e5 ⩲ 2. Nf3 $141 ( 2. d4? ) *'],
    ['core', '1. e4! e5 $14 2. Nf3 $141 ( 2. d4? ) *'],
    ['all', '1. e4! e5 ⩲ 2. Nf3 ∇ ( 2. d4? ) *'],
    ['standard', '1. e4 $1 e5 $14 2. Nf3 $141 ( 2. d4 $2 ) *'],
]) {
    nagsSuite(`should format with --nags ${nags}`, async () => {
        const { code, out } = await cli(['format', '--nags', nags], NAGS_PGN);
        assert.is(code, EXIT_OK);
        assert.match(out, expected);
    });
}

nagsSuite('should use lichess by default', async () => {
    assert.is((await cli(['format'], NAGS_PGN)).out, (await cli(['format', '--nags', 'lichess'], NAGS_PGN)).out);
});

nagsSuite('should strip with --nags, if the NAGs are kept', async () => {
    const { code, out } = await cli(['strip', '--novariants', '--nags', 'standard'], NAGS_PGN);
    assert.is(code, EXIT_OK);
    assert.match(out, '1. e4 $1 e5 $14 2. Nf3 $141 *');
});

nagsSuite('should report an invalid value as usage error, with the allowed values', async () => {
    for (const command of ['format', 'strip']) {
        const { code, out, err } = await cli([command, '--nags', 'bogus'], NAGS_PGN);
        assert.is(code, EXIT_USAGE);
        assert.is(out, '');
        assert.match(err, 'Allowed choices are lichess, core, all, standard');
    }
});

nagsSuite('should report --nags as usage error, if strip removes all NAGs', async () => {
    for (const options of [['--nonags'], ['--all'], []]) {
        const { code, out, err } = await cli(['strip', ...options, '--nags', 'core'], NAGS_PGN);
        assert.is(code, EXIT_USAGE);
        assert.is(out, '');
        assert.match(err, '--nags has no effect');
    }
});

nagsSuite.run();

const binary = join(__dirname, '..', 'bin', 'pgn-tools.js');
const built = existsSync(join(__dirname, '..', 'lib', 'cli.mjs'));
const binarySuite = suite('When calling the binary');

(built ? binarySuite : binarySuite.skip)('should format stdin and exit with 0', () => {
    const result = spawnSync(process.execPath, [binary, 'format'], { input: '1.e4 *', encoding: 'utf8' });
    assert.is(result.status, EXIT_OK);
    assert.is(result.stdout, '[Result "*"]\n\n1. e4 *\n');
});

(built ? binarySuite : binarySuite.skip)('should exit with 1 for invalid games', () => {
    const result = spawnSync(process.execPath, [binary, 'parse'], { input: '1. e4 ]]', encoding: 'utf8' });
    assert.is(result.status, EXIT_INVALID);
    assert.match(result.stderr, '-:1:7:');
});

helpSuite.run();
parseSuite.run();
formatSuite.run();
stripSuite.run();
binarySuite.run();

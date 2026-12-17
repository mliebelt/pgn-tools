import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import { mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { write } from '../src/write';
import { parseGames } from '@mliebelt/pgn-parser';

type Context = { dir: string }

const writingGamesSuite = suite<Context>('When writing games to files', { dir: '' });

writingGamesSuite.before.each(context => {
    context.dir = mkdtempSync(join(tmpdir(), 'pgn-tools-write-'));
});

writingGamesSuite.after.each(context => {
    rmSync(context.dir, { recursive: true, force: true });
});

function mapped(file: string, pgn: string) {
    return new Map([[file, parseGames(pgn)]]);
}

writingGamesSuite('should write a single game to the mapped file', ({ dir }) => {
    const file = join(dir, 'game1.pgn');
    const written = write(mapped(file, '1. e4 e5 2. Nf3 *'));
    assert.equal(written, [file]);
    assert.is(readFileSync(file, 'utf8'), '[Result "*"]\n\n1. e4 e5 2. Nf3 *\n');
});

writingGamesSuite('should write all games of a file, not only the last one', ({ dir }) => {
    const file = join(dir, 'games.pgn');
    write(mapped(file, '[White "A"]\n\n1. e4 *\n\n[White "B"]\n\n1. d4 1-0'));
    assert.is(readFileSync(file, 'utf8'),
        '[White "A"]\n[Result "*"]\n\n1. e4 *\n\n[White "B"]\n[Result "1-0"]\n\n1. d4 1-0\n');
});

writingGamesSuite('should keep tags, variations and comments', ({ dir }) => {
    const file = join(dir, 'game.pgn');
    write(mapped(file, '[Event "Test"]\n[White "A"]\n\n1. e4 {Best by test} e5 (1... c5 2. Nf3) 2. Nf3 *'));
    const content = readFileSync(file, 'utf8');
    assert.ok(content.startsWith('[Event "Test"]\n[White "A"]\n'));
    assert.ok(content.includes('1. e4 {Best by test} e5 ( 1... c5 2. Nf3 ) 2. Nf3 *'));
    assert.equal(parseGames(content).length, 1);
});

writingGamesSuite('should overwrite the original file without prefix, suffix and dir', ({ dir }) => {
    const file = join(dir, 'game.pgn');
    writeFileSync(file, '1. e4 *');
    write(mapped(file, '1. d4 *'));
    assert.equal(readdirSync(dir), ['game.pgn']);
    assert.ok(readFileSync(file, 'utf8').includes('1. d4 *'));
});

writingGamesSuite('should use prefix and suffix for the file name', ({ dir }) => {
    const file = join(dir, 'game.pgn');
    writeFileSync(file, '1. e4 *');
    const written = write(mapped(file, '1. d4 *'), { prefix: 'test-', suffix: '-tmp' });
    const target = join(dir, 'test-game-tmp.pgn');
    assert.equal(written, [target]);
    assert.ok(readFileSync(target, 'utf8').includes('1. d4 *'));
    assert.is(readFileSync(file, 'utf8'), '1. e4 *', 'original file is unchanged');
});

writingGamesSuite('should add .pgn if the original file has no extension', ({ dir }) => {
    const written = write(mapped(join(dir, 'game'), '1. e4 *'), { suffix: '-new' });
    assert.equal(written, [join(dir, 'game-new.pgn')]);
});

writingGamesSuite('should write to the given dir, and create it if needed', ({ dir }) => {
    const outDir = join(dir, 'out', 'nested');
    const written = write(mapped('some/where/game.pgn', '1. e4 *'), { dir: outDir });
    assert.equal(written, [join(outDir, 'game.pgn')]);
    assert.ok(existsSync(join(outDir, 'game.pgn')));
    assert.not.ok(existsSync('some/where/game.pgn'));
});

writingGamesSuite('should refuse to write unmapped games to a file', ({ dir }) => {
    const errors: unknown[] = [];
    const orig = console.error;
    console.error = (...args: unknown[]) => { errors.push(args) };
    try {
        assert.equal(write(parseGames('1. e4 *')), []);
    } finally {
        console.error = orig;
    }
    assert.is(errors.length, 1);
    assert.equal(readdirSync(dir), []);
});

const writingStringsSuite = suite('When writing games to strings');

writingStringsSuite('should return one string per game for a list of games', () => {
    const result = write(parseGames('1. e4 *\n\n1. d4 1-0'), { toFile: false });
    assert.equal(result, ['[Result "*"]\n\n1. e4 *', '[Result "1-0"]\n\n1. d4 1-0']);
});

writingStringsSuite('should return one string per file for mapped games, without writing', () => {
    const result = write(mapped('not-written.pgn', '1. e4 *\n\n1. d4 1-0'), { toFile: false });
    assert.equal([...result.keys()], ['not-written.pgn']);
    assert.is(result.get('not-written.pgn'), '[Result "*"]\n\n1. e4 *\n\n[Result "1-0"]\n\n1. d4 1-0\n');
    assert.not.ok(existsSync('not-written.pgn'));
});

const NAGS_GAME = '1. e4 $1 e5 $14 2. Nf3 $141 Nc6 $23 *'
const NAGS_EXPECTED = {
    lichess: '1. e4! e5 ⩲ 2. Nf3 $141 Nc6 $23 *',
    core: '1. e4! e5 $14 2. Nf3 $141 Nc6 $23 *',
    all: '1. e4! e5 ⩲ 2. Nf3 ∇ Nc6 $23 *',
    standard: '1. e4 $1 e5 $14 2. Nf3 $141 Nc6 $23 *',
} as const

for (const [nags, expected] of Object.entries(NAGS_EXPECTED) as [keyof typeof NAGS_EXPECTED, string][]) {
    writingStringsSuite(`should write NAGs with the option nags: ${nags}`, () => {
        assert.equal(write(parseGames(NAGS_GAME), { toFile: false, nags }), [`[Result "*"]\n\n${expected}`]);
        assert.is(write(mapped('a.pgn', NAGS_GAME), { toFile: false, nags }).get('a.pgn'), `[Result "*"]\n\n${expected}\n`);
    });
}

writingStringsSuite('should write NAGs as with nags: lichess by default', () => {
    assert.equal(write(parseGames(NAGS_GAME), { toFile: false }), [`[Result "*"]\n\n${NAGS_EXPECTED.lichess}`]);
});

writingGamesSuite('should use the option nags when writing to files', ({ dir }) => {
    const [file] = write(mapped('game.pgn', NAGS_GAME), { dir, nags: 'standard' });
    assert.match(readFileSync(file, 'utf8'), NAGS_EXPECTED.standard);
});

writingGamesSuite.run();
writingStringsSuite.run();

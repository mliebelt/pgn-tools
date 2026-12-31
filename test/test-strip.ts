import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import { strip, write, MappedParseTrees, StripOptions } from '../src';
import { parseGames, ParseTree } from '@mliebelt/pgn-parser';

const PGN = '[Event "E"]\n[White "A"]\n[WhiteElo "2000"]\n\n' +
    '{Game comment} 1. e4! {c1 [%csl Ga4]} e5 $14 (1... c5 {c3} 2. Nf3 $2 (2. c3 {deep})) 2. Nf3 {c4} 1-0';

/** Parses PGN, strips it, and writes the first game back as PGN. */
function stripped(options?: StripOptions, pgn = PGN): string {
    const games = strip(parseGames(pgn), options) as ParseTree[];
    return write(games, { toFile: false })[0];
}

const strippingVariantsSuite = suite('When stripping all variants in a list of games');

strippingVariantsSuite('should remove all variants in the games without option given (== all)', () => {
    let games = parseGames("1. e4 { Test } (d4) (c4) * 2. d4 * 3. c4 * 4. b4 *");
    let res = strip(games);
    assert.is(res[0].moves[0].variations.length, 0);
});

strippingVariantsSuite('should remove all variants in the games with option novariants', () => {
    let games = parseGames("1. e4 { Test } (d4) (c4) * 2. d4 * 3. c4 * 4. b4 *");
    let res = strip(games, { novariants: true });
    assert.is(res[0].moves[0].variations.length, 0);
});

strippingVariantsSuite('should keep comments and NAGs with option novariants', () => {
    const pgn = stripped({ novariants: true });
    assert.match(pgn, '{Game comment} 1. e4! {c1 [%csl Ga4]}');
    assert.match(pgn, '%csl Ga4');
    assert.match(pgn, 'e5 ⩲ 2. Nf3 {c4} 1-0');
    assert.not.match(pgn, '(');
});

strippingVariantsSuite.run();

const strippingCommentsSuite = suite('When stripping all comments in a list of games');

strippingCommentsSuite('should remove all comments, also in variations and the game comment', () => {
    const pgn = stripped({ nocomments: true });
    assert.not.match(pgn, '{');
    assert.match(pgn, '1. e4! e5 ⩲ ( 1... c5 2. Nf3? ( 2. c3 ) ) 2. Nf3 1-0');
});

strippingCommentsSuite('should remove comments before moves and diagram commands', () => {
    const pgn = stripped({ nocomments: true }, '1. e4 {[%clk 0:05:00]} {before} e5 {[%eval 0.3]} *');
    assert.match(pgn, '1. e4 e5 *');
    assert.not.match(pgn, '{');
});

strippingCommentsSuite.run();

const strippingNagsSuite = suite('When stripping NAGs in a list of games');

strippingNagsSuite('should remove all NAGs, also symbols and in variations, and keep comments', () => {
    const pgn = stripped({ nonags: true });
    assert.not.match(pgn, '$');
    assert.match(pgn, '{Game comment} 1. e4 {c1 [%csl Ga4]}');
    assert.match(pgn, '( 1... c5 {c3} 2. Nf3 ( 2. c3 {deep} ) )');
});

strippingNagsSuite('should remove comments and NAGs with noannotations, and keep variations', () => {
    assert.match(stripped({ noannotations: true }), '1. e4 e5 ( 1... c5 2. Nf3 ( 2. c3 ) ) 2. Nf3 1-0');
});

strippingNagsSuite.run();

const strippingAllSuite = suite('When stripping everything but the main line');

for (const options of [undefined, { all: true }]) {
    strippingAllSuite(`should keep only tags and main line with ${JSON.stringify(options)}`, () => {
        assert.is(stripped(options), '[Event "E"]\n[White "A"]\n[Result "1-0"]\n[WhiteElo "2000"]\n\n1. e4 e5 2. Nf3 1-0');
    });
}

strippingAllSuite('should let explicit options win over all', () => {
    assert.match(stripped({ all: true, nocomments: false }), '{Game comment} 1. e4 {c1 [%csl Ga4]}');
});

strippingAllSuite.run();

const strippingTagsSuite = suite('When stripping tags');

strippingTagsSuite('should remove all tags but Result with notags', () => {
    const pgn = stripped({ notags: true });
    assert.ok(pgn.startsWith('[Result "1-0"]\n\n{Game comment}'));
    assert.ok(pgn.endsWith(' 1-0'), 'the result is still written');
});

strippingTagsSuite('should remove only the given tags with a list', () => {
    assert.ok(stripped({ notags: ['WhiteElo', 'Event', 'Unknown'] }).startsWith('[White "A"]\n[Result "1-0"]\n\n'));
});

strippingTagsSuite('should keep the tags without notags', () => {
    assert.match(stripped({ nocomments: true }), '[WhiteElo "2000"]');
});

strippingTagsSuite('should keep only the named tags, Result and the parser messages in a copy', () => {
    const games = parseGames(PGN);
    const before = structuredClone(games);
    const [game] = strip(games, { keepTags: ['White', 'WhiteElo', 'Unknown'] }) as ParseTree[];
    assert.equal(game.tags, { White: 'A', WhiteElo: 2000, Result: '1-0', messages: before[0].tags!.messages });
    assert.equal(game.moves, before[0].moves);
    assert.equal(games, before);
});

strippingTagsSuite('should expand 7r to the Seven Tag Roster, also with extra names', () => {
    const roster = '[Event "E"]\n[Site "S"]\n[Date "2025.03.05"]\n[Round "2"]\n[White "A"]\n[Black "B"]\n[Result "1/2-1/2"]';
    const moves = '\n\n1. e4 e5 1/2-1/2';
    const pgn = roster + '\n[WhiteElo "2000"]\n[Annotator "X"]' + moves;
    assert.is(stripped({ keepTags: ['7r'] }, pgn), roster + moves);
    assert.is(stripped({ keepTags: ['7r', 'Annotator'] }, pgn), roster + '\n[Annotator "X"]' + moves);
});

strippingTagsSuite('should keep Result even for an empty list or when named for removal', () => {
    assert.is(stripped({ keepTags: [] }), stripped({ notags: true }));
    assert.is(stripped({ notags: ['White', 'Result'] }), stripped({ notags: ['White'] }));
});

strippingTagsSuite('should reject keepTags together with notags', () => {
    assert.throws(() => stripped({ keepTags: ['White'], notags: true }), /keepTags/);
    assert.throws(() => stripped({ keepTags: ['White'], notags: ['Event'] }), /keepTags/);
});

strippingTagsSuite.run();

const strippingMappedWaySuite = suite('When stripping a list of games the mapped way');

strippingMappedWaySuite('should have the file name available in the result structure then', () => {
    let games: MappedParseTrees = new Map<string, ParseTree[]>();
    games.set("test.pgn", parseGames("1. e4 { Test } (d4) (c4) * 2. d4 * 3. c4 * 4. b4 *"));
    let res: MappedParseTrees = strip(games) as MappedParseTrees;
    assert.ok(res.get("test.pgn"));
    assert.is(res.get("test.pgn")![0].moves[0].variations.length, 0);
});

strippingMappedWaySuite('should not change the given games', () => {
    const games = parseGames(PGN);
    const before = JSON.stringify(games);
    strip(games, { all: true, notags: true });
    assert.is(JSON.stringify(games), before);
});

strippingMappedWaySuite('should filter the tags of every game without changing the mapped input', () => {
    const games = new Map([['a.pgn', parseGames(PGN + '\n\n[Event "F"]\n\n1. d4 *')], ['b.pgn', parseGames(PGN)]]);
    const before = structuredClone(games);
    const result = strip(games, { keepTags: ['White'], all: true }) as MappedParseTrees;
    const main = '[White "A"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0\n';
    assert.equal([...write(result, { toFile: false })], [
        ['a.pgn', main + '\n[Result "*"]\n\n1. d4 *\n'],
        ['b.pgn', main],
    ]);
    assert.equal([...games], [...before]);
});

strippingMappedWaySuite.run();

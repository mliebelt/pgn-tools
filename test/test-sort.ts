import { suite } from 'uvu';
import * as assert from 'uvu/assert';
import { parseGame, sort } from '../src';

const sortingGamesSuite = suite('When sorting a list of games');

function game(tags = '') {
    return parseGame(tags + '\n1. e4 *');
}

sortingGamesSuite('sorts by parsed Date by default without changing the input', () => {
    const newer = game('[Date "2024.01.02"]'), older = game('[Date "2023.12.30"]');
    const input = [newer, older];
    const result = sort(input);
    assert.equal(result, [older, newer]);
    assert.is(result[0], older);
    assert.equal(input, [newer, older]);
});

sortingGamesSuite('uses the supplied tags in order and keeps ties stable, even descending', () => {
    const a = game('[Event "A"]\n[White "A"]');
    const b = game('[Event "A"]\n[White "B"]');
    const c = game('[Event "B"]\n[White "A"]');
    const d = game('[Event "A"]\n[White "B"]\n[Black "D"]');
    assert.equal(sort([c, d, a, b], {sortTags: ['Event', 'White']}), [a, d, b, c]);
    assert.equal(sort([b, a, d, c], {sortTags: ['Event', 'White'], orderAscending: false}), [c, b, d, a]);
});

sortingGamesSuite('can sort by ECO with additional tags as tie breakers', () => {
    const a = game('[ECO "C20"]\n[Event "A"]'), b = game('[ECO "B01"]\n[Event "B"]');
    const c = game('[ECO "C20"]\n[Event "C"]');
    assert.equal(sort([a, b, c], {sortByEcoCode: true}), [b, a, c]);
    assert.equal(sort([c, b, a], {sortByEcoCode: true, sortTags: ['Event']}), [b, a, c]);
});

sortingGamesSuite('keeps missing tags last in both directions and never drops untagged games', () => {
    const noTags = game(), a = game('[Event "A"]'), b = game('[Event "B"]');
    assert.equal(sort([noTags, b, a], {sortTags: ['Event']}), [a, b, noTags]);
    assert.equal(sort([noTags, a, b], {sortTags: ['Event'], orderAscending: false}), [b, a, noTags]);
    assert.equal(sort([b, a]), [b, a]);
    assert.equal(sort([]), []);
});

sortingGamesSuite('compares numeric ratings and custom tags naturally', () => {
    const a = game('[WhiteElo "900"]\n[Group "pool 11"]');
    const b = game('[WhiteElo "2100"]\n[Group "pool 2"]');
    assert.equal(sort([b, a], {sortTags: ['WhiteElo']}), [a, b]);
    assert.equal(sort([a, b], {sortTags: ['Group']}), [b, a]);
});

sortingGamesSuite('keeps unknown and partial dates last, including the default Date sort', () => {
    const unknown = game('[Date "????.??.??"]');
    const partialYear = game('[Date "2023.??.??"]');
    const partialMonth = game('[Date "2022.05.??"]');
    const absent = game();
    const newer = game('[Date "2024.01.01"]'), older = game('[Date "2023.12.30"]');
    const input = [unknown, newer, partialYear, older, absent, partialMonth];
    const missing = [unknown, partialYear, absent, partialMonth];
    assert.equal(sort(input), [older, newer, ...missing]);
    assert.equal(sort(input, {orderAscending: false}), [newer, older, ...missing]);
    assert.equal(input, [unknown, newer, partialYear, older, absent, partialMonth]);
});

for (const tag of ['EventDate', 'UTCDate']) {
    sortingGamesSuite(`treats placeholders in ${tag} as missing in both directions`, () => {
        const unknown = game(`[${tag} "????.??.??"]`);
        const partial = game(`[${tag} "2023.??.??"]`);
        const known = game(`[${tag} "2023.12.30"]`);
        const input = [unknown, partial, known];
        assert.equal(sort(input, {sortTags: [tag]}), [known, unknown, partial]);
        assert.equal(sort(input, {sortTags: [tag], orderAscending: false}), [known, unknown, partial]);
    });
}

for (const tag of ['WhiteElo', 'BlackElo']) {
    sortingGamesSuite(`keeps unrated ${tag} values and missing tags last in both directions`, () => {
        const unrated = game(`[${tag} "-"]`), empty = game(`[${tag} ""]`);
        const zero = game(`[${tag} "0"]`), absent = game();
        const low = game(`[${tag} "900"]`), high = game(`[${tag} "2100"]`);
        const missing = [unrated, empty, absent, zero];
        assert.equal(sort([unrated, high, empty, low, absent, zero], {sortTags: [tag]}), [low, high, ...missing]);
        assert.equal(sort([unrated, high, empty, low, absent, zero], {sortTags: [tag], orderAscending: false}), [high, low, ...missing]);
    });
}

sortingGamesSuite('uses secondary keys when different missing placeholders tie', () => {
    const a = game('[Date "????.??.??"]\n[WhiteElo "-"]\n[Event "A"]');
    const b = game('[Date "2023.??.??"]\n[WhiteElo "900"]');
    const c = game('[WhiteElo "2100"]');
    const d = game('[Date "2024.01.01"]\n[WhiteElo "-"]');
    const e = game('[WhiteElo "-"]\n[Event "B"]');
    const keys = ['Date', 'WhiteElo', 'Event'];
    const input = [a, b, c, d, e];
    assert.equal(sort(input, {sortTags: keys}), [d, b, c, a, e]);
    assert.equal(sort(input, {sortTags: keys, orderAscending: false}), [d, c, b, e, a]);
});

sortingGamesSuite('does not treat zero or question marks in unrelated tags as missing', () => {
    const zero = game('[PlyCount "0"]'), one = game('[PlyCount "1"]'), absent = game();
    assert.equal(sort([one, absent, zero], {sortTags: ['PlyCount']}), [zero, one, absent]);
    assert.equal(sort([zero, absent, one], {sortTags: ['PlyCount'], orderAscending: false}), [one, zero, absent]);
    const customZero = game('[Group "0"]'), customQuestion = game('[Group "2023.??.??"]');
    assert.equal(sort([customQuestion, absent, customZero], {sortTags: ['Group']}), [customZero, customQuestion, absent]);
    assert.equal(sort([customZero, absent, customQuestion], {sortTags: ['Group'], orderAscending: false}), [customQuestion, customZero, absent]);
});

sortingGamesSuite.run();

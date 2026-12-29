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

for (const tag of ['Date', 'EventDate', 'UTCDate']) {
    const dates = (values: string[], orderAscending: boolean) => {
        const games = values.map(value => game(`[${tag} "${value}"]`));
        return sort(games, {sortTags: [tag], orderAscending}).map(sorted => values[games.indexOf(sorted)]);
    };

    sortingGamesSuite(`sorts partial dates in ${tag} by their known part, after more exact ones`, () => {
        const input = ['????.??.??', '2023.??.??', '2024.01.02', '2023.05.??', '1999.12.31', '2023.05.01', '2023.11.30'];
        assert.equal(dates(input, true),
            ['1999.12.31', '2023.05.01', '2023.05.??', '2023.11.30', '2023.??.??', '2024.01.02', '????.??.??']);
        assert.equal(dates(input, false),
            ['2024.01.02', '2023.11.30', '2023.05.01', '2023.05.??', '2023.??.??', '1999.12.31', '????.??.??']);
    });

    sortingGamesSuite(`sorts partial years and other date notations in ${tag}`, () => {
        const input = ['????.05.01', '196?.??.??', '2023.?.?', '1961.01.01', '2023-4-1', '195?.??.??', '2023.12.1', '2024'];
        assert.equal(dates(input, true),
            ['195?.??.??', '1961.01.01', '196?.??.??', '2023-4-1', '2023.12.1', '2023.?.?', '2024', '????.05.01']);
        assert.equal(dates(input, false),
            ['2024', '2023.12.1', '2023-4-1', '2023.?.?', '1961.01.01', '196?.??.??', '195?.??.??', '????.05.01']);
    });

    sortingGamesSuite(`keeps unknown and invalid dates in ${tag} last, in input order`, () => {
        const input = ['????.??.??', '2023.??.??', 'unknown', '', '?', '2023.12.30'];
        const expected = ['2023.12.30', '2023.??.??', '????.??.??', 'unknown', '', '?'];
        assert.equal(dates(input, true), expected);
        assert.equal(dates(input, false), expected);
    });
}

for (const [tag, low, high, ...unknown] of [
    ['White', 'Anand', 'Carlsen', '?', ''],
    ['ECO', 'A00', 'C20', '?', ''],
    ['Round', '1.2', '1.10', '?', '-', ''],
    ['WhiteTitle', 'FM', 'GM', '-', '?'],
    ['UTCTime', '09:10:11', '12:00:01', '??:??:??', '?'],
    ['TimeControl', '-', '60', '?'],
    ['Group', 'pool 2', 'pool 11', '?'],
]) {
    sortingGamesSuite(`keeps unknown values in ${tag} last in both directions`, () => {
        const absent = game(), a = game(`[${tag} "${low}"]`), b = game(`[${tag} "${high}"]`);
        const missing = [...unknown.map(value => game(`[${tag} "${value}"]`)), absent];
        assert.equal(sort([...missing, b, a], {sortTags: [tag]}), [a, b, ...missing]);
        assert.equal(sort([...missing, a, b], {sortTags: [tag], orderAscending: false}), [b, a, ...missing]);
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
    const b = game('[Date "?"]\n[WhiteElo "900"]');
    const c = game('[WhiteElo "2100"]');
    const d = game('[Date "2024.01.01"]\n[WhiteElo "-"]');
    const e = game('[WhiteElo "-"]\n[Event "B"]');
    const keys = ['Date', 'WhiteElo', 'Event'];
    const input = [a, b, c, d, e];
    assert.equal(sort(input, {sortTags: keys}), [d, b, c, a, e]);
    assert.equal(sort(input, {sortTags: keys, orderAscending: false}), [d, c, b, e, a]);
});

sortingGamesSuite('does not treat zero or partial question marks in unrelated tags as missing', () => {
    const zero = game('[PlyCount "0"]'), one = game('[PlyCount "1"]'), absent = game();
    assert.equal(sort([one, absent, zero], {sortTags: ['PlyCount']}), [zero, one, absent]);
    assert.equal(sort([zero, absent, one], {sortTags: ['PlyCount'], orderAscending: false}), [one, zero, absent]);
    const customZero = game('[Group "0"]'), customQuestion = game('[Group "2023.??.??"]');
    assert.equal(sort([customQuestion, absent, customZero], {sortTags: ['Group']}), [customZero, customQuestion, absent]);
    assert.equal(sort([customZero, absent, customQuestion], {sortTags: ['Group'], orderAscending: false}), [customQuestion, customZero, absent]);
});

sortingGamesSuite.run();

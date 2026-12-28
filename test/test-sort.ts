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

sortingGamesSuite.run();

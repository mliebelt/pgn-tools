import {ParseResult, StripOptions} from "./types";
import {iterateMoves, iterateParseResult} from "./pgn-tools";
import {ParseTree} from "@mliebelt/pgn-parser";

/**
 * Tags that are kept with `notags: true`. The writer needs `Result` to write the termination marker of the game.
 */
const KEPT_TAGS = ["Result", "messages"]

/**
 * Strips information from PGN games according to options. Acts depending on the games parameter type.
 * The given games are not changed, the result contains changed copies.
 *
 * @param games - Array of PgnParseTree objects to strip, or Map of file names to PgnParseTree objects.
 * @param options - What to strip. Default (no options given) is `all`.
 *   - `novariants` - all variations
 *   - `nocomments` - all comments: before and after moves, diagram commands (`[%csl ...]`, `[%clk ...]`, ...),
 *     in variations, and the game comment
 *   - `nonags` - all NAGs (`$1`, `!`, ...)
 *   - `noannotations` - comments and NAGs
 *   - `notags` - `true`: all tags but `Result`; a list of tag names: these tags
 *   - `all` - everything but the main line: variations, comments and NAGs (tags are kept)
 * @returns the stripped games, in the same structure as given (array or map)
 */
export function strip(games: ParseResult, options: StripOptions = {all: true}) : ParseResult {
    const variations = options.novariants ?? options.all
    const comments = options.nocomments ?? options.noannotations ?? options.all
    const nags = options.nonags ?? options.noannotations ?? options.all
    const tags = options.notags

    return iterateParseResult(games, (game: ParseTree) => {
        const result = structuredClone(game)
        if (variations) {
            for (const move of result.moves) {
                move.variations = []
            }
        }
        if (comments || nags) {
            iterateMoves(result, move => {
                if (comments) {
                    move.commentMove = undefined
                    move.commentAfter = undefined
                    move.commentDiag = undefined as any
                }
                if (nags) {
                    move.nag = []
                }
            })
        }
        if (comments) {
            (result as any).gameComment = null
        }
        if (tags && result.tags) {
            const remove = (name: string) => Array.isArray(tags) ? tags.includes(name) : !KEPT_TAGS.includes(name)
            for (const name of Object.keys(result.tags)) {
                if (remove(name)) {
                    delete (result.tags as any)[name]
                }
            }
        }
        return result
    })
}

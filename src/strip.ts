import {ParseResult, StripOptions} from "./types";
import {iterateMoves, iterateParseResult} from "./pgn-tools";
import {ParseTree} from "@mliebelt/pgn-parser";

/**
 * The writer needs Result for the termination marker. The parser stores diagnostics in messages.
 */
const KEPT_TAGS = ["Result", "messages"]
const SEVEN_TAG_ROSTER = ["Event", "Site", "Date", "Round", "White", "Black", "Result"]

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
 *   - `notags` - remove all tags (`true`) or the named tags, always keeping `Result`
 *   - `keepTags` - keep only these tags and `Result`. Use `"7r"` in the list for the Seven Tag Roster.
 *     Cannot be combined with `notags`.
 *   - `all` - variations, comments and NAGs (tags are kept unless filtered separately)
 * @returns the stripped games, in the same structure as given (array or map)
 */
export function strip(games: ParseResult, options: StripOptions = {all: true}) : ParseResult {
    const variations = options.novariants ?? options.all
    const comments = options.nocomments ?? options.noannotations ?? options.all
    const nags = options.nonags ?? options.noannotations ?? options.all
    const {notags, keepTags} = options
    if (notags && keepTags) {
        throw new Error("keepTags and notags cannot be combined.")
    }
    const keep = keepTags && new Set(keepTags.flatMap(name => name === "7r" ? SEVEN_TAG_ROSTER : name))
    const removeTag = (name: string) => {
        if (KEPT_TAGS.includes(name)) return false
        if (keep) return !keep.has(name)
        return Array.isArray(notags) ? notags.includes(name) : notags === true
    }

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
        if ((notags || keep) && result.tags) {
            for (const name of Object.keys(result.tags)) {
                if (removeTag(name)) {
                    delete (result.tags as any)[name]
                }
            }
        }
        return result
    })
}

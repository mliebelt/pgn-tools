import {ParseTree} from "@mliebelt/pgn-parser";
import type {ConfigurationNagsValues} from "@mliebelt/pgn-writer";

export type StripOptions = {
    nocomments?: boolean,
    nonags?: boolean,
    illegalMoves?: boolean,
    illegalNags?: boolean,
    illegalComments?: boolean,
    noannotations?: boolean,
    moveNumbers?: boolean,
    notags?: boolean | string[],
    keepTags?: string[],
    novariants?: boolean,
    all?: boolean
}

export type SortOptions = {
    sortTags?: string[],
    sortByEcoCode?: boolean,
    orderAscending?: boolean
}

export type ReadOptions = {
    mapInput?: boolean
    errorHandling?: "warn" | "log" | "silent"
}

export type WriteOptions = {
    prefix?: string,
    suffix?: string,
    dir?: string,
    toFile?: boolean,
    /** How NAGs are written, see the option `nags` of pgn-writer. Default is the one of pgn-writer (`lichess`). */
    nags?: ConfigurationNagsValues
}

export type ParseResult = ParseTree[] | MappedParseTrees
export type MappedParseTrees = Map<string,ParseTree[]>

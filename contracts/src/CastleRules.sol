// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import {CastleSeed} from "./CastleSeed.sol";

library CastleRules {
    uint8 internal constant EMPTY = 0;
    uint8 internal constant SMALL_BUSH = 1;
    uint8 internal constant MEDIUM_BUSH = 2;
    uint8 internal constant TREE = 3;
    uint8 internal constant SMALL_HOUSE = 4;
    uint8 internal constant SMALL_CASTLE = 7;
    uint8 internal constant TEMPLE = 11;
    uint8 internal constant MONSTER = 12;
    uint8 internal constant BIG_MONSTER = 13;
    uint8 internal constant GIANT_MONSTER = 14;
    uint8 internal constant DARK_TOWER = 15;
    uint8 internal constant DARK_CITADEL = 16;

    uint256 private constant NONE = type(uint256).max;

    uint256 private constant DOMAIN_AT = 33;

    error BadSize();
    error IllegalMove(uint256 turn);

    struct Game {
        uint256 grid;
        uint256[17] masks;
        uint256 cols;
        uint256 cells;
        uint256 all;
        uint256 notFirst;
        uint256 notLast;
        bool big;
        bool citadel;
        uint256[] edge;
        uint256[] next;
        uint256[] previous;
        uint256[] damage;
        uint256 level;
        uint256 nextLength;
        uint256 way;
    }

    function replay(uint256 cols, uint256 rows, bytes32 seed, bytes memory moves)
        internal
        pure
        returns (uint256 grid, bool full)
    {
        Game memory g = newGame(cols, rows);
        uint32[4] memory seedWords = CastleSeed.prefix(seed);
        setup(g, seedWords);
        uint32[4] memory pieceWords = [seedWords[0], seedWords[1], seedWords[2], seedWords[3]];
        CastleSeed.absorb(pieceWords, "piece", DOMAIN_AT);
        for (uint256 turn = 0; turn < moves.length; turn++) {
            uint256 index = uint8(moves[turn]);
            if (index >= g.cells || (g.masks[EMPTY] >> index) & 1 == 0) revert IllegalMove(turn);
            playTurn(g, index, pieceAt(g, pieceWords, turn));
        }
        return (g.grid, g.masks[EMPTY] == 0);
    }

    function newGame(uint256 cols, uint256 rows) internal pure returns (Game memory g) {
        bool big = cols == 6 && rows == 7;
        if (!big && !(cols == 5 && rows == 6)) revert BadSize();
        uint256 cells = cols * rows;
        g.cols = cols;
        g.cells = cells;
        g.all = (1 << cells) - 1;
        for (uint256 i = 0; i < cells; i++) {
            if (i % cols > 0) g.notFirst |= 1 << i;
            if (i % cols < cols - 1) g.notLast |= 1 << i;
        }
        g.masks[EMPTY] = g.all;
        g.big = big;
        g.edge = new uint256[](cells);
        g.next = new uint256[](cells);
        g.previous = new uint256[](cells);
        g.damage = new uint256[](cells);
    }

    function setup(Game memory g, uint32[4] memory seedWords) internal pure {
        CastleSeed.Rnd memory r = CastleSeed.streamAfter(seedWords, "setup");
        uint256[] memory spots = g.edge;
        for (uint256 placed = 0; placed < 5; placed++) {
            uint256 roll = CastleSeed.below(r, 100);
            uint8 code = roll < 30 ? SMALL_BUSH : roll < 60 ? MEDIUM_BUSH : roll < 90 ? TREE : SMALL_HOUSE;
            uint256 found = 0;
            for (uint256 i = 0; i < g.cells; i++) {
                if ((g.masks[EMPTY] >> i) & 1 == 1 && size(flood(g, 1 << i, g.masks[code])) < 3) {
                    spots[found++] = i;
                }
            }
            if (found > 0) put(g, spots[CastleSeed.below(r, found)], code);
        }
    }

    function pieceAt(Game memory g, uint32[4] memory pieceWords, uint256 turn) internal pure returns (uint8) {
        if (g.citadel) return TREE;
        uint256 rest = (uint256(pieceDraw(pieceWords, turn)) * 1000) >> 32;
        uint256 smallBush = g.big ? 640 : 667;
        if (rest < smallBush) return SMALL_BUSH;
        rest -= smallBush;
        if (rest < 220) return MEDIUM_BUSH;
        rest -= 220;
        return rest < 110 ? TREE : MONSTER;
    }

    function pieceDraw(uint32[4] memory pieceWords, uint256 turn) internal pure returns (uint32 t) {
        assembly {
            let m := 0xffffffff
            let a := and(mload(pieceWords), m)
            let b := and(mload(add(pieceWords, 0x20)), m)
            let c := and(mload(add(pieceWords, 0x40)), m)
            let d := and(mload(add(pieceWords, 0x60)), m)
            let power := 1
            for {} iszero(lt(div(turn, power), 10)) {} { power := mul(power, 10) }
            for { let at := 38 } gt(power, 0) { at := add(at, 1) } {
                let digit := add(48, mod(div(turn, power), 10))
                switch and(at, 3)
                case 0 { a := and(mul(xor(a, digit), 0x01000193), m) }
                case 1 { b := and(mul(xor(b, digit), 0x01000193), m) }
                case 2 { c := and(mul(xor(c, digit), 0x01000193), m) }
                default { d := and(mul(xor(d, digit), 0x01000193), m) }
                power := div(power, 10)
            }
            let drawn := 0
            for { let i := 0 } lt(i, 13) { i := add(i, 1) } {
                drawn := and(add(a, b), m)
                a := xor(b, shr(9, b))
                b := and(add(c, shl(3, c)), m)
                c := and(or(shl(21, c), shr(11, c)), m)
                d := and(add(d, 1), m)
                drawn := and(add(drawn, d), m)
                c := and(add(c, drawn), m)
            }
            t := drawn
        }
    }

    function playTurn(Game memory g, uint256 index, uint8 piece) internal pure {
        uint8 arrived = piece == MONSTER && monsters(g) == 0 ? BIG_MONSTER : piece;
        put(g, index, arrived);
        if (!isMonster(arrived)) mergeAt(g, index);
        gatherAt(g, index);
        gatherAll(g);
    }

    function mergeAt(Game memory g, uint256 index) internal pure {
        while (true) {
            uint8 code = codeAt(g, index);
            uint8 merged = mergedOf(code);
            if (merged == EMPTY || isMonster(code)) return;
            if (neighbors(g, 1 << index) & g.masks[code] == 0) return;
            uint256 group = flood(g, 1 << index, g.masks[code]);
            if (size(group) < mergeSize(code)) return;
            uint256 gone = group;
            if (merged == DARK_CITADEL) {
                gone |= monsters(g);
                for (uint8 swept = SMALL_BUSH; swept <= SMALL_CASTLE; swept++) {
                    gone |= g.masks[swept];
                }
                g.citadel = true;
            }
            empty(g, gone & ~(1 << index));
            put(g, index, merged);
        }
    }

    function gatherAt(Game memory g, uint256 index) internal pure returns (uint256 trips) {
        while (isMonster(codeAt(g, index))) {
            uint8 still = codeAt(g, index);
            uint256 from = comingTo(g, index, still);
            if (from == NONE) {
                uint256 walled = walledOff(g, index, still);
                if (walled == NONE) break;
                empty(g, 1 << walled);
                trips++;
                continue;
            }
            uint8 merged = pairedOf(still, codeAt(g, from));
            empty(g, (g.way | (1 << from)) & ~(1 << index));
            put(g, index, merged);
            mergeAt(g, index);
            trips++;
        }
    }

    function comingTo(Game memory g, uint256 index, uint8 still) internal pure returns (uint256 best) {
        uint256 partners = partnersOf(g, still) & ~(1 << index);
        bool bestIdentical;
        uint256 bestLength = NONE;
        uint256 finalists;
        for (uint256 rest = partners; rest != 0; rest &= rest - 1) {
            uint256 from = lowest(rest);
            uint256 length = distance(g, from, index);
            if (length == NONE) continue;
            bool identical = codeAt(g, from) == still;
            if (
                bestLength == NONE || (identical && !bestIdentical)
                    || (identical == bestIdentical && length < bestLength)
            ) {
                (bestIdentical, bestLength, finalists) = (identical, length, 1 << from);
            } else if (identical == bestIdentical && length == bestLength) {
                finalists |= 1 << from;
            }
        }
        best = NONE;
        uint256 bestDamage;
        for (uint256 rest = finalists; rest != 0; rest &= rest - 1) {
            uint256 from = lowest(rest);
            (uint256 damage, uint256 way) = wayTo(g, from, index);
            if (best == NONE || damage < bestDamage) {
                (best, bestDamage) = (from, damage);
                g.way = way;
            }
        }
    }

    function gatherAll(Game memory g) internal pure {
        uint256 found = monsters(g);
        if (found == 0 || found & (found - 1) == 0) return;
        bool moved = true;
        while (moved) {
            moved = false;
            for (uint8 code = MONSTER; code <= GIANT_MONSTER && !moved; code++) {
                for (uint256 rest = g.masks[code]; rest != 0 && !moved; rest &= rest - 1) {
                    if (gatherAt(g, lowest(rest)) > 0) moved = true;
                }
            }
        }
    }

    function distance(Game memory g, uint256 from, uint256 to) internal pure returns (uint256 length) {
        uint256 open = (g.all & ~(sturdyFor(g, codeAt(g, from)) | monsters(g))) | (1 << to);
        uint256 seen = 1 << from;
        uint256 edge = seen;
        while ((seen >> to) & 1 == 0) {
            edge = neighbors(g, edge) & open & ~seen;
            if (edge == 0) return NONE;
            seen |= edge;
            length++;
        }
    }

    function wayTo(Game memory g, uint256 from, uint256 to)
        internal
        pure
        returns (uint256 damage, uint256 way)
    {
        search(g, from, to);
        for (uint256 cell = to; cell != from; cell = g.previous[cell]) {
            way |= 1 << cell;
        }
        return (g.damage[to], way);
    }

    function search(Game memory g, uint256 from, uint256 to) internal pure {
        uint256 open = (g.all & ~(sturdyFor(g, codeAt(g, from)) | monsters(g))) | (1 << to);
        uint256 seen = 1 << from;
        g.damage[from] = 0;
        g.edge[0] = from;
        uint256 edgeLength = 1;
        while ((seen >> to) & 1 == 0) {
            g.level = 0;
            g.nextLength = 0;
            for (uint256 e = 0; e < edgeLength; e++) {
                reach(g, g.edge[e], open & ~seen);
            }
            seen |= g.level;
            (g.edge, g.next) = (g.next, g.edge);
            edgeLength = g.nextLength;
        }
    }

    function reach(Game memory g, uint256 cell, uint256 open) internal pure {
        for (uint256 k = 0; k < 4; k++) {
            uint256 neighbor = neighborOf(g, cell, k);
            if (neighbor == NONE || (open >> neighbor) & 1 == 0) continue;
            uint256 cost = g.damage[cell] + pointsOf(codeAt(g, neighbor));
            if ((g.level >> neighbor) & 1 == 0) {
                g.level |= 1 << neighbor;
                g.next[g.nextLength++] = neighbor;
                g.previous[neighbor] = cell;
                g.damage[neighbor] = cost;
            } else if (cost < g.damage[neighbor]) {
                g.previous[neighbor] = cell;
                g.damage[neighbor] = cost;
            }
        }
    }

    function walledOff(Game memory g, uint256 index, uint8 still) internal pure returns (uint256 best) {
        best = NONE;
        bool bestIdentical;
        uint256 bestDistance;
        for (uint256 rest = partnersOf(g, still) & ~(1 << index); rest != 0; rest &= rest - 1) {
            uint256 from = lowest(rest);
            if ((zoneOf(g, from) >> index) & 1 == 1) continue;
            bool identical = codeAt(g, from) == still;
            uint256 apart = gap(from / g.cols, index / g.cols) + gap(from % g.cols, index % g.cols);
            if (
                best == NONE || (identical && !bestIdentical)
                    || (identical == bestIdentical && apart < bestDistance)
            ) {
                (best, bestIdentical, bestDistance) = (from, identical, apart);
            }
        }
        if (best == NONE) return NONE;
        return size(zoneOf(g, index)) < size(zoneOf(g, best)) ? index : best;
    }

    function zoneOf(Game memory g, uint256 index) internal pure returns (uint256) {
        return flood(g, 1 << index, g.all & ~sturdyFor(g, codeAt(g, index)));
    }

    function flood(Game memory g, uint256 start, uint256 through) internal pure returns (uint256 region) {
        region = start;
        while (true) {
            uint256 grown = neighbors(g, region) & through & ~region;
            if (grown == 0) return region;
            region |= grown;
        }
    }

    function neighbors(Game memory g, uint256 cells) internal pure returns (uint256) {
        return ((cells >> g.cols)
                | (cells << g.cols)
                | ((cells & g.notFirst) >> 1)
                | ((cells & g.notLast) << 1)) & g.all;
    }

    function neighborOf(Game memory g, uint256 cell, uint256 k) internal pure returns (uint256) {
        uint256 cols = g.cols;
        if (k == 0) return cell >= cols ? cell - cols : NONE;
        if (k == 1) return cell % cols > 0 ? cell - 1 : NONE;
        if (k == 2) return cell % cols < cols - 1 ? cell + 1 : NONE;
        return cell + cols < g.cells ? cell + cols : NONE;
    }

    function codeAt(Game memory g, uint256 index) internal pure returns (uint8) {
        return uint8((g.grid >> (5 * index)) & 31);
    }

    function put(Game memory g, uint256 index, uint8 code) internal pure {
        uint256 shift = 5 * index;
        g.masks[(g.grid >> shift) & 31] &= ~(1 << index);
        g.masks[code] |= 1 << index;
        g.grid = (g.grid & ~(uint256(31) << shift)) | (uint256(code) << shift);
    }

    function empty(Game memory g, uint256 cells) internal pure {
        for (; cells != 0; cells &= cells - 1) {
            put(g, lowest(cells), EMPTY);
        }
    }

    function monsters(Game memory g) internal pure returns (uint256) {
        return g.masks[MONSTER] | g.masks[BIG_MONSTER] | g.masks[GIANT_MONSTER];
    }

    function partnersOf(Game memory g, uint8 still) internal pure returns (uint256) {
        return g.masks[still] | g.masks[MONSTER] | (still == MONSTER ? monsters(g) : 0);
    }

    function sturdyFor(Game memory g, uint8 monster) internal pure returns (uint256 cells) {
        for (uint8 code = monster - 7; code <= TEMPLE; code++) {
            cells |= g.masks[code];
        }
        cells |= g.masks[DARK_TOWER] | g.masks[DARK_CITADEL];
    }

    function isMonster(uint8 code) internal pure returns (bool) {
        return code >= MONSTER && code <= GIANT_MONSTER;
    }

    function mergedOf(uint8 code) internal pure returns (uint8) {
        return
            (code >= SMALL_BUSH && code < TEMPLE) || (code >= MONSTER && code < DARK_CITADEL)
                ? code + 1
                : EMPTY;
    }

    function mergeSize(uint8 code) internal pure returns (uint256) {
        return code == DARK_TOWER ? 4 : isMonster(code) ? 2 : 3;
    }

    function pairedOf(uint8 still, uint8 coming) internal pure returns (uint8) {
        if (still == coming) return mergedOf(still);
        if ((still == BIG_MONSTER && coming == MONSTER) || (still == MONSTER && coming == BIG_MONSTER)) {
            return GIANT_MONSTER;
        }
        if ((still == GIANT_MONSTER && coming == MONSTER) || (still == MONSTER && coming == GIANT_MONSTER)) {
            return DARK_TOWER;
        }
        return EMPTY;
    }

    function pointsOf(uint8 code) internal pure returns (uint256) {
        return code == EMPTY || code > TEMPLE ? 0 : 4 ** (code - 1);
    }

    function size(uint256 cells) internal pure returns (uint256 count) {
        for (; cells != 0; cells &= cells - 1) {
            count++;
        }
    }

    function lowest(uint256 cells) internal pure returns (uint256 index) {
        if (cells & 0xffffffff == 0) (index, cells) = (index + 32, cells >> 32);
        if (cells & 0xffff == 0) (index, cells) = (index + 16, cells >> 16);
        if (cells & 0xff == 0) (index, cells) = (index + 8, cells >> 8);
        if (cells & 0xf == 0) (index, cells) = (index + 4, cells >> 4);
        if (cells & 0x3 == 0) (index, cells) = (index + 2, cells >> 2);
        if (cells & 0x1 == 0) index += 1;
    }

    function gap(uint256 a, uint256 b) internal pure returns (uint256) {
        return a > b ? a - b : b - a;
    }
}

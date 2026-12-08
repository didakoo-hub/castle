// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import {CastleArtData} from "./CastleArtData.sol";

contract CastleArt {
    uint256 private constant ADDRESS_BASELINE = 82;
    uint256 private constant DATE_BASELINE = 117;
    uint256 private constant UNIT = 2;
    uint256 private constant ADVANCE = 7 * UNIT;

    uint256 private constant TOP = 150;
    uint256 private constant BIG_CELL = 110;
    uint256 private constant SMALL_CELL = 130;

    uint256 private constant ROOM = 64 * 1024;

    struct Text {
        bytes data;
        uint256 length;
    }

    error NoRoom();

    function image(uint256 grid, uint256 cols, address minter, uint256 mintedAt)
        external
        pure
        returns (string memory)
    {
        bytes memory data = CastleArtData.ELEMENTS;
        Text memory t = _text();
        _add(t, '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"');
        _add(t, ' viewBox="0 0 1000 1000" shape-rendering="crispEdges"><defs>');
        uint256 present;
        for (uint256 i = 0; i < cols * (cols + 1); i++) {
            present |= 1 << ((grid >> (5 * i)) & 31);
        }
        for (uint256 code = 1; code < 17; code++) {
            if ((present >> code) & 1 == 0) continue;
            _add(t, '<g id="e');
            _number(t, code);
            _add(t, '">');
            _paths(t, data, code);
            _add(t, "</g>");
        }
        _glyphs(t);
        _add(t, '</defs><rect width="1000" height="1000" fill="#05060f"/><g fill="#e8e9ff">');
        _line(t, _address(minter), ADDRESS_BASELINE);
        _line(t, _date(mintedAt), DATE_BASELINE);
        _add(t, "</g>");
        _cells(t, data, grid, cols);
        _add(t, "</svg>");
        return string(_done(t));
    }

    function emblem() external pure returns (string memory) {
        Text memory t = _text();
        _add(t, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" shape-rendering="crispEdges">');
        _add(t, '<rect width="20" height="20" fill="#05060f"/><g transform="translate(2 2)">');
        _paths(t, CastleArtData.ELEMENTS, 7);
        _add(t, "</g></svg>");
        return string(_done(t));
    }

    function name(uint256 code) external pure returns (string memory) {
        bytes memory names = CastleArtData.NAMES;
        uint256 start = 0;
        uint256 found = 1;
        for (uint256 i = 0; i < names.length; i++) {
            if (names[i] != ",") continue;
            if (found == code) {
                bytes memory out = new bytes(i - start);
                for (uint256 k = 0; k < out.length; k++) {
                    out[k] = names[start + k];
                }
                return string(out);
            }
            found++;
            start = i + 1;
        }
        return "";
    }

    function _cells(Text memory t, bytes memory data, uint256 grid, uint256 cols) private pure {
        uint256 cell = cols == 6 ? BIG_CELL : SMALL_CELL;
        uint256 left = 500 - cols * cell / 2;
        for (uint256 i = 0; i < cols * (cols + 1); i++) {
            uint256 code = (grid >> (5 * i)) & 31;
            if (code == 0) continue;
            uint256 at = _find(data, code);
            uint256 side = uint8(data[at]);
            uint256 box = uint8(data[at + 1]);
            uint256 pixel = 760 * cell / box;
            uint256 x = (left + (i % cols) * cell) * 1000 + 120 * cell - (side - box) / 2 * pixel;
            uint256 y = (TOP + (i / cols) * cell) * 1000 + 120 * cell - (side - box) / 2 * pixel;
            _add(t, '<use href="#e');
            _number(t, code);
            _add(t, '" xlink:href="#e');
            _number(t, code);
            _add(t, '" transform="translate(');
            _milli(t, x);
            _byte(t, " ");
            _milli(t, y);
            _add(t, ") scale(");
            _milli(t, pixel);
            _add(t, ')"/>');
        }
    }

    function _paths(Text memory t, bytes memory data, uint256 code) private pure {
        uint256 at = _find(data, code);
        _add(t, '<path fill="#');
        for (uint256 k = 2; k < 5; k++) {
            _byte(t, _digit(uint8(data[at + k]) >> 4));
            _byte(t, _digit(uint8(data[at + k]) & 15));
        }
        _add(t, '" d="');
        _runs(t, data, at, 1);
        _add(t, '"/>');
        uint256 before = t.length;
        _add(t, '<path d="');
        if (_runs(t, data, at, 2)) _add(t, '"/>');
        else t.length = before;
    }

    function _runs(Text memory t, bytes memory data, uint256 at, uint256 value)
        private
        pure
        returns (bool any)
    {
        uint256 side = uint8(data[at]);
        uint256 length = t.length;
        bytes memory out = t.data;
        if (length + side * side * 16 + 32 > out.length || side > 32) revert NoRoom();
        if (at + 5 + side * side / 4 > data.length) revert NoRoom();
        assembly {
            function two(p, v) -> q {
                switch lt(v, 10)
                case 1 {
                    mstore8(p, add(48, v))
                    q := add(p, 1)
                }
                default {
                    mstore8(p, add(48, div(v, 10)))
                    mstore8(add(p, 1), add(48, mod(v, 10)))
                    q := add(p, 2)
                }
            }
            function runs(p, row, y, n, wanted) -> q {
                q := p
                let x := 0
                for {} lt(x, n) {} {
                    let pixel := and(shr(mul(2, sub(sub(n, 1), x)), row), 3)
                    let end := add(x, 1)
                    for {} lt(end, n) { end := add(end, 1) } {
                        if iszero(eq(and(shr(mul(2, sub(sub(n, 1), end)), row), 3), pixel)) { break }
                    }
                    if eq(pixel, wanted) {
                        mstore8(q, 0x4d)
                        q := two(add(q, 1), x)
                        mstore8(q, 0x20)
                        q := two(add(q, 1), y)
                        mstore8(q, 0x68)
                        q := two(add(q, 1), sub(end, x))
                        mstore8(q, 0x76)
                        mstore8(add(q, 1), 0x31)
                        mstore8(add(q, 2), 0x68)
                        mstore8(add(q, 3), 0x2d)
                        q := two(add(q, 4), sub(end, x))
                        mstore8(q, 0x7a)
                        q := add(q, 1)
                    }
                    x := end
                }
            }
            function rows(p, pixels, n, wanted) -> q {
                q := p
                for { let y := 0 } lt(y, n) { y := add(y, 1) } {
                    let bit := mul(mul(2, n), y)
                    let row := shr(sub(256, mul(2, n)), shl(mod(bit, 8), mload(add(pixels, div(bit, 8)))))
                    q := runs(q, row, y, n, wanted)
                }
            }
            let start := add(add(out, 32), length)
            let end := rows(start, add(add(data, 32), add(at, 5)), side, value)
            any := gt(end, start)
            length := add(length, sub(end, start))
        }
        t.length = length;
    }

    function _run(Text memory t, uint256 x, uint256 y, uint256 length, uint256 size) private pure {
        uint256 at = t.length;
        if (at + 32 > t.data.length || (x | y | length | size) >= 100) revert NoRoom();
        bytes memory data = t.data;
        assembly {
            function two(p, v) -> q {
                switch lt(v, 10)
                case 1 {
                    mstore8(p, add(48, v))
                    q := add(p, 1)
                }
                default {
                    mstore8(p, add(48, div(v, 10)))
                    mstore8(add(p, 1), add(48, mod(v, 10)))
                    q := add(p, 2)
                }
            }
            let start := add(add(data, 32), at)
            let p := start
            mstore8(p, 0x4d)
            p := two(add(p, 1), x)
            mstore8(p, 0x20)
            p := two(add(p, 1), y)
            mstore8(p, 0x68)
            p := two(add(p, 1), length)
            mstore8(p, 0x76)
            p := two(add(p, 1), size)
            mstore8(p, 0x68)
            mstore8(add(p, 1), 0x2d)
            p := two(add(p, 2), length)
            mstore8(p, 0x7a)
            at := add(at, sub(add(p, 1), start))
        }
        t.length = at;
    }

    function _find(bytes memory data, uint256 code) private pure returns (uint256 at) {
        for (uint256 k = 1; k < code; k++) {
            uint256 skipped = uint8(data[at]);
            at += 5 + skipped * skipped / 4;
        }
    }

    function _glyphs(Text memory t) private pure {
        bytes memory glyphs = CastleArtData.GLYPHS;
        for (uint256 g = 0; g < glyphs.length / 10; g++) {
            _add(t, '<path id="g');
            _number(t, g);
            _add(t, '" d="');
            for (uint256 row = 0; row < 10; row++) {
                uint256 bits = uint8(glyphs[g * 10 + row]);
                uint256 x = 0;
                while (x < 5) {
                    if ((bits >> (4 - x)) & 1 == 0) {
                        x++;
                        continue;
                    }
                    uint256 end = x + 1;
                    while (end < 5 && (bits >> (4 - end)) & 1 == 1) {
                        end++;
                    }
                    _run(t, x * UNIT, row * UNIT, (end - x) * UNIT, UNIT);
                    x = end;
                }
            }
            _add(t, '"/>');
        }
    }

    function _line(Text memory t, bytes memory text, uint256 baseline) private pure {
        bytes memory chars = CastleArtData.GLYPH_CHARS;
        uint256 start = 500 - text.length * ADVANCE / 2;
        for (uint256 k = 0; k < text.length; k++) {
            if (text[k] == " ") continue;
            uint256 g = 0;
            while (chars[g] != text[k]) {
                g++;
            }
            _add(t, '<use href="#g');
            _number(t, g);
            _add(t, '" xlink:href="#g');
            _number(t, g);
            _add(t, '" x="');
            _number(t, start + k * ADVANCE + UNIT);
            _add(t, '" y="');
            _number(t, baseline - 9 * UNIT);
            _add(t, '"/>');
        }
    }

    function _address(address who) internal pure returns (bytes memory out) {
        out = new bytes(42);
        out[0] = "0";
        out[1] = "x";
        uint160 value = uint160(who);
        for (uint256 i = 0; i < 40; i++) {
            out[41 - i] = _digit(uint8(value >> (4 * i)) & 15);
        }
    }

    function _date(uint256 time) internal pure returns (bytes memory) {
        uint256 z = time / 86400 + 719468;
        uint256 era = z / 146097;
        uint256 dayOfEra = z - era * 146097;
        uint256 yearOfEra = (dayOfEra - dayOfEra / 1460 + dayOfEra / 36524 - dayOfEra / 146096) / 365;
        uint256 dayOfYear = dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100);
        uint256 shifted = (5 * dayOfYear + 2) / 153;
        uint256 day = dayOfYear - (153 * shifted + 2) / 5 + 1;
        uint256 month = shifted < 10 ? shifted + 3 : shifted - 9;
        uint256 year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
        uint256 seconds_ = time % 86400;
        Text memory t = Text(new bytes(128), 0);
        _two(t, seconds_ / 3600);
        _byte(t, ":");
        _two(t, seconds_ % 3600 / 60);
        _byte(t, " ");
        _two(t, day);
        _byte(t, "/");
        _two(t, month);
        _byte(t, "/");
        _number(t, year);
        return _done(t);
    }

    function _text() private pure returns (Text memory) {
        return Text(new bytes(ROOM), 0);
    }

    function _done(Text memory t) private pure returns (bytes memory data) {
        data = t.data;
        uint256 length = t.length;
        assembly {
            mstore(data, length)
        }
    }

    function _add(Text memory t, bytes memory piece) private pure {
        uint256 length = t.length;
        if (length + piece.length + 32 > t.data.length) revert NoRoom();
        bytes memory data = t.data;
        assembly {
            let to := add(add(data, 32), length)
            let from := add(piece, 32)
            for { let i := 0 } lt(i, mload(piece)) { i := add(i, 32) } {
                mstore(add(to, i), mload(add(from, i)))
            }
        }
        t.length = length + piece.length;
    }

    function _byte(Text memory t, bytes1 b) private pure {
        uint256 length = t.length;
        if (length + 1 > t.data.length) revert NoRoom();
        bytes memory data = t.data;
        uint8 value = uint8(b);
        assembly {
            mstore8(add(add(data, 32), length), value)
        }
        t.length = length + 1;
    }

    function _number(Text memory t, uint256 value) private pure {
        uint256 length = t.length;
        if (length + 78 > t.data.length) revert NoRoom();
        bytes memory data = t.data;
        assembly {
            let digits := 1
            for { let n := value } gt(n, 9) { n := div(n, 10) } { digits := add(digits, 1) }
            let end := add(add(add(data, 32), length), digits)
            for { let p := end } gt(digits, 0) { digits := sub(digits, 1) } {
                p := sub(p, 1)
                mstore8(p, add(48, mod(value, 10)))
                value := div(value, 10)
            }
            length := sub(end, add(data, 32))
        }
        t.length = length;
    }

    function _two(Text memory t, uint256 value) private pure {
        _byte(t, _digit(uint8(value / 10)));
        _byte(t, _digit(uint8(value % 10)));
    }

    function _milli(Text memory t, uint256 value) private pure {
        _number(t, value / 1000);
        uint256 fraction = value % 1000;
        if (fraction == 0) return;
        _byte(t, ".");
        for (uint256 scale = 100; fraction != 0; scale /= 10) {
            _byte(t, _digit(uint8(fraction / scale)));
            fraction %= scale;
        }
    }

    function _digit(uint8 value) private pure returns (bytes1) {
        return bytes1(value < 10 ? 48 + value : 87 + value);
    }
}

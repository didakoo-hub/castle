// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

library CastleSeed {
    struct Rnd {
        uint32 a;
        uint32 b;
        uint32 c;
        uint32 d;
    }

    function stream(bytes32 seed, string memory domain) internal pure returns (Rnd memory) {
        uint32[4] memory w = [uint32(0x9e3779b9), 0x243f6a88, 0xb7e15162, 0x85ebca6b];
        absorb(w, abi.encodePacked(seed, bytes1(0), domain), 0);
        return start(w);
    }

    function prefix(bytes32 seed) internal pure returns (uint32[4] memory w) {
        w = [uint32(0x9e3779b9), 0x243f6a88, 0xb7e15162, 0x85ebca6b];
        absorb(w, abi.encodePacked(seed, bytes1(0)), 0);
    }

    function absorb(uint32[4] memory w, bytes memory input, uint256 at) internal pure {
        for (uint256 i = 0; i < input.length; i++) {
            absorbByte(w, uint8(input[i]), at + i);
        }
    }

    function absorbByte(uint32[4] memory w, uint8 b, uint256 at) internal pure {
        unchecked {
            uint256 k = at & 3;
            w[k] = (w[k] ^ uint32(b)) * 0x01000193;
        }
    }

    function start(uint32[4] memory w) internal pure returns (Rnd memory r) {
        r = Rnd(0, 0, 0, 0);
        startInto(w, r);
    }

    function startInto(uint32[4] memory w, Rnd memory r) internal pure {
        (r.a, r.b, r.c, r.d) = (w[0], w[1], w[2], w[3]);
        for (uint256 i = 0; i < 12; i++) {
            draw(r);
        }
    }

    function streamAfter(uint32[4] memory w, bytes memory domain) internal pure returns (Rnd memory) {
        uint32[4] memory copy = [w[0], w[1], w[2], w[3]];
        absorb(copy, domain, 33);
        return start(copy);
    }

    function draw(Rnd memory r) internal pure returns (uint32 t) {
        unchecked {
            (uint32 a, uint32 b, uint32 c, uint32 d) = (r.a, r.b, r.c, r.d);
            t = a + b;
            a = b ^ (b >> 9);
            b = c + (c << 3);
            c = (c << 21) | (c >> 11);
            d = d + 1;
            t = t + d;
            c = c + t;
            (r.a, r.b, r.c, r.d) = (a, b, c, d);
        }
    }

    function below(Rnd memory r, uint256 n) internal pure returns (uint256) {
        return (uint256(draw(r)) * n) >> 32;
    }
}

// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

contract CastleScore {
    function points(uint256 code) public pure returns (int256) {
        if (code >= 1 && code <= 11) return int256(4 ** (code - 1));
        if (code == 12) return -10;
        if (code == 13) return -20;
        if (code == 14) return -30;
        if (code == 15) return 5000;
        if (code == 16) return 500000;
        return 0;
    }

    function score(uint256 grid) external pure returns (int256 total) {
        for (; grid != 0; grid >>= 5) {
            total += points(grid & 31);
        }
    }
}

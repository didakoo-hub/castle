// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import {CastleRules} from "./CastleRules.sol";
import {CastleToken} from "./CastleToken.sol";

contract CastleGame {
    uint256 public constant DAY_BLOCKS = 57_600;
    address public constant HISTORY = 0x0000F90827F1C53a10cb7A02335B175320002935;
    uint256 public constant FEE = 50 ether;

    address public immutable owner;
    CastleToken public immutable token;

    bool public mintOpen;
    mapping(uint256 day => bytes32 seed) public seedOf;
    uint256 public latestDay;
    uint256 public previousDay;
    mapping(bytes32 key => bool) private _minted;

    event Sealed(uint256 indexed day, bytes32 seed);
    event MintOpenSet(bool open);
    event Minted(uint256 indexed tokenId, address indexed minter, uint256 indexed day);

    error NotOwner();
    error NotNewer();
    error NotYet();
    error TooLate();
    error MintClosed();
    error WrongFee();
    error SeedClosed();
    error NotFull();
    error FeeNotSent();
    error AlreadyMinted();

    constructor(CastleToken token_) {
        owner = msg.sender;
        token = token_;
    }

    function currentDay() external view returns (uint256) {
        return (block.number - 1) / DAY_BLOCKS;
    }

    function seal(uint256 day) external {
        if (day <= latestDay) revert NotNewer();
        uint256 blockNumber = day * DAY_BLOCKS;
        if (blockNumber >= block.number) revert NotYet();
        (bool found, bytes memory hash) = HISTORY.staticcall(abi.encode(blockNumber));
        if (!found || hash.length != 32) revert TooLate();
        bytes32 seed = abi.decode(hash, (bytes32));
        if (seed == 0) revert TooLate();
        seedOf[day] = seed;
        (previousDay, latestDay) = (latestDay, day);
        emit Sealed(day, seed);
    }

    function mintedBy(address minter, uint256 cols, uint256 day, bytes calldata moves)
        external
        view
        returns (bool)
    {
        return _minted[_key(minter, cols, day, moves)];
    }

    function openMint() external {
        _setMintOpen(true);
    }

    function closeMint() external {
        _setMintOpen(false);
    }

    function mint(uint256 cols, uint256 day, bytes calldata moves)
        external
        payable
        returns (uint256 tokenId)
    {
        if (!mintOpen && msg.sender != owner) revert MintClosed();
        if (msg.value != FEE) revert WrongFee();
        if (day == 0 || (day != latestDay && day != previousDay)) revert SeedClosed();
        bytes32 key = _key(msg.sender, cols, day, moves);
        if (_minted[key]) revert AlreadyMinted();
        _minted[key] = true;
        (uint256 grid, bool full) = CastleRules.replay(cols, cols + 1, seedOf[day], moves);
        if (!full) revert NotFull();
        tokenId = token.mint(msg.sender, grid, cols, day, moves.length);
        emit Minted(tokenId, msg.sender, day);
        (bool sent,) = owner.call{value: msg.value}("");
        if (!sent) revert FeeNotSent();
    }

    function _setMintOpen(bool open) private {
        if (msg.sender != owner) revert NotOwner();
        mintOpen = open;
        emit MintOpenSet(open);
    }

    function _key(address minter, uint256 cols, uint256 day, bytes calldata moves)
        private
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(minter, cols, day, moves));
    }
}

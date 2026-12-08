// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.24;

import {CastleArt} from "./CastleArt.sol";
import {CastleScore} from "./CastleScore.sol";

interface IERC721Receiver {
    function onERC721Received(address operator, address from, uint256 tokenId, bytes calldata data)
        external
        returns (bytes4);
}

contract CastleToken {
    string public constant name = "Castle didakoo";
    string public constant symbol = "CASTLE";
    string private constant DESCRIPTION =
        "Land tokens of Castle didakoo on Polygon. Each one is a finished land, replayed on-chain.";
    string private constant EXTERNAL_LINK = "https://castle.didakoo.eth.limo";

    address public immutable owner;
    CastleArt public immutable art;
    CastleScore public immutable score;
    address public game;

    struct Land {
        uint256 grid;
        address minter;
        uint40 mintedAt;
        uint24 turns;
        uint24 day;
        uint8 cols;
    }

    mapping(uint256 tokenId => Land) public landOf;
    uint256 public totalSupply;

    mapping(uint256 tokenId => address holder) private _owner;
    mapping(address holder => uint256 count) private _balance;
    mapping(uint256 tokenId => address spender) public getApproved;
    mapping(address holder => mapping(address operator => bool)) public isApprovedForAll;
    mapping(address holder => uint256[] tokens) private _owned;
    mapping(uint256 tokenId => uint256 index) private _ownedIndex;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed holder, address indexed spender, uint256 indexed tokenId);
    event ApprovalForAll(address indexed holder, address indexed operator, bool approved);
    event GameSet(address game);

    error NotOwner();
    error NotTheGame();
    error GameAlreadySet();
    error TooLarge();
    error NoToken();
    error NotAuthorized();
    error BadRecipient();
    error ZeroAddress();

    constructor(CastleArt art_, CastleScore score_) {
        owner = msg.sender;
        art = art_;
        score = score_;
    }

    function setGame(address game_) external {
        if (msg.sender != owner) revert NotOwner();
        if (game != address(0)) revert GameAlreadySet();
        game = game_;
        emit GameSet(game_);
    }

    function mint(address to, uint256 grid, uint256 cols, uint256 day, uint256 turns)
        external
        returns (uint256 tokenId)
    {
        if (msg.sender != game) revert NotTheGame();
        if (turns > type(uint24).max || day > type(uint24).max) revert TooLarge();
        tokenId = ++totalSupply;
        landOf[tokenId] = Land({
            grid: grid,
            minter: to,
            mintedAt: uint40(block.timestamp),
            turns: uint24(turns),
            day: uint24(day),
            cols: uint8(cols)
        });
        _add(to, tokenId);
        emit Transfer(address(0), to, tokenId);
    }

    function tokensOf(address holder) external view returns (uint256[] memory) {
        return _owned[holder];
    }

    function ownerOf(uint256 tokenId) public view returns (address holder) {
        holder = _owner[tokenId];
        if (holder == address(0)) revert NoToken();
    }

    function balanceOf(address holder) external view returns (uint256) {
        if (holder == address(0)) revert ZeroAddress();
        return _balance[holder];
    }

    function approve(address spender, uint256 tokenId) external {
        address holder = ownerOf(tokenId);
        if (msg.sender != holder && !isApprovedForAll[holder][msg.sender]) revert NotAuthorized();
        getApproved[tokenId] = spender;
        emit Approval(holder, spender, tokenId);
    }

    function setApprovalForAll(address operator, bool approved) external {
        isApprovedForAll[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function transferFrom(address from, address to, uint256 tokenId) public {
        if (from != ownerOf(tokenId)) revert NotAuthorized();
        if (to == address(0)) revert BadRecipient();
        if (msg.sender != from && msg.sender != getApproved[tokenId] && !isApprovedForAll[from][msg.sender]) {
            revert NotAuthorized();
        }
        delete getApproved[tokenId];
        _remove(from, tokenId);
        _add(to, tokenId);
        emit Transfer(from, to, tokenId);
    }

    function safeTransferFrom(address from, address to, uint256 tokenId) external {
        safeTransferFrom(from, to, tokenId, "");
    }

    function safeTransferFrom(address from, address to, uint256 tokenId, bytes memory data) public {
        transferFrom(from, to, tokenId);
        if (to.code.length != 0) {
            bytes4 answer = IERC721Receiver(to).onERC721Received(msg.sender, from, tokenId, data);
            if (answer != IERC721Receiver.onERC721Received.selector) revert BadRecipient();
        }
    }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 || id == 0x80ac58cd || id == 0x5b5e139f;
    }

    function tokenURI(uint256 tokenId) external view returns (string memory) {
        return string.concat("data:application/json;base64,", _base64(bytes(metadata(tokenId))));
    }

    function metadata(uint256 tokenId) public view returns (string memory) {
        ownerOf(tokenId);
        Land memory land = landOf[tokenId];
        string memory svg = art.image(land.grid, land.cols, land.minter, land.mintedAt);
        return string.concat(
            '{"name":"Castle didakoo #',
            _u(tokenId),
            '","image":"data:image/svg+xml;base64,',
            _base64(bytes(svg)),
            '","attributes":[',
            _attributes(land),
            "]}"
        );
    }

    function contractURI() external view returns (string memory) {
        string memory json = string.concat(
            '{"name":"',
            name,
            '","description":"',
            DESCRIPTION,
            '","external_link":"',
            EXTERNAL_LINK,
            '","image":"data:image/svg+xml;base64,',
            _base64(bytes(art.emblem())),
            '"}'
        );
        return string.concat("data:application/json;base64,", _base64(bytes(json)));
    }

    function _attributes(Land memory land) private view returns (string memory) {
        string memory first = string.concat(
            '{"trait_type":"Score","value":',
            _int(score.score(land.grid)),
            '},{"trait_type":"Grid","value":"',
            land.cols == 6 ? "6 \xc3\x97 7" : "5 \xc3\x97 6",
            '"},{"trait_type":"Best element","value":"',
            art.name(_best(land.grid)),
            '"}'
        );
        return string.concat(
            first,
            ',{"trait_type":"Turns","value":',
            _u(land.turns),
            '},{"trait_type":"Minter","value":"',
            _hex(land.minter),
            '"},{"display_type":"date","trait_type":"Date","value":',
            _u(land.mintedAt),
            "}"
        );
    }

    function _best(uint256 grid) private view returns (uint256 best) {
        uint256 seen;
        int256 most;
        for (; grid != 0; grid >>= 5) {
            uint256 code = grid & 31;
            if (code == 0 || (seen >> code) & 1 == 1) continue;
            seen |= 1 << code;
            int256 points = score.points(code);
            if (best == 0 || points > most) (best, most) = (code, points);
        }
    }

    function _add(address to, uint256 tokenId) private {
        unchecked {
            _balance[to] += 1;
        }
        _owned[to].push(tokenId);
        _ownedIndex[tokenId] = _owned[to].length;
        _owner[tokenId] = to;
    }

    function _remove(address from, uint256 tokenId) private {
        uint256[] storage owned = _owned[from];
        uint256 i = _ownedIndex[tokenId] - 1;
        uint256 last = owned[owned.length - 1];
        owned[i] = last;
        _ownedIndex[last] = i + 1;
        owned.pop();
        delete _ownedIndex[tokenId];
        unchecked {
            _balance[from] -= 1;
        }
    }

    function _hex(address who) private pure returns (string memory) {
        bytes memory digits = "0123456789abcdef";
        bytes memory out = new bytes(42);
        out[0] = "0";
        out[1] = "x";
        uint160 value = uint160(who);
        for (uint256 i = 0; i < 40; i++) {
            out[41 - i] = digits[(value >> (i * 4)) & 15];
        }
        return string(out);
    }

    function _int(int256 value) private pure returns (string memory) {
        return value < 0 ? string.concat("-", _u(uint256(-value))) : _u(uint256(value));
    }

    function _u(uint256 value) private pure returns (string memory) {
        if (value == 0) return "0";
        uint256 length;
        for (uint256 n = value; n != 0; n /= 10) {
            length++;
        }
        bytes memory out = new bytes(length);
        for (; value != 0; value /= 10) {
            out[--length] = bytes1(uint8(48 + value % 10));
        }
        return string(out);
    }

    function _base64(bytes memory data) private pure returns (string memory result) {
        if (data.length == 0) return "";
        string memory table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        result = new string(4 * ((data.length + 2) / 3));
        assembly {
            let tablePtr := add(table, 1)
            let resultPtr := add(result, 32)
            let dataPtr := data
            let endPtr := add(data, mload(data))
            for {} lt(dataPtr, endPtr) {} {
                dataPtr := add(dataPtr, 3)
                let input := mload(dataPtr)
                mstore8(resultPtr, mload(add(tablePtr, and(shr(18, input), 0x3F))))
                resultPtr := add(resultPtr, 1)
                mstore8(resultPtr, mload(add(tablePtr, and(shr(12, input), 0x3F))))
                resultPtr := add(resultPtr, 1)
                mstore8(resultPtr, mload(add(tablePtr, and(shr(6, input), 0x3F))))
                resultPtr := add(resultPtr, 1)
                mstore8(resultPtr, mload(add(tablePtr, and(input, 0x3F))))
                resultPtr := add(resultPtr, 1)
            }
            switch mod(mload(data), 3)
            case 1 {
                mstore8(sub(resultPtr, 1), 0x3d)
                mstore8(sub(resultPtr, 2), 0x3d)
            }
            case 2 { mstore8(sub(resultPtr, 1), 0x3d) }
        }
    }
}

const withRows = (rows, changes) => rows.map((row, y) => changes[y] ?? row);

const MONSTER = [
    "................",
    "................",
    "...W........W...",
    "...WW......WW...",
    "....xxxppppq....",
    "...xxpppppppq...",
    "...xpyyppyypq...",
    "...ppyyppyypq...",
    "...pppppppppq...",
    "...pdWddddWdq...",
    "...pddddddddq...",
    "...pppppppppq...",
    "...pppppppppq...",
    "...qqqqqqqqqq...",
    "....ppq..ppq....",
    "...qqqq..qqqq...",
];

const BIG_MONSTER = [
    "....................",
    "....................",
    "....................",
    "...W............W...",
    "...WW..........WW...",
    "....WW........WW....",
    "....xxxxpppppppq....",
    "...xxpppppppppppq...",
    "...xppyyppppyyppq...",
    "...pppyyyppyyyppq...",
    "...pppyyyppyyyppq...",
    "...pppppppppppppq...",
    "...pdWddWddWddWdq...",
    "...pdWddddddddWdq...",
    "...pddddddddddddq...",
    "...pppppppppppppq...",
    "...pppppppppppppq...",
    "...qqqqqqqqqqqqqq...",
    "....pppq....pppq....",
    "...qqqqq....qqqqq...",
];

const GIANT_MONSTER = [
    "........................",
    "........................",
    "........................",
    "...W................W...",
    "...WW..............WW...",
    "....WW............WW....",
    "....WWW..........WWW....",
    "....xxxxxppppppppppq....",
    "...xxpppppppppppppppq...",
    "...xpppyyppppppyypppq...",
    "...ppppyyyppppyyypppq...",
    "...ppppyyyyppyyyypppq...",
    "...ppppyyyyppyyyypppq...",
    "...pppppppppppppppppq...",
    "...pdWWddWddddWddWWdq...",
    "...pdWWddddddddddWWdq...",
    "...pddWddddddddddWddq...",
    "...pddddddddddddddddq...",
    "...pppppppppppppppppq...",
    "...pppppppppppppppppq...",
    "...qqqqqqqqqqqqqqqqqq...",
    "....ppppq......ppppq....",
    "....ppppq......ppppq....",
    "...qqqqqq......qqqqqq...",
];

export const CREATURES = [
    {
        id: "monster",
        name: "Monster",
        rows: MONSTER,
        frameMs: 400,
        frames: [
            MONSTER,
            withRows(MONSTER, {
                2: "..W..........W..",
                11: "...pddddddddq...",
            }),
        ],
    },
    {
        id: "big-monster",
        name: "Big monster",
        rows: BIG_MONSTER,
        frameMs: 400,
        frames: [
            BIG_MONSTER,
            withRows(BIG_MONSTER, {
                3: "..W..............W..",
                15: "...pddddddddddddq...",
            }),
        ],
    },
    {
        id: "giant-monster",
        name: "Giant monster",
        rows: GIANT_MONSTER,
        frameMs: 400,
        frames: [
            GIANT_MONSTER,
            withRows(GIANT_MONSTER, {
                3: "..W..................W..",
                18: "...pddddddddddddddddq...",
            }),
        ],
    },
];

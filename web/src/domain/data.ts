import type { Archetype, Family, Matchup, OppRole, Position, PositionGroup, ScoutingField, StatCategory,
  StatColumn } from "./types";

// Data ported from the Python app's src/dynasty/domain.py (generated once, now the source of truth).
// Edit freely: the forms, tables and checks are driven from these lists.

export const POSITIONS = [
  "QB",
  "HB",
  "FB",
  "WR",
  "TE",
  "LT",
  "LG",
  "C",
  "RG",
  "RT",
  "LEDG",
  "REDG",
  "DT",
  "SAM",
  "MIKE",
  "WILL",
  "CB",
  "FS",
  "SS",
  "K",
  "P"
] as const;

export const POSITION_GROUPS: Record<Position, PositionGroup> = {
  "QB": "QB",
  "HB": "RB",
  "FB": "FB",
  "WR": "WR",
  "TE": "TE",
  "LT": "OL",
  "LG": "OL",
  "C": "OL",
  "RG": "OL",
  "RT": "OL",
  "LEDG": "DL",
  "REDG": "DL",
  "DT": "DL",
  "SAM": "LB",
  "MIKE": "LB",
  "WILL": "LB",
  "CB": "CB",
  "FS": "S",
  "SS": "S",
  "K": "K",
  "P": "P"
};

export const CLASS_YEARS = [
  "FR",
  "RS FR",
  "SO",
  "RS SO",
  "JR",
  "RS JR",
  "SR",
  "RS SR"
] as const;

export const DEV_TRAITS = [
  "Normal",
  "Impact",
  "Star",
  "Elite"
] as const;

export const ACQUIRED_VIA = [
  "initial_roster",
  "recruit",
  "transfer",
  "walk_on"
] as const;

export const DEPARTURE_REASONS = [
  "graduated",
  "drafted",
  "transferred",
  "other"
] as const;

export const LOCATIONS = [
  "home",
  "away",
  "neutral"
] as const;

export const GAME_TYPES = [
  "regular",
  "conference_championship",
  "bowl",
  "playoff_first_round",
  "playoff_quarterfinal",
  "playoff_semifinal",
  "national_championship"
] as const;

/** Conditions during the game. Stored as text, so this list can change freely. */
export const WEATHER: string[] = [
  "Clear",
  "Cloudy",
  "Rain",
  "Heavy rain",
  "Snow",
  "Heavy snow",
  "Windy",
  "Fog",
  "Dome",
];

export const GAME_TYPE_LABELS: Record<(typeof GAME_TYPES)[number], string> = {
  regular: "Regular season",
  conference_championship: "Conference championship",
  bowl: "Bowl",
  playoff_first_round: "Playoff: first round",
  playoff_quarterfinal: "Playoff: quarterfinal",
  playoff_semifinal: "Playoff: semifinal",
  national_championship: "Playoff: national championship",
};

export const RATING_PHASES = [
  "preseason",
  "postseason"
] as const;

/** Postseason team selections: All-American and All-Conference, each with 1st, 2nd, 3rd and freshman teams. */
export const ALL_AMERICAN_TEAMS = [
  "first",
  "second",
  "third",
  "freshman",
  "conference_first",
  "conference_second",
  "conference_third",
  "conference_freshman"
] as const;

export const TEAM_HONOR_LABELS: Record<(typeof ALL_AMERICAN_TEAMS)[number], string> = {
  first: "All-American 1st team",
  second: "All-American 2nd team",
  third: "All-American 3rd team",
  freshman: "Freshman All-American",
  conference_first: "All-Conference 1st team",
  conference_second: "All-Conference 2nd team",
  conference_third: "All-Conference 3rd team",
  conference_freshman: "All-Conference freshman team",
};

export const AWARD_RESULTS = [
  "winner",
  "finalist",
  "semifinalist"
] as const;

export const OFFENSE_STYLES: string[] = [
  "Air Raid",
  "Spread",
  "Spread Option",
  "Pro Style",
  "Multiple",
  "Power Run",
  "Pistol",
  "Run & Shoot",
  "Flexbone / Triple Option"
];

export const DEFENSE_STYLES: string[] = [
  "4-3",
  "3-4",
  "4-2-5",
  "3-3-5",
  "3-4 Odd",
  "Multiple",
  "Nickel / Dime heavy"
];

export const AWARDS: string[] = [
  "Heisman Trophy",
  "Maxwell Award",
  "Walter Camp Award",
  "Davey O'Brien Award",
  "Doak Walker Award",
  "Biletnikoff Award",
  "John Mackey Award",
  "Outland Trophy",
  "Bronko Nagurski Trophy",
  "Chuck Bednarik Award",
  "Butkus Award",
  "Jim Thorpe Award",
  "Lou Groza Award",
  "Ray Guy Award",
  "Freshman of the Year",
  "Conference Offensive Player of the Year",
  "Conference Defensive Player of the Year"
];

export const POSITION_ATTRIBUTES: Record<PositionGroup, string[]> = {
  "QB": [
    "Overall",
    "Throw Power",
    "Short Accuracy",
    "Medium Accuracy",
    "Deep Accuracy",
    "Throw on the Run",
    "Throw Under Pressure",
    "Play Action",
    "Break Sack",
    "Awareness",
    "Speed",
    "Acceleration",
    "Carrying",
    "Juke Move",
    "Stamina"
  ],
  "RB": [
    "Overall",
    "Speed",
    "Acceleration",
    "Agility",
    "Change of Direction",
    "Strength",
    "Carrying",
    "Ball Carrier Vision",
    "Break Tackle",
    "Trucking",
    "Juke Move",
    "Spin Move",
    "Stiff Arm",
    "Toughness",
    "Catching",
    "Short Route Running",
    "Pass Block",
    "Awareness",
    "Stamina"
  ],
  "FB": [
    "Overall",
    "Lead Block",
    "Run Block",
    "Impact Blocking",
    "Strength",
    "Awareness",
    "Carrying",
    "Trucking",
    "Catching",
    "Short Route Running",
    "Stamina"
  ],
  "WR": [
    "Overall",
    "Speed",
    "Acceleration",
    "Change of Direction",
    "Catching",
    "Catch in Traffic",
    "Spectacular Catch",
    "Short Route Running",
    "Medium Route Running",
    "Deep Route Running",
    "Release",
    "Jumping",
    "Strength",
    "Juke Move",
    "Ball Carrier Vision",
    "Awareness",
    "Stamina"
  ],
  "TE": [
    "Overall",
    "Catching",
    "Catch in Traffic",
    "Spectacular Catch",
    "Short Route Running",
    "Medium Route Running",
    "Release",
    "Speed",
    "Acceleration",
    "Carrying",
    "Run Block",
    "Pass Block",
    "Pass Block Finesse",
    "Strength",
    "Awareness",
    "Stamina"
  ],
  "OL": [
    "Overall",
    "Strength",
    "Run Block",
    "Run Block Power",
    "Run Block Finesse",
    "Pass Block",
    "Pass Block Power",
    "Pass Block Finesse",
    "Impact Blocking",
    "Lead Block",
    "Acceleration",
    "Agility",
    "Awareness",
    "Stamina"
  ],
  "DL": [
    "Overall",
    "Strength",
    "Block Shedding",
    "Power Moves",
    "Finesse Moves",
    "Pursuit",
    "Tackle",
    "Hit Power",
    "Speed",
    "Acceleration",
    "Play Recognition",
    "Awareness",
    "Stamina"
  ],
  "LB": [
    "Overall",
    "Tackle",
    "Hit Power",
    "Pursuit",
    "Play Recognition",
    "Block Shedding",
    "Strength",
    "Zone Coverage",
    "Man Coverage",
    "Speed",
    "Acceleration",
    "Change of Direction",
    "Power Moves",
    "Finesse Moves",
    "Awareness",
    "Stamina"
  ],
  "CB": [
    "Overall",
    "Speed",
    "Acceleration",
    "Change of Direction",
    "Man Coverage",
    "Zone Coverage",
    "Press",
    "Strength",
    "Play Recognition",
    "Tackle",
    "Jumping",
    "Catching",
    "Awareness",
    "Stamina"
  ],
  "S": [
    "Overall",
    "Speed",
    "Acceleration",
    "Zone Coverage",
    "Man Coverage",
    "Play Recognition",
    "Tackle",
    "Hit Power",
    "Pursuit",
    "Awareness",
    "Stamina"
  ],
  "K": [
    "Overall",
    "Kick Power",
    "Kick Accuracy"
  ],
  "P": [
    "Overall",
    "Kick Power",
    "Kick Accuracy"
  ]
};

export const RATING_HELP: Record<string, string> = {
  "Awareness": "The most widely read rating. Real changes at 70, 80 and 90: 70 = defenders try jump swats, rushers keep using moves; 80 = rushers counter to the other side; 80→90 = CPU QB reads speed up. Pass breakup chance averages Awareness with coverage: 6% at 80, 42% at 90.",
  "Stamina": "Full fatigue removes 40% of the Awareness above 25 (an 85 plays like a 61 when exhausted). Not in any archetype's Overall, so check it on every starter.",
  "Throw Power": "Max distance: about 46 yds at 75, 49 at 80, 56 at 90, 71 at 99.",
  "Release": "70 = good, 85 = elite release against press.",
  "Short Route Running": "70 = good, 85 = elite.",
  "Medium Route Running": "70 = good, 85 = elite.",
  "Deep Route Running": "70 = good, 85 = elite.",
  "Juke Move": "Animation tiers: 78 = second best, 90 = best.",
  "Trucking": "Animation tiers: 78 = second best, 90 = best.",
  "Stiff Arm": "Animation tiers: 78 = second best, 90 = best.",
  "Spin Move": "Animation tiers: 79 = second best, 88 = best.",
  "Catching": "User catch timing: about 5 frames of safe early window at 70, 20 at 96+.",
  "Catch in Traffic": "Around 70 it starts to offset tight coverage on All-American and Heisman.",
  "Pass Block": "Stunt pickup = 0.6 × Pass Block + 0.4 × Awareness.",
  "Finesse Moves": "Snap timing = 0.7 × Awareness + 0.3 × Finesse Moves."
};

export const POSITION_FAMILY: Record<Position, Family> = {
  "QB": "QB",
  "HB": "RB",
  "FB": "FB",
  "WR": "WR",
  "TE": "TE",
  "LT": "OL",
  "LG": "OL",
  "C": "OL",
  "RG": "OL",
  "RT": "OL",
  "LEDG": "EDGE",
  "REDG": "EDGE",
  "DT": "DT",
  "SAM": "LB",
  "MIKE": "LB",
  "WILL": "LB",
  "CB": "CB",
  "FS": "S",
  "SS": "S",
  "K": "K",
  "P": "P"
};

export const ARCHETYPES: Record<Family, Archetype[]> = {
  "QB": [
    {
      "name": "Pocket Passer",
      "builtOn": [
        "Medium Accuracy",
        "Deep Accuracy",
        "Short Accuracy",
        "Awareness"
      ],
      "strength": "Full-field reads from a clean pocket",
      "weakness": "Little escape when protection breaks"
    },
    {
      "name": "Backfield Creator",
      "builtOn": [
        "Awareness",
        "Medium Accuracy",
        "Throw on the Run"
      ],
      "strength": "Bootlegs and off-schedule throws",
      "weakness": "Can hold the ball and invite sacks"
    },
    {
      "name": "Dual Threat",
      "builtOn": [
        "Awareness",
        "Deep Accuracy",
        "Throw on the Run"
      ],
      "strength": "Stresses the run fit and the deep safety",
      "weakness": "Short and Medium Accuracy may lag"
    },
    {
      "name": "Pure Runner",
      "builtOn": [
        "Acceleration",
        "Carrying",
        "Juke Move",
        "Awareness"
      ],
      "strength": "An extra runner in the option game",
      "weakness": "Accuracy isn't in his top drivers"
    }
  ],
  "RB": [
    {
      "name": "East/West Playmaker",
      "builtOn": [
        "Juke Move",
        "Ball Carrier Vision",
        "Spin Move",
        "Acceleration"
      ],
      "strength": "Space, stretch and toss",
      "weakness": "Contact between the tackles"
    },
    {
      "name": "Backfield Threat",
      "builtOn": [
        "Agility",
        "Spin Move",
        "Acceleration",
        "Short Route Running"
      ],
      "strength": "Mismatch receiver on linebackers",
      "weakness": "Short yardage"
    },
    {
      "name": "Contact Seeker",
      "builtOn": [
        "Toughness",
        "Stiff Arm",
        "Ball Carrier Vision",
        "Carrying"
      ],
      "strength": "Repeated inside carries",
      "weakness": "Long speed and routes"
    },
    {
      "name": "Elusive Bruiser",
      "builtOn": [
        "Juke Move",
        "Trucking",
        "Ball Carrier Vision",
        "Stiff Arm"
      ],
      "strength": "Most complete runner",
      "weakness": "Usually not a specialist receiver"
    },
    {
      "name": "North/South Receiver",
      "builtOn": [
        "Short Route Running",
        "Stiff Arm",
        "Strength"
      ],
      "strength": "Physical checkdown target",
      "weakness": "Making defenders miss"
    },
    {
      "name": "North/South Blocker",
      "builtOn": [
        "Awareness",
        "Strength",
        "Trucking"
      ],
      "strength": "Protection and downhill runs",
      "weakness": "Breakaway speed"
    }
  ],
  "FB": [
    {
      "name": "Blocking",
      "builtOn": [
        "Lead Block",
        "Awareness",
        "Run Block"
      ],
      "strength": "Isolation, power, goal line",
      "weakness": "Little threat with the ball"
    },
    {
      "name": "Utility",
      "builtOn": [
        "Carrying",
        "Impact Blocking",
        "Short Route Running"
      ],
      "strength": "Flats, dives, split-flow blocks",
      "weakness": "Weaker lead blocker"
    }
  ],
  "WR": [
    {
      "name": "Speedster",
      "builtOn": [
        "Deep Route Running",
        "Catching",
        "Speed",
        "Acceleration"
      ],
      "strength": "Clears out safeties, takes deep shots",
      "weakness": "Press and contested catches"
    },
    {
      "name": "Route Artist",
      "builtOn": [
        "Medium Route Running",
        "Short Route Running",
        "Release",
        "Catching"
      ],
      "strength": "Separates from man at every depth",
      "weakness": "Smaller size and blocking"
    },
    {
      "name": "Elusive Route Runner",
      "builtOn": [
        "Change of Direction",
        "Catching",
        "Juke Move",
        "Medium Route Running"
      ],
      "strength": "Option routes and yards after the catch",
      "weakness": "Physical corners at the line"
    },
    {
      "name": "Physical Route Runner",
      "builtOn": [
        "Short Route Running",
        "Release",
        "Catch in Traffic"
      ],
      "strength": "Boundary X receiver against press",
      "weakness": "Pure top-end speed"
    },
    {
      "name": "Contested Specialist",
      "builtOn": [
        "Jumping",
        "Spectacular Catch",
        "Catch in Traffic"
      ],
      "strength": "Fades, red zone, third down",
      "weakness": "Separation on sharp breaks"
    },
    {
      "name": "Gritty Possession",
      "builtOn": [
        "Short Route Running",
        "Catching",
        "Catch in Traffic"
      ],
      "strength": "Chains, blocking, run-pass options",
      "weakness": "Deep separation"
    },
    {
      "name": "Gadget",
      "builtOn": [
        "Acceleration",
        "Ball Carrier Vision",
        "Change of Direction"
      ],
      "strength": "Screens, jet sweeps, touch passes",
      "weakness": "Full route tree"
    }
  ],
  "TE": [
    {
      "name": "Vertical Threat",
      "builtOn": [
        "Spectacular Catch",
        "Catching",
        "Awareness",
        "Release"
      ],
      "strength": "Seams against linebackers and split safeties",
      "weakness": "Inline run blocking"
    },
    {
      "name": "Physical Route Runner",
      "builtOn": [
        "Medium Route Running",
        "Acceleration",
        "Catch in Traffic"
      ],
      "strength": "Crossers, digs, isolated matchups",
      "weakness": "Blocking stronger edges"
    },
    {
      "name": "Pure Possession",
      "builtOn": [
        "Medium Route Running",
        "Carrying",
        "Awareness"
      ],
      "strength": "Sit-down routes against zone",
      "weakness": "Running past anyone"
    },
    {
      "name": "Gritty Possession",
      "builtOn": [
        "Catching",
        "Awareness",
        "Pass Block",
        "Run Block"
      ],
      "strength": "True every-down tight end",
      "weakness": "No single dominant trait"
    },
    {
      "name": "Pure Blocker",
      "builtOn": [
        "Pass Block Finesse",
        "Run Block",
        "Strength"
      ],
      "strength": "A sixth lineman",
      "weakness": "Little route threat"
    }
  ],
  "OL": [
    {
      "name": "Pass Protector",
      "builtOn": [
        "Awareness",
        "Pass Block",
        "Pass Block Power",
        "Pass Block Finesse"
      ],
      "strength": "Dropback protection and stunts",
      "weakness": "Moving defenders in the run game"
    },
    {
      "name": "Raw Strength",
      "builtOn": [
        "Run Block Power",
        "Pass Block Power",
        "Impact Blocking"
      ],
      "strength": "Double teams and bull rushes",
      "weakness": "Quick edges and long pulls"
    },
    {
      "name": "Agile",
      "builtOn": [
        "Awareness",
        "Run Block Finesse",
        "Impact Blocking"
      ],
      "strength": "Reach blocks, pulls, screens",
      "weakness": "Heavy tackles over his nose"
    },
    {
      "name": "Well-Rounded",
      "builtOn": [
        "Run Block",
        "Run Block Power",
        "Run Block Finesse"
      ],
      "strength": "Schemes that mix zone and gap runs",
      "weakness": "No matchup he dominates"
    }
  ],
  "EDGE": [
    {
      "name": "Speed Rusher",
      "builtOn": [
        "Acceleration",
        "Tackle",
        "Speed",
        "Finesse Moves"
      ],
      "strength": "Wide rush on passing downs",
      "weakness": "Runs straight at him"
    },
    {
      "name": "Power Rusher",
      "builtOn": [
        "Power Moves",
        "Speed",
        "Acceleration",
        "Strength"
      ],
      "strength": "Collapses the edge, three-down end",
      "weakness": "Finesse counters, dropping in coverage"
    },
    {
      "name": "Pure Power",
      "builtOn": [
        "Strength",
        "Hit Power",
        "Block Shedding"
      ],
      "strength": "Sets a heavy edge, slides inside",
      "weakness": "Chasing mobile quarterbacks"
    },
    {
      "name": "Edge Setter",
      "builtOn": [
        "Play Recognition",
        "Tackle",
        "Block Shedding"
      ],
      "strength": "Outside runs and option",
      "weakness": "Third-and-long rush"
    }
  ],
  "DT": [
    {
      "name": "Gap Specialist",
      "builtOn": [
        "Tackle",
        "Block Shedding",
        "Strength"
      ],
      "strength": "Nose who holds against double teams",
      "weakness": "Little pass rush"
    },
    {
      "name": "Power Rusher",
      "builtOn": [
        "Power Moves",
        "Awareness",
        "Strength"
      ],
      "strength": "Pushes the pocket up the middle",
      "weakness": "Lateral runs"
    },
    {
      "name": "Pure Power",
      "builtOn": [
        "Power Moves",
        "Block Shedding",
        "Strength"
      ],
      "strength": "Early-down two-way tackle",
      "weakness": "Range and stamina"
    },
    {
      "name": "Speed Rusher",
      "builtOn": [
        "Finesse Moves",
        "Awareness",
        "Tackle"
      ],
      "strength": "Attacks one gap, runs stunts",
      "weakness": "Double teams and gap runs"
    }
  ],
  "LB": [
    {
      "name": "Lurker",
      "builtOn": [
        "Tackle",
        "Zone Coverage",
        "Awareness",
        "Acceleration"
      ],
      "strength": "Middle zones and passing downs",
      "weakness": "Guards climbing to him"
    },
    {
      "name": "Signal Caller",
      "builtOn": [
        "Tackle",
        "Pursuit",
        "Play Recognition"
      ],
      "strength": "Finds the ball, cleans up runs",
      "weakness": "Man coverage on fast targets"
    },
    {
      "name": "Thumper",
      "builtOn": [
        "Tackle",
        "Pursuit",
        "Awareness",
        "Strength"
      ],
      "strength": "Downhill fits against heavy sets",
      "weakness": "Space, and tight ends up the seam"
    }
  ],
  "CB": [
    {
      "name": "Bump and Run",
      "builtOn": [
        "Acceleration",
        "Speed",
        "Man Coverage",
        "Press"
      ],
      "strength": "Isolated press-man",
      "weakness": "Zone eyes and run support"
    },
    {
      "name": "Boundary",
      "builtOn": [
        "Acceleration",
        "Play Recognition",
        "Change of Direction",
        "Tackle"
      ],
      "strength": "Short side, slot, run support",
      "weakness": "Coverage ratings aren't in his top five"
    },
    {
      "name": "Field",
      "builtOn": [
        "Speed",
        "Acceleration",
        "Man Coverage",
        "Zone Coverage"
      ],
      "strength": "Covers the wide side in any call",
      "weakness": "Physical receivers"
    },
    {
      "name": "Zone",
      "builtOn": [
        "Zone Coverage",
        "Acceleration",
        "Speed",
        "Awareness"
      ],
      "strength": "Cover 2, Cover 3, Quarters",
      "weakness": "Press isn't in his top five"
    }
  ],
  "S": [
    {
      "name": "Coverage Specialist",
      "builtOn": [
        "Awareness",
        "Zone Coverage",
        "Speed"
      ],
      "strength": "Deep middle, halves, quarters",
      "weakness": "Taking on blocks in the box"
    },
    {
      "name": "Box Specialist",
      "builtOn": [
        "Tackle",
        "Play Recognition",
        "Awareness"
      ],
      "strength": "Eighth man in the box, tight ends",
      "weakness": "Deep range"
    },
    {
      "name": "Hybrid",
      "builtOn": [
        "Pursuit",
        "Awareness",
        "Tackle",
        "Speed"
      ],
      "strength": "Rotates between deep and the box",
      "weakness": "Master of neither job"
    }
  ],
  "K": [
    {
      "name": "Accurate",
      "builtOn": [
        "Kick Accuracy"
      ],
      "strength": "Makes the kicks he should",
      "weakness": "Range on long field goals"
    },
    {
      "name": "Power",
      "builtOn": [
        "Kick Power"
      ],
      "strength": "Long field goals and touchbacks",
      "weakness": "Consistency"
    }
  ],
  "P": [
    {
      "name": "Accurate",
      "builtOn": [
        "Kick Accuracy"
      ],
      "strength": "Pins punts inside the 20",
      "weakness": "Distance"
    },
    {
      "name": "Power",
      "builtOn": [
        "Kick Power"
      ],
      "strength": "Flips field position",
      "weakness": "Placement"
    }
  ]
};

export const MATCHUPS: Matchup[] = [
  {
    "family": "WR",
    "archetype": "Speedster",
    "attack": [
      [
        "CB",
        "Zone"
      ]
    ],
    "careful": [
      [
        "CB",
        "Bump and Run"
      ]
    ],
    "attackText": "Zone corner in off coverage",
    "carefulText": "Bump and Run in press",
    "why": "Speed needs a clean release"
  },
  {
    "family": "WR",
    "archetype": "Route Artist",
    "attack": [
      [
        "CB",
        "Bump and Run"
      ],
      [
        "CB",
        "Field"
      ]
    ],
    "careful": [
      [
        "CB",
        "Zone"
      ]
    ],
    "attackText": "Bump and Run playing off, Field",
    "carefulText": "Zone corner sitting on the break",
    "why": "Route breaks matter most against man"
  },
  {
    "family": "WR",
    "archetype": "Elusive Route Runner",
    "attack": [
      [
        "CB",
        "Bump and Run"
      ]
    ],
    "careful": [
      [
        "CB",
        "Boundary"
      ]
    ],
    "attackText": "Bump and Run in space, linebackers",
    "carefulText": "Boundary corner in the slot",
    "why": "Boundary corners also build on Change of Direction"
  },
  {
    "family": "WR",
    "archetype": "Physical Route Runner",
    "attack": [
      [
        "CB",
        "Zone"
      ],
      [
        "CB",
        "Field"
      ]
    ],
    "careful": [
      [
        "CB",
        "Bump and Run"
      ]
    ],
    "attackText": "Zone or Field corner in press",
    "carefulText": "Bump and Run with high Press",
    "why": "Release and strength win the first two yards"
  },
  {
    "family": "WR",
    "archetype": "Contested Specialist",
    "attack": [],
    "careful": [],
    "attackText": "Shorter corners, especially in the red zone",
    "carefulText": "A corner with high Awareness and the Knockout ability",
    "why": "Breakups and knockouts cancel jump balls"
  },
  {
    "family": "WR",
    "archetype": "Gritty Possession",
    "attack": [
      [
        "CB",
        "Zone"
      ]
    ],
    "careful": [
      [
        "CB",
        "Bump and Run"
      ]
    ],
    "attackText": "Zone corners, soft Cover 3",
    "carefulText": "Bump and Run alone outside",
    "why": "He finds space better than he creates it"
  },
  {
    "family": "WR",
    "archetype": "Gadget",
    "attack": [],
    "careful": [
      [
        "CB",
        "Boundary"
      ]
    ],
    "attackText": "Corners with low Tackle",
    "carefulText": "Boundary corner",
    "why": "Boundary corners tackle well and read plays quickly"
  },
  {
    "family": "TE",
    "archetype": "Vertical Threat",
    "attack": [
      [
        "LB",
        "Thumper"
      ],
      [
        "S",
        "Box Specialist"
      ]
    ],
    "careful": [
      [
        "S",
        "Coverage Specialist"
      ]
    ],
    "attackText": "Thumper, Box Specialist",
    "carefulText": "Coverage Specialist",
    "why": ""
  },
  {
    "family": "TE",
    "archetype": "Physical Route Runner",
    "attack": [
      [
        "LB",
        "Signal Caller"
      ]
    ],
    "careful": [
      [
        "S",
        "Hybrid"
      ]
    ],
    "attackText": "Signal Caller in man",
    "carefulText": "Hybrid safety",
    "why": ""
  },
  {
    "family": "TE",
    "archetype": "Pure Possession",
    "attack": [
      [
        "LB",
        "Thumper"
      ]
    ],
    "careful": [
      [
        "LB",
        "Lurker"
      ]
    ],
    "attackText": "Zones with a Thumper underneath",
    "carefulText": "Lurker",
    "why": ""
  },
  {
    "family": "TE",
    "archetype": "Gritty Possession",
    "attack": [
      [
        "LB",
        "Thumper"
      ]
    ],
    "careful": [
      [
        "LB",
        "Lurker"
      ]
    ],
    "attackText": "Zones with a Thumper underneath",
    "carefulText": "Lurker",
    "why": ""
  },
  {
    "family": "TE",
    "archetype": "Pure Blocker",
    "attack": [
      [
        "EDGE",
        "Speed Rusher"
      ]
    ],
    "careful": [
      [
        "EDGE",
        "Edge Setter"
      ]
    ],
    "attackText": "Speed Rusher end",
    "carefulText": "Edge Setter",
    "why": ""
  },
  {
    "family": "RB",
    "archetype": "Backfield Threat",
    "attack": [
      [
        "LB",
        "Thumper"
      ],
      [
        "LB",
        "Signal Caller"
      ]
    ],
    "careful": [
      [
        "LB",
        "Lurker"
      ]
    ],
    "attackText": "Any Thumper or Signal Caller in man",
    "carefulText": "Lurker, or a safety walked down",
    "why": ""
  },
  {
    "family": "RB",
    "archetype": "East/West Playmaker",
    "attack": [
      [
        "LB",
        "Thumper"
      ]
    ],
    "careful": [
      [
        "S",
        "Hybrid"
      ],
      [
        "EDGE",
        "Edge Setter"
      ]
    ],
    "attackText": "Thumper in space",
    "carefulText": "Hybrid safety, Edge Setter",
    "why": ""
  },
  {
    "family": "RB",
    "archetype": "Contact Seeker",
    "attack": [
      [
        "LB",
        "Lurker"
      ],
      [
        "S",
        "Coverage Specialist"
      ]
    ],
    "careful": [
      [
        "LB",
        "Thumper"
      ],
      [
        "DT",
        "Gap Specialist"
      ]
    ],
    "attackText": "Lurker, Coverage Specialist",
    "carefulText": "Thumper, Gap Specialist",
    "why": ""
  },
  {
    "family": "RB",
    "archetype": "Elusive Bruiser",
    "attack": [],
    "careful": [
      [
        "LB",
        "Thumper"
      ]
    ],
    "attackText": "Nickel and dime boxes",
    "carefulText": "Heavy box with a Thumper",
    "why": ""
  },
  {
    "family": "OL",
    "archetype": "Pass Protector",
    "attack": [
      [
        "EDGE",
        "Speed Rusher"
      ],
      [
        "DT",
        "Speed Rusher"
      ],
      [
        "EDGE",
        "Power Rusher"
      ],
      [
        "DT",
        "Power Rusher"
      ]
    ],
    "careful": [
      [
        "EDGE",
        "Pure Power"
      ],
      [
        "DT",
        "Pure Power"
      ]
    ],
    "attackText": "Speed and Power Rushers, stunts",
    "carefulText": "Pure Power on run downs",
    "why": "Help him with double teams and zone runs"
  },
  {
    "family": "OL",
    "archetype": "Raw Strength",
    "attack": [
      [
        "EDGE",
        "Pure Power"
      ],
      [
        "DT",
        "Pure Power"
      ],
      [
        "DT",
        "Gap Specialist"
      ]
    ],
    "careful": [
      [
        "EDGE",
        "Speed Rusher"
      ],
      [
        "DT",
        "Speed Rusher"
      ]
    ],
    "attackText": "Pure Power, Gap Specialist",
    "carefulText": "Speed Rusher",
    "why": "Help him with a chip, slide or quick throw"
  },
  {
    "family": "OL",
    "archetype": "Agile",
    "attack": [
      [
        "EDGE",
        "Speed Rusher"
      ],
      [
        "DT",
        "Speed Rusher"
      ]
    ],
    "careful": [
      [
        "DT",
        "Gap Specialist"
      ],
      [
        "EDGE",
        "Pure Power"
      ],
      [
        "DT",
        "Pure Power"
      ]
    ],
    "attackText": "Speed Rusher, linebackers in space",
    "carefulText": "Gap Specialist, Pure Power",
    "why": "Help him with angles, reach blocks, double teams"
  },
  {
    "family": "OL",
    "archetype": "Well-Rounded",
    "attack": [],
    "careful": [],
    "attackText": "Average rushers of any type",
    "carefulText": "The other team's best rusher",
    "why": "Help him with a slide toward the threat"
  },
  {
    "family": "QB",
    "archetype": "Pocket Passer",
    "attack": [],
    "careful": [],
    "attackText": "Zone shells with four rushers",
    "carefulText": "Interior pressure",
    "why": ""
  },
  {
    "family": "QB",
    "archetype": "Backfield Creator",
    "attack": [],
    "careful": [],
    "attackText": "Man coverage with backs turned",
    "carefulText": "Disciplined contain and a spy",
    "why": ""
  },
  {
    "family": "QB",
    "archetype": "Dual Threat",
    "attack": [],
    "careful": [
      [
        "EDGE",
        "Edge Setter"
      ],
      [
        "S",
        "Hybrid"
      ]
    ],
    "attackText": "Man coverage, light boxes",
    "carefulText": "Edge Setter end, Hybrid safety",
    "why": ""
  },
  {
    "family": "QB",
    "archetype": "Pure Runner",
    "attack": [],
    "careful": [],
    "attackText": "Two-high shells with light boxes",
    "carefulText": "Loaded boxes that force throws",
    "why": ""
  }
];

export const CATEGORIES: StatCategory[] = [
  {
    "key": "passing",
    "label": "Passing",
    "sortBy": "yards",
    "columns": [
      {
        "name": "completions",
        "label": "Cmp",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "attempts",
        "label": "Att",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "yards",
        "label": "Yds",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "touchdowns",
        "label": "TD",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "interceptions",
        "label": "Int",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "sacks",
        "label": "Sacked",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "long",
        "label": "Long",
        "agg": "max",
        "isFloat": false
      }
    ]
  },
  {
    "key": "rushing",
    "label": "Rushing",
    "sortBy": "yards",
    "columns": [
      {
        "name": "attempts",
        "label": "Att",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "yards",
        "label": "Yds",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "touchdowns",
        "label": "TD",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "fumbles",
        "label": "Fum",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "long",
        "label": "Long",
        "agg": "max",
        "isFloat": false
      },
      {
        "name": "broken_tackles",
        "label": "Broken tackles",
        "agg": "sum",
        "isFloat": false
      }
    ]
  },
  {
    "key": "receiving",
    "label": "Receiving",
    "sortBy": "yards",
    "columns": [
      {
        "name": "receptions",
        "label": "Rec",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "yards",
        "label": "Yds",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "touchdowns",
        "label": "TD",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "long",
        "label": "Long",
        "agg": "max",
        "isFloat": false
      },
      {
        "name": "drops",
        "label": "Drops",
        "agg": "sum",
        "isFloat": false
      }
    ]
  },
  {
    "key": "defense",
    "label": "Defense",
    "sortBy": "tackles",
    "columns": [
      {
        "name": "tackles",
        "label": "Tkl",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "tackles_for_loss",
        "label": "TFL",
        "agg": "sum",
        "isFloat": true
      },
      {
        "name": "sacks",
        "label": "Sacks",
        "agg": "sum",
        "isFloat": true
      },
      {
        "name": "interceptions",
        "label": "Int",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "int_return_yards",
        "label": "Int Yds",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "passes_defended",
        "label": "PD",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "forced_fumbles",
        "label": "FF",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "fumble_recoveries",
        "label": "FR",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "defensive_tds",
        "label": "Def TD",
        "agg": "sum",
        "isFloat": false
      }
    ]
  },
  {
    "key": "kicking",
    "label": "Kicking",
    "sortBy": "fg_made",
    "columns": [
      {
        "name": "fg_made",
        "label": "FGM",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "fg_attempts",
        "label": "FGA",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "fg_long",
        "label": "FG Long",
        "agg": "max",
        "isFloat": false
      },
      {
        "name": "xp_made",
        "label": "XPM",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "xp_attempts",
        "label": "XPA",
        "agg": "sum",
        "isFloat": false
      }
    ]
  },
  {
    "key": "punting",
    "label": "Punting",
    "sortBy": "punt_yards",
    "columns": [
      {
        "name": "punts",
        "label": "Punts",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "punt_yards",
        "label": "Yds",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "punt_long",
        "label": "Long",
        "agg": "max",
        "isFloat": false
      },
      {
        "name": "inside_20",
        "label": "In 20",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "touchbacks",
        "label": "TB",
        "agg": "sum",
        "isFloat": false
      }
    ]
  },
  {
    "key": "returns",
    "label": "Returns",
    "sortBy": "kick_return_yards",
    "columns": [
      {
        "name": "kick_returns",
        "label": "KR",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "kick_return_yards",
        "label": "KR Yds",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "kick_return_tds",
        "label": "KR TD",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "punt_returns",
        "label": "PR",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "punt_return_yards",
        "label": "PR Yds",
        "agg": "sum",
        "isFloat": false
      },
      {
        "name": "punt_return_tds",
        "label": "PR TD",
        "agg": "sum",
        "isFloat": false
      }
    ]
  }
];

export const TEAM_STATS: { name: string; label: string }[] = [
  {
    "name": "first_downs",
    "label": "First downs"
  },
  {
    "name": "total_yards",
    "label": "Total yards"
  },
  {
    "name": "pass_completions",
    "label": "Pass completions"
  },
  {
    "name": "pass_attempts",
    "label": "Pass attempts"
  },
  {
    "name": "pass_yards",
    "label": "Pass yards"
  },
  {
    "name": "pass_tds",
    "label": "Pass TDs"
  },
  {
    "name": "rush_attempts",
    "label": "Rush attempts"
  },
  {
    "name": "rush_yards",
    "label": "Rush yards"
  },
  {
    "name": "rush_tds",
    "label": "Rush TDs"
  },
  {
    "name": "sacks_allowed",
    "label": "Sacks allowed"
  },
  {
    "name": "interceptions_thrown",
    "label": "Interceptions thrown"
  },
  {
    "name": "fumbles_lost",
    "label": "Fumbles lost"
  },
  {
    "name": "third_down_conv",
    "label": "3rd down conversions"
  },
  {
    "name": "third_down_att",
    "label": "3rd down attempts"
  },
  {
    "name": "fourth_down_conv",
    "label": "4th down conversions"
  },
  {
    "name": "fourth_down_att",
    "label": "4th down attempts"
  },
  {
    "name": "red_zone_tds",
    "label": "Red zone TDs"
  },
  {
    "name": "red_zone_att",
    "label": "Red zone trips"
  },
  {
    "name": "penalties",
    "label": "Penalties"
  },
  {
    "name": "penalty_yards",
    "label": "Penalty yards"
  }
];

export const SCOUTING_FIELDS: ScoutingField[] = [
  {
    "name": "opp_rank",
    "label": "AP rank (blank = unranked)",
    "kind": "int",
    "group": "Profile"
  },
  {
    "name": "opp_wins",
    "label": "Wins entering",
    "kind": "int",
    "group": "Profile"
  },
  {
    "name": "opp_losses",
    "label": "Losses entering",
    "kind": "int",
    "group": "Profile"
  },
  {
    "name": "opp_team_overall",
    "label": "Team OVR",
    "kind": "int",
    "group": "Profile"
  },
  {
    "name": "opp_offense_overall",
    "label": "Offense OVR",
    "kind": "int",
    "group": "Profile"
  },
  {
    "name": "opp_defense_overall",
    "label": "Defense OVR",
    "kind": "int",
    "group": "Profile"
  },
  {
    "name": "opp_sos_rank",
    "label": "SOS rank",
    "kind": "int",
    "group": "National ranks"
  },
  {
    "name": "opp_off_pass_rank",
    "label": "Pass offense",
    "kind": "int",
    "group": "National ranks"
  },
  {
    "name": "opp_off_rush_rank",
    "label": "Rush offense",
    "kind": "int",
    "group": "National ranks"
  },
  {
    "name": "opp_def_total_rank",
    "label": "Total defense",
    "kind": "int",
    "group": "National ranks"
  },
  {
    "name": "opp_def_pass_rank",
    "label": "Pass defense",
    "kind": "int",
    "group": "National ranks"
  },
  {
    "name": "opp_def_rush_rank",
    "label": "Rush defense",
    "kind": "int",
    "group": "National ranks"
  },
  {
    "name": "opp_offense_style",
    "label": "Offensive style",
    "kind": "offense_style",
    "group": "Style"
  },
  {
    "name": "opp_defense_style",
    "label": "Defensive style",
    "kind": "defense_style",
    "group": "Style"
  }
];

export const OPP_PLAYER_ID_COLS: string[] = [
  "name",
  "position",
  "class_year",
  "overall",
  "archetype"
];

export const OPP_PLAYER_STATS: StatColumn[] = [
  {
    "name": "games",
    "label": "GP",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "completions",
    "label": "Cmp",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "attempts",
    "label": "Att",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "yards",
    "label": "Yds",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "touchdowns",
    "label": "TD",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "interceptions",
    "label": "Int",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "receptions",
    "label": "Rec",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "tackles",
    "label": "Tkl",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "sacks",
    "label": "Sacks",
    "agg": "sum",
    "isFloat": true
  },
  {
    "name": "vs_completions",
    "label": "Cmp vs us",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "vs_attempts",
    "label": "Att vs us",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "vs_yards",
    "label": "Yds vs us",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "vs_touchdowns",
    "label": "TD vs us",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "vs_interceptions",
    "label": "Int vs us",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "vs_receptions",
    "label": "Rec vs us",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "vs_tackles",
    "label": "Tkl vs us",
    "agg": "sum",
    "isFloat": false
  },
  {
    "name": "vs_sacks",
    "label": "Sacks vs us",
    "agg": "sum",
    "isFloat": true
  }
];

export const OPP_ROLES: OppRole[] = [
  {
    "key": "passer",
    "label": "Passers",
    "help": "Their QB(s). Row 1 = starter.",
    "positions": [
      "QB"
    ],
    "seasonCols": [
      "games",
      "completions",
      "attempts",
      "yards",
      "touchdowns",
      "interceptions"
    ],
    "gameCols": [
      "vs_completions",
      "vs_attempts",
      "vs_yards",
      "vs_touchdowns",
      "vs_interceptions"
    ],
    "defaultRows": 1
  },
  {
    "key": "rusher",
    "label": "Rushers",
    "help": "Their leading rushers. Row 1 = their rushing leader.",
    "positions": [
      "HB",
      "QB",
      "FB",
      "WR"
    ],
    "seasonCols": [
      "games",
      "attempts",
      "yards",
      "touchdowns"
    ],
    "gameCols": [
      "vs_attempts",
      "vs_yards",
      "vs_touchdowns"
    ],
    "defaultRows": 2
  },
  {
    "key": "receiver",
    "label": "Receivers",
    "help": "Their top receivers. Include both the receptions leader and the yards leader.",
    "positions": [
      "WR",
      "TE",
      "HB",
      "FB"
    ],
    "seasonCols": [
      "games",
      "receptions",
      "yards",
      "touchdowns"
    ],
    "gameCols": [
      "vs_receptions",
      "vs_yards",
      "vs_touchdowns"
    ],
    "defaultRows": 3
  },
  {
    "key": "defender",
    "label": "Defenders",
    "help": "Optional: their tackles / sacks / INT leaders.",
    "positions": [
      "LEDG",
      "REDG",
      "DT",
      "SAM",
      "MIKE",
      "WILL",
      "CB",
      "FS",
      "SS"
    ],
    "seasonCols": [
      "games",
      "tackles",
      "sacks",
      "interceptions"
    ],
    "gameCols": [
      "vs_tackles",
      "vs_sacks",
      "vs_interceptions"
    ],
    "defaultRows": 2
  }
];

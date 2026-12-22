/** The files the pipeline writes (pipeline/firstclear/export.py and record.py). Used by the type checker only. */

/** One line of a scouting sheet, as it looked the day before. Shares are chances between 0 and 1. */
export interface SheetLine {
  id: string;
  area: string;
  text: string;
  /** happened this often in the last 20 games in which it could */
  times: number;
  games: number;
  league: number;
  expect: number;
  standsOut?: boolean;
  kept?: boolean;
  /** only for lines that stand out or are kept: one character per game of the season, oldest first, 1 or 0 */
  soFar?: string;
  /** the same: times and games in the last 45 days */
  recent?: [number, number];
  /** forecast from the team's own games, given where the other team changes it */
  alone?: number;
  /** opening bans: chance that their five pick it, the same for an average five, and the two pushes in log-odds */
  aim?: [number, number, number, number];
  /** first clears only: league and forecast on the blue and on the red side */
  bySide?: [[number, number], [number, number]];
  /** one character per game of the series: 1, 0 or - where it could not happen */
  results?: string;
}

export type Role = "top" | "jng" | "mid" | "bot" | "sup";
export type Action = [turn: number, act: "pick" | "ban", team: 0 | 1, champion: string, role: Role | ""];

export interface PlayedGame {
  side: "blue" | "red";
  firstPick: 0 | 1;
  won: boolean;
  seconds: number;
  draft: Action[];
}

export interface PlayerPicks {
  role: Role;
  name: string;
  own: Record<string, [taken: number, open: number]>;
}

/** The usual first camps of a jungler on one side of the map */
export interface Starts {
  games: number;
  topside: number;
  /** places, and in how many games */
  routes: [places: number[], games: number][];
}

/** Points from the league, summed over the games of one match */
export interface Landed {
  games: number;
  claimed: number;
  delivered: number;
}

export interface SeriesEntry {
  id: string;
  against: string;
  date: string;
  score?: [number, number];
  event?: string;
  stage?: string;
  /** how the sheet about the opponent did: lines in focus, and the others that stood out */
  landed?: { kept: Landed; aside: Landed };
  /** chance that our team wins one game and the series, known before the first draft, and the wins a series takes */
  odds: { game: number; series: number; need: number };
  lines: number;
  standsOut: number;
  kept: number;
}

/** How the favourites did: chance they were given, share that won, and the same in four steps from close to clear. */
export interface OddsScore {
  series: number;
  loss: number;
  coin: number;
  said: number;
  won: number;
  steps: { said: number; won: number; n: number }[];
}

/** In every pair, index 0 is our team and 1 the opponent. */
export interface SeriesFile extends SeriesEntry {
  before: string;
  teams: [Team, Team];
  sheets: [SheetLine[], SheetLine[]];
  picks: {
    trust: number;
    roles: Record<Role, Record<string, [rate: number, banned: number]>>;
    players: [PlayerPicks[], PlayerPicks[]];
  };
  /** what is known about the order of a draft on that morning, champions in the order of the index */
  moves: { roles: number[][][]; early: number[][]; bans: number[] };
  pools: [Pool[], Pool[]];
  firstThree: [Record<Role, [number, number][]>, Record<Role, [number, number][]>];
  games: PlayedGame[];
  starts: [Record<"blue" | "red", Starts>, Record<"blue" | "red", Starts>];
  /** per game, where the jungler was every 15 seconds: a place as a digit in base 36, or a dash */
  places: [string[], string[]];
  chances: string;
}
export interface Team {
  name: string;
  lineup: Record<Role, string>;
  /** day of the newest known game before this match */
  newest: string | null;
  /** players whose newest game was for another team, and for which */
  elsewhere: Record<string, string>;
  /** players without a known game this season */
  unseen: string[];
}
export interface Pool {
  role: Role;
  name: string;
  games: Record<string, number>;
}

export interface Index {
  madeUp: boolean;
  us: string;
  league: string;
  season: number;
  lastMatch: string;
  rules: {
    sheetGames: number;
    standsOut: number;
    enough: number;
    enoughPicks: number;
    kept: number;
    recentDays: number;
    oldDays: number;
  };
  champions: string[];
  /** how much each part of the draft forecast counts */
  moves: Record<"first" | "second" | "ban", number[]>;
  /** everybody who played for us or against us, to recognise names in pasted lines */
  players: Record<string, Role>;
  map: {
    places: string[];
    /** game units, for every place */
    centres: [number, number][];
    /** 1 on the topside, 0 on the botside, a half for mid lane and the bases */
    topside: number[];
    /** seconds of game time the tables know */
    clock: number[];
    /** the picture has grid x grid cells; `cells` gives the place of each, as a digit in base 36, or a dot */
    grid: number;
    cells: string;
  };
  series: SeriesEntry[];
}

export interface Claim {
  lines: number;
  claimed: number;
  delivered: number;
  range: [number, number];
}
export interface Mean {
  mean: number;
  range: [number, number];
}
export interface Habit {
  area: string;
  about: string;
  says: string;
  counts: string;
}
export interface Overview {
  lines: number;
  series: number;
  team_games: number;
  sheet: Claim;
  kept: Claim;
  aside: Claim;
  loss: Record<"league" | "first_clear" | "sheet", number>;
}
/** Average distance between what was said and the share of the next match */
export interface Miss {
  lines: number;
  sheet: number;
  league: number;
  rule: number;
  first_clear: number;
  /** what somebody who knows every chance would still miss */
  luck: number;
  better_than_rule: Mean;
}
export interface Budget {
  team_games: number;
  sheet: Mean & { claimed: number };
  kept: Mean & { claimed: number };
  difference: Mean;
}
export interface Step {
  from: number;
  lines: number;
  said: number;
  happened: number;
}
export interface Caught {
  drafts: number;
  last20: Mean;
  league: Mean;
  own: Mean;
  ours: Mean;
}
export interface PickScore {
  picks: number;
  by_game: Record<
    string,
    {
      picks: number;
      bans_known: number;
      bans_known_own: number;
      before_bans: number;
      before_bans_own: number;
    }
  >;
  bans_known: Record<"both" | "role" | "own" | "better_than_role", Mean>;
  before_bans: Record<"both" | "role" | "own" | "better_than_role", Mean>;
}
export interface HalfScore {
  checks: number;
  last: Mean;
  clock: Mean;
  ours: Mean;
  start_known: Mean;
  start_only: Mean;
  better_than_clock: Mean;
}

export interface MovesScore {
  next: { moves: number; ours: Mean; lately: Mean; better: Mean };
  second_bans: { moves: number; ours: Mean; lately: Mean; better: Mean };
  wait: {
    checks: number;
    gone: number;
    loss: number;
    turn_alone: number;
    better: Mean;
    bands: { from: number; said: number; came: number; n: number }[];
  };
}

/** Totals over all matches: web/record.json */
export interface ScoreBook {
  data: { games: number; series: number; season_games: Record<string, number>; positions: number };
  home_league: string;
  vocabulary: {
    habits: Record<string, Habit>;
    champions: Record<string, { area: string; says: string; counts: string }>;
  };
  champions: string[];
  seasons: Record<
    string,
    {
      from: string;
      to: string;
      all: Overview;
      leagues: Record<string, Overview>;
      areas: Record<string, { sheet: Claim | null; kept: Claim | null }>;
      budget: Record<string, Record<string, Budget>>;
      calibration: { sheet: Step[]; first_clear: Step[] };
      thresholds: (Claim & { from: number })[];
    }
  >;
  rule_of_thumb: Record<
    string,
    { believe: number; loss: number; kept: Claim; miss: { stands_out: Miss; all: Miss } }
  >;
  old_games: Record<string, Record<"recent" | "old", { sheets: number; sheet: Claim; kept: Claim }>>;
  matchup: Record<string, Record<"contested" | "other_habits", { lines: number; loss: number; gain: Mean }>>;
  average_sheet: Record<"lines" | "stands_out" | "aside" | "kept", number>;
  other_sheets: Record<string, Claim>;
  kinds: Record<
    string,
    {
      lines: number;
      rate: number;
      sheet: Claim | null;
      kept: Claim | null;
      gain: number;
      gain_range: [number, number];
      sheet_gain: number;
    }
  >;
  kinds_in_short: Record<
    "kinds" | "sheet_is_better" | "first_clear_is_better" | "first_clear_is_worse",
    number
  >;
  bans: Record<
    string,
    {
      lines: number;
      loss: Record<"league" | "own" | "ours", number>;
      own_adds: Mean;
      other_adds: Mean;
      caught: Record<string, Caught>;
      placebo: { adds: number; caught: number; draws: number };
      weights_of?: { season: number; adds: Mean; caught: number };
    }
  >;
  picks: Record<string, PickScore>;
  moves: { chosen_on: number | null; weights: Record<string, number[]> } & Record<
    string,
    Record<string, MovesScore>
  >;
  strength: { chosen_on: number | null; step: number; carry: number } & Record<
    string,
    Record<string, OddsScore>
  >;
  fearless: {
    drafts: number;
    first_three: Record<Role, { by_game: Record<string, { share: number; drafts: number }>; change: Mean }>;
    new_champions: Record<string, { share: number; picks: number }>;
  };
  start: Record<
    string,
    {
      junglers: number;
      topside_starts: number;
      known: Mean;
      clock: Mean;
      known_adds: Mean;
      by_time: { t: number; known: number; clock: number; after_top: number; after_bot: number }[];
    }
  >;
  map: {
    checks: number;
    junglers: number;
    by_age: (HalfScore & { age: number })[];
    all: HalfScore;
    real: HalfScore;
    leagues: Record<string, HalfScore>;
    calibration: { from: number; checks: number; said: number; happened: number }[];
    top3: number;
    unseen: number;
  };
  dropped: {
    win_rates: Record<
      "player_on_champion" | "team_with_champion" | "team_on_side" | "champion_banned",
      Claim & { games: number }
    >;
    own_fearless_shift: Claim;
    side_and_first_pick: { games: number; blue_wins: Mean; first_pick_adds: Mean };
    comfort: { games: number; strength_equal: Mean; strength_and_experience_equal: Mean };
    time_to_lock: {
      picks: number;
      new: { seconds: number; picks: number };
      ten_or_more_games: { seconds: number; picks: number };
    };
  };
  paste: {
    test: { games: number; sheet: Claim; kept: Claim }[];
    tested: { peak: number; usual: number };
    peak: number;
    usual: number;
    believe: Record<string, number>;
    /** by league */
    now: Record<string, LeagueRates>;
  };
}
/** How often an average team does what. `date` is the day of the newest match of its league */
export interface LeagueRates {
  date: string;
  habits: Record<string, number>;
  champions: Record<string, Record<string, number>>;
}

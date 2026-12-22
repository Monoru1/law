/**
 * Vocabulary of the law system. Everything here is plain JSON so that any
 * renderer (web, Unreal, Godot...) can consume the same data.
 */

export type FactId = string;

/** `against` can ground an obligation to answer; `for` can ground a release. */
export type Leaning = 'against' | 'for';

export type Outcome = 'answer' | 'release';

export interface FactDef {
  readonly id: FactId;
  readonly leaning: Leaning;
}

/** Something that happened to someone. `facts` is the author's truth. */
export interface Situation {
  readonly id: string;
  /** Who the situation is about. */
  readonly party: string;
  readonly facts: readonly FactId[];
}

/** A situation the player is asked to settle. */
export interface Case extends Situation {
  /** Facts the player knows without looking for them. */
  readonly evident: readonly FactId[];
}

export interface Exception {
  readonly fact: FactId;
  /** The case that made the player write it, hence who it was written for. */
  readonly caseId: string;
  readonly party: string;
}

/** A rule born from a decision: whoever matches `grounds` gets `outcome`. */
export interface Article {
  readonly id: string;
  readonly caseId: string;
  readonly outcome: Outcome;
  readonly grounds: readonly FactId[];
  readonly exceptions: readonly Exception[];
  readonly repealed: boolean;
}

export type Event =
  /** The player did something. Only acts can ever be held against them. */
  | {
      readonly type: 'act';
      readonly deed: string;
      readonly facts: readonly FactId[];
    }
  /** The player found out a fact about a case. */
  | { readonly type: 'learn'; readonly caseId: string; readonly fact: FactId }
  /** No article covers the case: the player decides and says why. */
  | {
      readonly type: 'decide';
      readonly caseId: string;
      readonly outcome: Outcome;
      readonly grounds: readonly FactId[];
    }
  | {
      readonly type: 'apply';
      readonly caseId: string;
      readonly articleId: string;
    }
  | {
      readonly type: 'distinguish';
      readonly caseId: string;
      readonly articleId: string;
      readonly fact: FactId;
    }
  | {
      readonly type: 'repeal';
      readonly caseId: string;
      readonly articleId: string;
    }
  /** An explicit choice. The existing law then applies without the player. */
  | { readonly type: 'silence'; readonly caseId: string }
  /** Other people applied the law while the player was not there. */
  | { readonly type: 'enforce'; readonly situationIds: readonly string[] };

export interface World {
  readonly facts: readonly FactDef[];
  readonly cases: readonly Case[];
  readonly situations: readonly Situation[];
}

/** One use of an article on one person, by the player or by others. */
export interface Application {
  readonly situationId: string;
  readonly party: string;
  readonly articleId: string;
  readonly outcome: Outcome;
  readonly by: 'player' | 'silence' | 'others';
  /** Index of the event that caused it: every citation has a source. */
  readonly event: number;
}

export interface State {
  readonly articles: readonly Article[];
  readonly applications: readonly Application[];
  readonly known: Readonly<Record<string, readonly FactId[]>>;
  readonly deeds: Readonly<
    Record<string, readonly { fact: FactId; event: number }[]>
  >;
  readonly silences: readonly string[];
}

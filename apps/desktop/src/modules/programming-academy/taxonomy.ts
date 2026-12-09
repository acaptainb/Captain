/**
 * Captain competitive-programming topic taxonomy (doc 03 §02 "Taxonomy").
 *
 * Captain topics are kept separate from source-platform tags (doc 04 §8): a
 * problem stores its original `sourceTags` verbatim and Captain `topics` alongside.
 */

export type TopicGroup =
  | "Fundamentals"
  | "Paradigms & math"
  | "Graphs"
  | "Dynamic programming"
  | "Data structures"
  | "String algorithms"
  | "Advanced"
  | "Interview";

export interface Topic {
  id: string;
  label: string;
  group: TopicGroup;
  /** Problem-independent technique prompt, used by the generic hint source at level 4. */
  technique?: string;
}

export const TOPICS: readonly Topic[] = [
  { id: "arrays", label: "Arrays", group: "Fundamentals" },
  { id: "strings", label: "Strings", group: "Fundamentals" },
  { id: "sorting", label: "Sorting", group: "Fundamentals", technique: "Would sorting the input (by value, endpoint or ratio) expose an order you can process greedily or sweep over?" },
  { id: "searching", label: "Searching", group: "Fundamentals" },
  { id: "two-pointers", label: "Two pointers", group: "Fundamentals", technique: "If a window that is valid stays valid when it shrinks, move two pointers monotonically: each pointer only goes forward." },
  { id: "prefix-sums", label: "Prefix sums", group: "Fundamentals", technique: "Can each range query be written as the difference of two prefix values? Difference arrays do the same for range updates." },
  { id: "binary-search", label: "Binary search", group: "Fundamentals", technique: "Look for a monotone yes/no predicate, often 'is answer ≤ x feasible?', and binary search on the answer." },
  { id: "greedy", label: "Greedy", group: "Paradigms & math", technique: "Guess a local rule, then try to prove it with an exchange argument: swapping any optimal choice for yours never makes things worse." },
  { id: "constructive", label: "Constructive algorithms", group: "Paradigms & math", technique: "Build small valid outputs by hand for n = 1, 2, 3, 4 and look for a pattern you can extend." },
  { id: "implementation", label: "Implementation", group: "Paradigms & math", technique: "Write down every case before coding; simulate exactly what the statement says, then check edge cases." },
  { id: "math", label: "Math", group: "Paradigms & math" },
  { id: "number-theory", label: "Number theory", group: "Paradigms & math", technique: "Think in terms of prime factorisations, gcd/lcm, and residues modulo something small." },
  { id: "combinatorics", label: "Combinatorics", group: "Paradigms & math", technique: "Count the complement, or fix one element and count the rest; check whether order matters." },
  { id: "graphs", label: "Graphs", group: "Graphs", technique: "What are the vertices and edges? Many problems become BFS/DFS, connectivity or shortest path once you model them as a graph." },
  { id: "trees", label: "Trees", group: "Graphs", technique: "Root the tree and ask what each subtree must report to its parent." },
  { id: "shortest-paths", label: "Shortest paths", group: "Graphs", technique: "Check edge weights: BFS for unit weights, 0-1 BFS, Dijkstra for non-negative weights, Bellman-Ford/SPFA if negative." },
  { id: "flows", label: "Flows", group: "Graphs" },
  { id: "matching", label: "Matching", group: "Graphs" },
  { id: "dsu", label: "Disjoint set union", group: "Graphs", technique: "If you only ever merge groups and ask 'same group?', use union-find; process offline in a helpful order if needed." },
  { id: "dp", label: "Dynamic programming", group: "Dynamic programming", technique: "Define a state that captures everything the future needs to know about the past, then write the transition before any code." },
  { id: "knapsack", label: "Knapsack DP", group: "Dynamic programming" },
  { id: "digit-dp", label: "Digit DP", group: "Dynamic programming" },
  { id: "bitmask-dp", label: "Bitmask DP", group: "Dynamic programming", technique: "With n ≤ 20, a bitmask of 'which items are used' is a feasible DP state." },
  { id: "tree-dp", label: "Tree DP", group: "Dynamic programming" },
  { id: "interval-dp", label: "Interval DP", group: "Dynamic programming" },
  { id: "dp-optimization", label: "DP optimisation", group: "Dynamic programming" },
  { id: "segment-tree", label: "Segment tree", group: "Data structures", technique: "Point/range updates with range queries over an associative operation fit a segment tree; ask what each node must store." },
  { id: "fenwick-tree", label: "Fenwick tree", group: "Data structures" },
  { id: "sparse-table", label: "Sparse table", group: "Data structures" },
  { id: "heaps", label: "Heaps / priority queues", group: "Data structures", technique: "If you repeatedly need the current best element while the set changes, keep a priority queue." },
  { id: "tries", label: "Tries", group: "Data structures" },
  { id: "persistent-ds", label: "Persistent structures", group: "Data structures" },
  { id: "kmp", label: "KMP / prefix function", group: "String algorithms" },
  { id: "z-function", label: "Z-function", group: "String algorithms" },
  { id: "hashing", label: "Hashing", group: "String algorithms", technique: "Polynomial hashing compares substrings in O(1) after O(n) preprocessing; consider collisions." },
  { id: "suffix-structures", label: "Suffix structures", group: "String algorithms" },
  { id: "automata", label: "Automata", group: "String algorithms" },
  { id: "geometry", label: "Geometry", group: "Advanced", technique: "Prefer integer cross products over floating-point angles; watch collinear and degenerate cases." },
  { id: "probability", label: "Probability / expected value", group: "Advanced", technique: "Linearity of expectation: write the answer as a sum of indicator variables." },
  { id: "game-theory", label: "Game theory", group: "Advanced", technique: "Classify small positions as winning/losing by hand; look for a pattern or a Grundy value." },
  { id: "fft", label: "FFT / convolution", group: "Advanced" },
  { id: "bitmasks", label: "Bit manipulation", group: "Advanced", technique: "Consider each bit independently; XOR and AND often decompose bit by bit." },
  { id: "divide-and-conquer", label: "Divide and conquer", group: "Advanced" },
  { id: "brute-force", label: "Brute force", group: "Advanced", technique: "Are the constraints small enough to try everything? Count the operations before dismissing it." },
  { id: "linked-lists", label: "Linked lists", group: "Interview" },
  { id: "stacks", label: "Stacks", group: "Interview", technique: "A monotonic stack finds the nearest greater/smaller element for every position in O(n)." },
  { id: "queues", label: "Queues / deques", group: "Interview" },
  { id: "design", label: "Design fundamentals", group: "Interview" },
];

const BY_ID = new Map(TOPICS.map((t) => [t.id, t]));

export function getTopic(id: string): Topic | undefined {
  return BY_ID.get(id);
}

export const TOPIC_GROUPS: readonly TopicGroup[] = [...new Set(TOPICS.map((t) => t.group))];

/**
 * Codeforces tag → Captain topic. Codeforces tags come from the documented
 * `problemset.problems` API; this mapping prepares for the metadata adapter.
 * Tags without a confident single topic ("data structures", "*special") stay unmapped.
 */
const CODEFORCES_TAGS: Readonly<Record<string, string>> = {
  "binary search": "binary-search",
  bitmasks: "bitmasks",
  "brute force": "brute-force",
  combinatorics: "combinatorics",
  "constructive algorithms": "constructive",
  "dfs and similar": "graphs",
  "divide and conquer": "divide-and-conquer",
  dp: "dp",
  dsu: "dsu",
  fft: "fft",
  games: "game-theory",
  geometry: "geometry",
  "graph matchings": "matching",
  graphs: "graphs",
  greedy: "greedy",
  hashing: "hashing",
  implementation: "implementation",
  math: "math",
  flows: "flows",
  "number theory": "number-theory",
  probabilities: "probability",
  "shortest paths": "shortest-paths",
  sortings: "sorting",
  "string suffix structures": "suffix-structures",
  strings: "strings",
  trees: "trees",
  "two pointers": "two-pointers",
};

export function mapCodeforcesTags(tags: readonly string[]): { topics: string[]; unmapped: string[] } {
  const topics: string[] = [];
  const unmapped: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().toLowerCase();
    const topic = CODEFORCES_TAGS[tag];
    if (topic) {
      if (!topics.includes(topic)) topics.push(topic);
    } else if (tag) {
      unmapped.push(raw.trim());
    }
  }
  return { topics, unmapped };
}
